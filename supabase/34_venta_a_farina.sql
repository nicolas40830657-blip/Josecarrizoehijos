-- 34: Corregir una venta ya registrada: pasar todo o parte a Farina.
--     Lo que salió de Farina vuelve al stock (porque nunca salió de ahí), queda en la cuenta de Farina
--     y NO se le rinde a la empresa en "Pagar todo" (solo se rinde lo que salió del stock).
create or replace function public.venta_a_farina(p_id uuid, p_cant numeric) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare v ventas; vid uuid; t_nuevo numeric; it jsonb; v_pid uuid; v_n numeric; v_stock numeric; v_pn text; far jsonb; v_costo numeric; c_old numeric;
begin
  select * into v from ventas where id = p_id for update;
  if v.id is null then raise exception 'La venta no existe'; end if;
  if v.anulada then raise exception 'La venta está anulada'; end if;
  if v.pago_id is not null then raise exception 'Esa venta ya se rindió a la empresa; pedile a coordinación que lo corrija'; end if;
  if exists (select 1 from farina_retiros where venta_id = v.id and not anulado) then raise exception 'Esa venta ya figura como de Farina'; end if;
  if not (es_gestor() or v.vendedor_id = auth.uid()) then raise exception 'Solo quien vendió o coordinación puede corregirla'; end if;
  if p_cant is null or p_cant < 1 or p_cant > v.cantidad or p_cant <> floor(p_cant) then raise exception 'Cantidad inválida (entre 1 y %)', v.cantidad; end if;

  if p_cant < v.cantidad then
    t_nuevo := round(v.total * p_cant / v.cantidad);
    insert into ventas (fecha, tipo, item_id, nombre, cantidad, total, porc, vendedor_id, cliente_id, items, cobrado, cobrado_fecha, creado)
    values (v.fecha, v.tipo, v.item_id, v.nombre || ' · Farina', p_cant, t_nuevo, v.porc, v.vendedor_id, v.cliente_id, v.items, v.cobrado, v.cobrado_fecha, v.creado)
    returning id into vid;
    update ventas set cantidad = cantidad - p_cant, total = total - t_nuevo where id = v.id;
    update pedidos set venta_ids = venta_ids || vid where v.id = any(venta_ids);
    select vc.costo into c_old from ventas_costos vc where vc.venta_id = v.id;
    update ventas_costos set costo = round(coalesce(c_old, 0) * (v.cantidad - p_cant) / v.cantidad) where venta_id = v.id;
  else
    vid := v.id;
    update ventas set nombre = nombre || ' · Farina' where id = v.id;
  end if;

  -- devolver al stock lo que en realidad salió de Farina
  for it in select value from jsonb_array_elements(coalesce(v.items, case when v.tipo = 'p' then jsonb_build_array(jsonb_build_object('p', v.item_id, 'n', 1)) else (select items from kits where id = v.item_id) end)) loop
    v_pid := (it->>'p')::uuid; v_n := (it->>'n')::numeric * p_cant;
    select stock, nombre into v_stock, v_pn from productos where id = v_pid for update;
    if v_pn is not null then
      update productos set stock = stock + v_n where id = v_pid;
      insert into movimientos (producto_id, nombre, tipo, cantidad, stock_resultante, usuario_id, venta_id, nota)
      values (v_pid, v_pn, 'anulacion', v_n, v_stock + v_n, auth.uid(), vid, 'Corrección: salió de Farina');
    end if;
  end loop;

  far := farina_items(v.tipo, v.item_id, p_cant);
  select coalesce(sum((x->>'costo')::numeric * (x->>'n')::numeric), 0) into v_costo from jsonb_array_elements(far) x;
  insert into farina_retiros (fecha, usuario_id, cliente_id, venta_id, items, total, nota)
  values (v.fecha, v.vendedor_id, v.cliente_id, vid, far, v_costo, 'Corrección de una venta');
  insert into ventas_costos (venta_id, costo) values (vid, v_costo) on conflict (venta_id) do update set costo = excluded.costo;
  return vid;
end $function$;
grant execute on function venta_a_farina(uuid, numeric) to authenticated;

-- "Pagar todo": las ventas de productos de Farina no se le rinden a la empresa
create or replace function public.pagar(empresa numeric default 0.3) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare v_m numeric; v_n int; v_p numeric; v_nv int; v_a numeric; v_na int; v_id uuid;
begin
  if not es_equipo() then raise exception 'No autorizado'; end if;
  select coalesce(sum(valor), 0) * 0.3, count(*) into v_m, v_n
    from realizadas where piletero_id = auth.uid() and pago_id is null and not abono;
  select round(coalesce(sum(total - total * coalesce(porc, 0) / 100), 0)), count(*) into v_p, v_nv
    from ventas s where vendedor_id = auth.uid() and pago_id is null and not coalesce(anulada, false)
      and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado);
  select coalesce(sum(abono_emp(cliente_id, monto)), 0), count(*) into v_a, v_na
    from abono_cobros where piletero_id = auth.uid() and pago_id is null;
  if v_n = 0 and v_nv = 0 and v_na = 0 then return; end if;
  insert into pagos (piletero_id, monto, visitas, productos, ventas, abonos, abonos_n)
  values (auth.uid(), v_m + v_p + v_a, v_n, v_p, v_nv, v_a, v_na) returning id into v_id;
  update realizadas set pago_id = v_id where piletero_id = auth.uid() and pago_id is null and not abono;
  update ventas s set pago_id = v_id where vendedor_id = auth.uid() and pago_id is null and not coalesce(anulada, false)
    and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado);
  update abono_cobros set pago_id = v_id where piletero_id = auth.uid() and pago_id is null;
end $function$;
