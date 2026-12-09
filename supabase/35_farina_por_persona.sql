-- 35: Cada uno le paga a Farina lo que sacó. "Ya le pagué a Farina" marca pagados los retiros de esa persona.
alter table farina_pagos add column if not exists pagado_por uuid references perfiles(id);

create or replace function public.farina_pagar_usuario(p_usuario uuid default null, p_nota text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare u uuid := coalesce(p_usuario, auth.uid()); tot numeric; nid uuid;
begin
  if not es_equipo() then raise exception 'No autorizado'; end if;
  if u <> auth.uid() and not es_gestor() then raise exception 'Solo podés registrar tu propio pago a Farina'; end if;
  select coalesce(sum(total), 0) into tot from farina_retiros where usuario_id = u and pago_id is null and not anulado;
  if tot <= 0 then raise exception 'No hay nada pendiente con Farina'; end if;
  insert into farina_pagos (monto, nota, pagado_por) values (tot, coalesce(left(nullif(trim(p_nota), ''), 300), 'Pagó ' || (select nombre from perfiles where id = u)), u) returning id into nid;
  update farina_retiros set pago_id = nid where usuario_id = u and pago_id is null and not anulado;
  return nid;
end $$;
grant execute on function farina_pagar_usuario(uuid, text) to authenticated;

-- Cada piletero ve sus retiros con el costo (ahora le paga él a Farina)
create or replace function public.farina_mios() returns json
language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(x order by x.creado desc), '[]'::json) from (
    select f.id, f.fecha, f.cliente_id, f.venta_id, f.nota, f.anulado, f.pago_id is not null as pagado, f.creado, f.total, f.usuario_id,
           (select jsonb_agg(jsonb_build_object('nombre', i->>'nombre', 'n', (i->>'n')::numeric)) from jsonb_array_elements(f.items) i) as items
      from farina_retiros f where f.usuario_id = auth.uid() order by f.creado desc limit 60) x;
$$;
