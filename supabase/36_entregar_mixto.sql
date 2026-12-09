-- 36: Entregar un pedido indicando, producto por producto, cuántas unidades salen de Farina.
--     p_farina = lista con la cantidad de Farina de cada ítem del pedido, en el mismo orden (ej. [6, 8, 0]).
create or replace function public.entregar_pedido_mixto(p_id uuid, p_cobrado boolean default false, p_farina jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare pe pedidos; it jsonb; i int := 0; n numeric; f numeric; ids uuid[] := '{}'; vid uuid; nota text; tot numeric; base text;
begin
  select * into pe from pedidos where id = p_id for update;
  if pe.id is null then raise exception 'El pedido no existe'; end if;
  if not (atiende(pe.cliente_id) or pe.lleva_id = auth.uid() or es_gestor()) then raise exception 'Ese cliente no es tuyo'; end if;
  if pe.estado in ('entregado','cancelado') then raise exception 'El pedido ya está %', pe.estado; end if;
  for it in select value from jsonb_array_elements(pe.items) loop
    n := (it->>'n')::numeric;
    f := least(greatest(coalesce((p_farina->>i)::numeric, 0), 0), n);
    tot := coalesce((it->>'total')::numeric, (it->>'precio')::numeric * n);
    nota := concat_ws(' · ', case when (it->>'promo')::boolean then 'promo' end, nullif(it->>'regalo', ''), it->>'pack');
    if n - f > 0 then
      vid := vender_origen(it->>'t', (it->>'id')::uuid, n - f, pe.cliente_id, coalesce(p_cobrado, false), false);
      if it ? 'precio' then
        update ventas set total = round(tot * (n - f) / n), nombre = regexp_replace(nombre, ' \(pack x[^)]*\)$', '') || case when nota <> '' then ' (' || nota || ')' else '' end where id = vid;
      end if;
      ids := ids || vid;
    end if;
    if f > 0 then
      vid := vender_origen(it->>'t', (it->>'id')::uuid, f, pe.cliente_id, coalesce(p_cobrado, false), true);
      if it ? 'precio' then
        update ventas set total = tot - case when n - f > 0 then round(tot * (n - f) / n) else 0 end,
               nombre = regexp_replace(regexp_replace(nombre, ' · Farina$', ''), ' \(pack x[^)]*\)$', '') || case when nota <> '' then ' (' || nota || ')' else '' end || ' · Farina' where id = vid;
      end if;
      ids := ids || vid;
    end if;
    i := i + 1;
  end loop;
  update pedidos set estado = 'entregado', venta_ids = ids, atendido_por = auth.uid(), actualizado = now() where id = p_id;
end $function$;
grant execute on function entregar_pedido_mixto(uuid, boolean, jsonb) to authenticated;
