-- Lo que cada persona del equipo tiene pendiente de rendir a la empresa (misma cuenta que pagar()) y su deuda con Farina.
create or replace function cuentas_equipo()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'persona'), '[]'::jsonb) from (
    select jsonb_build_object(
      'persona', p.nombre, 'rol', p.rol,
      'visitas_sin_rendir', (select count(*) from realizadas r where r.piletero_id = p.id and r.pago_id is null and not r.abono),
      'visitas_a_rendir', (select round(coalesce(sum(valor), 0) * 0.3) from realizadas r where r.piletero_id = p.id and r.pago_id is null and not r.abono),
      'ventas_sin_rendir', (select count(*) from ventas s where s.vendedor_id = p.id and s.pago_id is null and not coalesce(s.anulada, false) and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado)),
      'ventas_a_rendir', (select round(coalesce(sum(total - total * coalesce(porc, 0) / 100), 0)) from ventas s where s.vendedor_id = p.id and s.pago_id is null and not coalesce(s.anulada, false) and not exists (select 1 from farina_retiros f where f.venta_id = s.id and not f.anulado)),
      'ventas_sin_cobrar_al_cliente', (select count(*) from ventas s where s.vendedor_id = p.id and not coalesce(s.anulada, false) and not s.cobrado),
      'monto_sin_cobrar_al_cliente', (select coalesce(sum(total), 0) from ventas s where s.vendedor_id = p.id and not coalesce(s.anulada, false) and not s.cobrado),
      'abonos_cobrados_sin_rendir', (select count(*) from abono_cobros a where a.piletero_id = p.id and a.pago_id is null),
      'abonos_a_rendir', (select coalesce(sum(abono_emp(cliente_id, monto, prod)), 0) from abono_cobros a where a.piletero_id = p.id and a.pago_id is null),
      'debe_a_farina', (select coalesce(sum(total), 0) from farina_retiros f where f.usuario_id = p.id and f.pago_id is null and not f.anulado),
      'ultimo_pago', (select jsonb_build_object('fecha', fecha, 'monto', monto) from pagos g where g.piletero_id = p.id order by fecha desc, creado desc limit 1)
    ) x
    from perfiles p where p.activo
  ) t;
$$;
revoke all on function cuentas_equipo() from public, anon, authenticated;
grant execute on function cuentas_equipo() to service_role;
