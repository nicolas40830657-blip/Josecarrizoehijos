-- El conector Tu Secretario (Edge Function con service role) ejecuta acciones de la app
-- "como" una persona del equipo, para que valgan las mismas reglas y queden a su nombre.
-- Solo la puede llamar el service role. (Migración 41 suma crear_pedido.)
create or replace function secretario_como(p_usuario uuid, p_accion text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if not exists (select 1 from perfiles where id = p_usuario and coalesce(activo, true)) then raise exception 'La persona no existe o no está activa'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_usuario::text, true);
  if p_accion = 'vender' then
    r := vender_origen(p_args->>'tipo', (p_args->>'item')::uuid, (p_args->>'cant')::numeric, nullif(p_args->>'cliente', '')::uuid,
                       coalesce((p_args->>'cobrado')::boolean, true), coalesce((p_args->>'farina')::boolean, false));
    return jsonb_build_object('venta_id', r);
  elsif p_accion = 'entregar_pedido' then
    perform entregar_pedido_mixto((p_args->>'pedido')::uuid, coalesce((p_args->>'cobrado')::boolean, false), coalesce(p_args->'farina', '[]'::jsonb));
    return jsonb_build_object('ok', true);
  elsif p_accion = 'cobrar_venta' then
    perform cobrar_venta((p_args->>'venta')::uuid, coalesce((p_args->>'cobrado')::boolean, true));
    return jsonb_build_object('ok', true);
  elsif p_accion = 'crear_pedido' then
    r := pedido_equipo((p_args->>'cliente')::uuid, p_args->'items', coalesce(p_args->>'pago', 'cuenta'), null,
                       nullif(p_args->>'entrega', '')::date, nullif(p_args->>'lleva', '')::uuid, nullif(p_args->>'coord', ''));
    return jsonb_build_object('pedido_id', r);
  elsif p_accion = 'pagar_farina' then
    r := farina_pagar_usuario(coalesce(nullif(p_args->>'usuario', '')::uuid, p_usuario), p_args->>'nota');
    return jsonb_build_object('pago_id', r);
  end if;
  raise exception 'Acción desconocida: %', p_accion;
end $$;
revoke all on function secretario_como(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function secretario_como(uuid, text, jsonb) to service_role;
