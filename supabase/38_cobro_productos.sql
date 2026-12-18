-- Cada cobro de abono registra cuánto fue mano de obra y cuánto productos (del inventario).
-- prod = null: cobros viejos, se usa el valor que tiene el edificio (clientes.abono_prod).
alter table abono_cobros add column if not exists prod numeric check (prod is null or prod >= 0);

drop function if exists abono_emp(uuid, numeric);
-- Parte de la empresa en un cobro: productos + 30% de la mano de obra.
create or replace function abono_emp(cid uuid, monto numeric, p_prod numeric default null)
returns numeric language sql stable security definer set search_path = public as $$
  select monto - round(greatest(monto - least(coalesce(p_prod, (select abono_prod from clientes where id = cid), 0), monto), 0) * 0.7);
$$;

create or replace function pagar(empresa numeric default 0.3)
returns void language plpgsql security definer set search_path = public as $$
declare v_m numeric; v_n int; v_p numeric; v_nv int; v_a numeric; v_na int; v_id uuid;
begin
  if not es_equipo() then raise exception 'No autorizado'; end if;
  select coalesce(sum(valor), 0) * 0.3, count(*) into v_m, v_n
    from realizadas where piletero_id = auth.uid() and pago_id is null and not abono;
  select round(coalesce(sum(total - total * coalesce(porc, 0) / 100), 0)), count(*) into v_p, v_nv
    from ventas s where vendedor_id = auth.uid() and pago_id is null and not coalesce(anulada, false)
      and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado);
  select coalesce(sum(abono_emp(cliente_id, monto, prod)), 0), count(*) into v_a, v_na
    from abono_cobros where piletero_id = auth.uid() and pago_id is null;
  if v_n = 0 and v_nv = 0 and v_na = 0 then return; end if;
  insert into pagos (piletero_id, monto, visitas, productos, ventas, abonos, abonos_n)
  values (auth.uid(), v_m + v_p + v_a, v_n, v_p, v_nv, v_a, v_na) returning id into v_id;
  update realizadas set pago_id = v_id where piletero_id = auth.uid() and pago_id is null and not abono;
  update ventas s set pago_id = v_id where vendedor_id = auth.uid() and pago_id is null and not coalesce(anulada, false)
    and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado);
  update abono_cobros set pago_id = v_id where piletero_id = auth.uid() and pago_id is null;
end $$;
