-- 32: Productos a consignación de Farina. Se sacan a cuenta (al costo) sin pasar por el stock;
--     la empresa le va debiendo a Farina y lo liquida con "Pagamos a Farina".
create table if not exists farina_pagos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default ((now() at time zone 'America/Argentina/Buenos_Aires')::date),
  monto numeric not null check (monto >= 0), nota text,
  usuario_id uuid default auth.uid(), creado timestamptz not null default now()
);
create table if not exists farina_retiros (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default ((now() at time zone 'America/Argentina/Buenos_Aires')::date),
  usuario_id uuid not null default auth.uid() references perfiles(id),
  cliente_id uuid references clientes(id) on delete set null,
  venta_id uuid unique references ventas(id) on delete set null,
  items jsonb not null default '[]'::jsonb,   -- [{p, nombre, n, costo}]
  total numeric not null default 0,           -- al costo
  nota text, anulado boolean not null default false,
  pago_id uuid references farina_pagos(id),
  creado timestamptz not null default now()
);
create index if not exists farina_retiros_pend on farina_retiros (pago_id) where pago_id is null and not anulado;
alter table farina_pagos enable row level security;
alter table farina_retiros enable row level security;
create policy solo_equipo on farina_pagos as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores on farina_pagos for all to authenticated using (es_gestor()) with check (es_gestor());
create policy solo_equipo on farina_retiros as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores on farina_retiros for all to authenticated using (es_gestor()) with check (es_gestor());

-- Arma la lista de productos con su costo (los kits se abren en sus productos)
create or replace function public.farina_items(p_tipo text, p_item uuid, p_cant numeric) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_items jsonb; it jsonb; r jsonb := '[]'::jsonb; v_pid uuid; v_n numeric; v_pn text; v_c numeric;
begin
  if p_tipo = 'p' then v_items := jsonb_build_array(jsonb_build_object('p', p_item, 'n', 1));
  else select items into v_items from kits where id = p_item; end if;
  for it in select value from jsonb_array_elements(coalesce(v_items, '[]'::jsonb)) loop
    v_pid := (it->>'p')::uuid; v_n := (it->>'n')::numeric * p_cant;
    select nombre into v_pn from productos where id = v_pid;
    if v_pn is null then raise exception 'Falta un producto'; end if;
    select costo into v_c from costos where producto_id = v_pid;
    r := r || jsonb_build_array(jsonb_build_object('p', v_pid, 'nombre', v_pn, 'n', v_n, 'costo', coalesce(v_c, 0)));
  end loop;
  return r;
end $$;

-- Venta con origen: del stock (como siempre) o de Farina (no toca el stock y queda a cuenta de Farina)
create or replace function public.vender_origen(p_tipo text, p_item uuid, p_cant numeric, p_cliente uuid default null, p_cobrado boolean default true, p_farina boolean default false)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_items jsonb; v_nombre text; v_precio numeric; v_porc numeric; v_id uuid; v_pc int; v_pd numeric; v_total numeric;
  it jsonb; v_pid uuid; v_n numeric; v_stock numeric; v_pn text; v_c numeric; v_costo numeric := 0; v_far jsonb;
begin
  if auth.uid() is null then raise exception 'No autorizado'; end if;
  if p_cant is null or p_cant < 1 or p_cant <> floor(p_cant) then raise exception 'Cantidad inválida'; end if;
  if p_tipo = 'p' then
    select nombre, precio, pack_cant, pack_desc into v_nombre, v_precio, v_pc, v_pd from productos where id = p_item;
    if v_nombre is null then raise exception 'El producto no existe'; end if;
    v_items := jsonb_build_array(jsonb_build_object('p', p_item, 'n', 1));
  elsif p_tipo = 'k' then
    select nombre, precio, items into v_nombre, v_precio, v_items from kits where id = p_item;
    if v_nombre is null then raise exception 'El kit no existe'; end if;
  else
    raise exception 'Tipo de venta inválido';
  end if;
  if p_cliente is not null and not es_gestor()
     and not exists (select 1 from clientes where id = p_cliente and piletero_id = auth.uid())
     and not exists (select 1 from pedidos where cliente_id = p_cliente and lleva_id = auth.uid() and estado in ('nuevo', 'confirmado')) then
    raise exception 'Ese cliente no es tuyo';
  end if;
  v_total := total_linea(coalesce(v_precio, 0), p_cant, v_pc, v_pd);
  if v_pc is not null and p_cant >= v_pc then v_nombre := v_nombre || ' (pack x' || v_pc || ' −' || trim(to_char(v_pd, 'FM990.##')) || '%)'; end if;
  if coalesce(p_farina, false) then v_nombre := v_nombre || ' · Farina'; end if;
  select coalesce(porc_productos, 0) into v_porc from perfiles where id = auth.uid();
  insert into ventas (fecha, tipo, item_id, nombre, cantidad, total, porc, vendedor_id, cliente_id, items, cobrado, cobrado_fecha)
  values (hoy, p_tipo, p_item, v_nombre, p_cant, v_total, coalesce(v_porc, 0), auth.uid(), p_cliente, v_items,
          coalesce(p_cobrado, true), case when coalesce(p_cobrado, true) then hoy end)
  returning id into v_id;
  if coalesce(p_farina, false) then
    v_far := farina_items(p_tipo, p_item, p_cant);
    select coalesce(sum((x->>'costo')::numeric * (x->>'n')::numeric), 0) into v_costo from jsonb_array_elements(v_far) x;
    insert into farina_retiros (usuario_id, cliente_id, venta_id, items, total) values (auth.uid(), p_cliente, v_id, v_far, v_costo);
  else
    for it in select value from jsonb_array_elements(v_items) loop
      v_pid := (it->>'p')::uuid; v_n := (it->>'n')::numeric * p_cant;
      select stock, nombre into v_stock, v_pn from productos where id = v_pid for update;
      if v_stock is null then raise exception 'Falta un producto del kit'; end if;
      if v_stock < v_n then raise exception 'No hay stock suficiente de %. Si lo sacaste de Farina, marcá "De Farina".', v_pn; end if;
      update productos set stock = stock - v_n where id = v_pid;
      insert into movimientos (producto_id, nombre, tipo, cantidad, stock_resultante, usuario_id, venta_id)
      values (v_pid, v_pn, 'venta', -v_n, v_stock - v_n, auth.uid(), v_id);
      select costo into v_c from costos where producto_id = v_pid;
      v_costo := v_costo + coalesce(v_c, 0) * v_n;
    end loop;
  end if;
  insert into ventas_costos (venta_id, costo) values (v_id, v_costo);
  return v_id;
end $function$;

-- La venta de siempre sigue funcionando igual (del stock)
create or replace function public.vender(p_tipo text, p_item uuid, p_cant numeric, p_cliente uuid default null, p_cobrado boolean default true)
returns uuid language sql security definer set search_path to 'public' as $$
  select vender_origen(p_tipo, p_item, p_cant, p_cliente, p_cobrado, false);
$$;

-- Entregar un pedido sacando los productos de Farina
create or replace function public.entregar_pedido_origen(p_id uuid, p_cobrado boolean default false, p_farina boolean default false)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare pe pedidos; it jsonb; ids uuid[] := '{}'; vid uuid; nota text;
begin
  select * into pe from pedidos where id = p_id for update;
  if pe.id is null then raise exception 'El pedido no existe'; end if;
  if not (atiende(pe.cliente_id) or pe.lleva_id = auth.uid()) then raise exception 'Ese cliente no es tuyo'; end if;
  if pe.estado in ('entregado','cancelado') then raise exception 'El pedido ya está %', pe.estado; end if;
  for it in select value from jsonb_array_elements(pe.items) loop
    vid := vender_origen(it->>'t', (it->>'id')::uuid, (it->>'n')::numeric, pe.cliente_id, coalesce(p_cobrado, false), coalesce(p_farina, false));
    if it ? 'precio' then
      nota := concat_ws(' · ', case when (it->>'promo')::boolean then 'promo' end, nullif(it->>'regalo', ''), it->>'pack');
      update ventas set total = coalesce((it->>'total')::numeric, (it->>'precio')::numeric * (it->>'n')::numeric),
                        nombre = regexp_replace(regexp_replace(nombre, ' · Farina$', ''), ' \(pack x[^)]*\)$', '') || case when nota <> '' then ' (' || nota || ')' else '' end || case when p_farina then ' · Farina' else '' end
       where id = vid;
    end if;
    ids := ids || vid;
  end loop;
  update pedidos set estado = 'entregado', venta_ids = ids, atendido_por = auth.uid(), actualizado = now() where id = p_id;
end $function$;
create or replace function public.entregar_pedido(p_id uuid, p_cobrado boolean default false) returns void
language sql security definer set search_path to 'public' as $$ select entregar_pedido_origen(p_id, p_cobrado, false); $$;

-- Anular: si salió de Farina, no vuelve al stock: se anula el retiro (si todavía no se le pagó a Farina)
create or replace function public.anular_venta(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v ventas%rowtype; v_items jsonb; it jsonb; v_pid uuid; v_n numeric; v_stock numeric; v_pn text; fr farina_retiros;
begin
  select * into v from ventas where id = p_id for update;
  if not found then raise exception 'La venta no existe'; end if;
  if v.anulada then raise exception 'La venta ya estaba anulada'; end if;
  if not (es_gestor() or (v.vendedor_id = auth.uid() and v.fecha = hoy)) then
    raise exception 'No podés anular esta venta. Pedile a coordinación o administración.';
  end if;
  select * into fr from farina_retiros where venta_id = v.id;
  if fr.id is not null then
    if fr.pago_id is not null then raise exception 'Esos productos ya se le pagaron a Farina'; end if;
    update farina_retiros set anulado = true where id = fr.id;
  else
    v_items := v.items;
    if v_items is null or jsonb_array_length(v_items) = 0 then
      if v.tipo = 'p' then v_items := jsonb_build_array(jsonb_build_object('p', v.item_id, 'n', 1));
      else select items into v_items from kits where id = v.item_id; end if;
    end if;
    for it in select value from jsonb_array_elements(coalesce(v_items, '[]'::jsonb)) loop
      v_pid := (it->>'p')::uuid; v_n := (it->>'n')::numeric * v.cantidad;
      select stock, nombre into v_stock, v_pn from productos where id = v_pid for update;
      if v_pn is not null then
        update productos set stock = stock + v_n where id = v_pid;
        insert into movimientos (producto_id, nombre, tipo, cantidad, stock_resultante, usuario_id, venta_id)
        values (v_pid, v_pn, 'anulacion', v_n, v_stock + v_n, auth.uid(), v.id);
      end if;
    end loop;
  end if;
  update ventas set anulada = true where id = v.id;
end $function$;

-- Retiro de Farina sin venta (ej. productos incluidos en el abono de un edificio)
create or replace function public.farina_retirar(p_items jsonb, p_cliente uuid default null, p_nota text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare it jsonb; r jsonb := '[]'::jsonb; nid uuid; tot numeric;
begin
  if not es_equipo() then raise exception 'No autorizado'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elegí al menos un producto'; end if;
  for it in select value from jsonb_array_elements(p_items) loop
    if coalesce((it->>'n')::numeric, 0) < 1 then continue; end if;
    r := r || farina_items(coalesce(it->>'t', 'p'), (it->>'id')::uuid, (it->>'n')::numeric);
  end loop;
  if jsonb_array_length(r) = 0 then raise exception 'Elegí al menos un producto'; end if;
  select coalesce(sum((x->>'costo')::numeric * (x->>'n')::numeric), 0) into tot from jsonb_array_elements(r) x;
  insert into farina_retiros (cliente_id, items, total, nota) values (p_cliente, r, tot, left(nullif(trim(p_nota), ''), 300)) returning id into nid;
  return nid;
end $$;

-- Lo que ve cada piletero de sus retiros (sin costos)
create or replace function public.farina_mios() returns json
language sql stable security definer set search_path to 'public' as $$
  select coalesce(json_agg(x order by x.creado desc), '[]'::json) from (
    select f.id, f.fecha, f.cliente_id, f.venta_id, f.nota, f.anulado, f.pago_id is not null as pagado, f.creado,
           (select jsonb_agg(jsonb_build_object('nombre', i->>'nombre', 'n', (i->>'n')::numeric)) from jsonb_array_elements(f.items) i) as items
      from farina_retiros f where f.usuario_id = auth.uid() order by f.creado desc limit 60) x;
$$;

-- Pagamos a Farina: liquida todo lo pendiente
create or replace function public.farina_pagar(p_nota text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare tot numeric; nid uuid;
begin
  if not es_gestor() then raise exception 'Solo coordinación puede registrar el pago a Farina'; end if;
  select coalesce(sum(total), 0) into tot from farina_retiros where pago_id is null and not anulado;
  if tot <= 0 then raise exception 'No hay nada pendiente con Farina'; end if;
  insert into farina_pagos (monto, nota) values (tot, left(nullif(trim(p_nota), ''), 300)) returning id into nid;
  update farina_retiros set pago_id = nid where pago_id is null and not anulado;
  return nid;
end $$;

grant execute on function vender_origen(text,uuid,numeric,uuid,boolean,boolean), entregar_pedido_origen(uuid,boolean,boolean), farina_retirar(jsonb,uuid,text), farina_mios(), farina_pagar(text) to authenticated;
