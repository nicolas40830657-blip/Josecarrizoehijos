-- 30: Panel de la administración: chat con la empresa, pedir edificios nuevos, editar sus datos,
--     resumen de edificios con foto y productos repuestos.

alter table administraciones add column if not exists cuit text;

create table if not exists mensajes_adm (
  id uuid primary key default gen_random_uuid(),
  administracion_id uuid not null references administraciones(id) on delete cascade,
  de_adm boolean not null default false,
  autor_id uuid default auth.uid(),
  texto text not null check (length(texto) between 1 and 2000),
  creado timestamptz not null default now(),
  leido_equipo boolean not null default false,
  leido_adm boolean not null default false
);
create index if not exists mensajes_adm_adm on mensajes_adm (administracion_id, creado desc);
alter table mensajes_adm enable row level security;
create policy solo_equipo on mensajes_adm as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores on mensajes_adm for all to authenticated using (es_gestor()) with check (es_gestor());

create table if not exists adm_solicitudes (
  id uuid primary key default gen_random_uuid(),
  administracion_id uuid not null references administraciones(id) on delete cascade,
  nombre text not null, direccion text not null, visitas_semana int not null default 1 check (visitas_semana between 1 and 7),
  contacto text, contacto_tel text, nota text,
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptada','rechazada')),
  cliente_id uuid references clientes(id) on delete set null,
  creado timestamptz not null default now()
);
alter table adm_solicitudes enable row level security;
create policy solo_equipo on adm_solicitudes as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores on adm_solicitudes for all to authenticated using (es_gestor()) with check (es_gestor());

-- Avisos: lo que escribe o pide la administración le llega a los coordinadores; lo que responde el equipo, a la administración
create or replace function public.avisar_adm() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare a administraciones; u uuid; j jsonb := to_jsonb(new); tit text; cuerpo text;
begin
  select * into a from administraciones where id = new.administracion_id;
  if tg_table_name = 'mensajes_adm' then
    if not (j->>'de_adm')::boolean then
      if a.usuario_id is not null then
        perform llamar_push(jsonb_build_object('tabla','traspaso','app','cliente','para',a.usuario_id,
          'title','💬 José Carrizo e Hijos','body',left(j->>'texto',140),'url','cliente.html#amsg','tag','adm-'||a.id));
      end if;
      return new;
    end if;
    tit := '💬 ' || a.nombre; cuerpo := left(j->>'texto',140);
  else
    tit := '🏢 ' || a.nombre || ' pide un edificio nuevo';
    cuerpo := (j->>'nombre') || ' · ' || (j->>'direccion') || ' · ' || (j->>'visitas_semana') || ' por semana';
  end if;
  for u in select id from perfiles where activo and rol in ('coordinador','administrador') loop
    perform llamar_push(jsonb_build_object('tabla','traspaso','para',u,'title',tit,'body',cuerpo,'url','index.html#adm=' || a.id,'tag','adm-'||a.id));
  end loop;
  return new;
end $$;
drop trigger if exists push_mensajes_adm on mensajes_adm;
create trigger push_mensajes_adm after insert on mensajes_adm for each row execute function avisar_adm();
drop trigger if exists push_adm_solicitudes on adm_solicitudes;
create trigger push_adm_solicitudes after insert on adm_solicitudes for each row execute function avisar_adm();

-- RPCs de la administración (no es del equipo: entra solo por acá)
create or replace function public.adm_mensajes() returns json language plpgsql security definer set search_path to 'public' as $$
declare aid uuid := mi_administracion_id(); r json;
begin
  if aid is null then return '[]'::json; end if;
  select coalesce(json_agg(x order by x.creado), '[]'::json) into r from (
    select m.id, m.de_adm, m.texto, m.creado, m.leido_adm, case when m.de_adm then null else split_part(p.nombre,' ',1) end as autor
      from mensajes_adm m left join perfiles p on p.id = m.autor_id
     where m.administracion_id = aid order by m.creado desc limit 200) x;
  update mensajes_adm set leido_adm = true where administracion_id = aid and not de_adm and not leido_adm;
  return r;
end $$;

create or replace function public.adm_enviar(p_texto text) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare aid uuid := mi_administracion_id(); nid uuid;
begin
  if aid is null then raise exception 'No tenés una administración vinculada'; end if;
  if coalesce(trim(p_texto),'') = '' then raise exception 'Escribí un mensaje'; end if;
  insert into mensajes_adm (administracion_id, de_adm, texto, leido_adm) values (aid, true, left(trim(p_texto),2000), true) returning id into nid;
  return nid;
end $$;

create or replace function public.adm_pedir_edificio(p_nombre text, p_direccion text, p_visitas int, p_contacto text default null, p_tel text default null, p_nota text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare aid uuid := mi_administracion_id(); nid uuid;
begin
  if aid is null then raise exception 'No tenés una administración vinculada'; end if;
  if coalesce(trim(p_nombre),'') = '' or coalesce(trim(p_direccion),'') = '' then raise exception 'Poné el nombre y la dirección del edificio'; end if;
  if (select count(*) from adm_solicitudes where administracion_id = aid and estado = 'pendiente') >= 10 then raise exception 'Ya tenés muchos pedidos pendientes'; end if;
  insert into adm_solicitudes (administracion_id, nombre, direccion, visitas_semana, contacto, contacto_tel, nota)
  values (aid, left(trim(p_nombre),120), left(trim(p_direccion),200), greatest(1, least(7, coalesce(p_visitas,1))), left(nullif(trim(p_contacto),''),120), left(nullif(trim(p_tel),''),40), left(nullif(trim(p_nota),''),500))
  returning id into nid;
  return nid;
end $$;

create or replace function public.adm_guardar_datos(p_nombre text, p_contacto text, p_telefono text, p_email text, p_cuit text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare aid uuid := mi_administracion_id();
begin
  if aid is null then raise exception 'No tenés una administración vinculada'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'Poné el nombre de la administración'; end if;
  update administraciones set nombre = left(trim(p_nombre),120), contacto = left(nullif(trim(p_contacto),''),120), telefono = left(nullif(trim(p_telefono),''),40),
         email = left(nullif(trim(p_email),''),160), cuit = left(nullif(trim(p_cuit),''),20) where id = aid;
end $$;

-- Panel completo
create or replace function public.mi_administracion() returns json
language plpgsql stable security definer set search_path to 'public' as $function$
declare a administraciones; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
        v_mes text := to_char(hoy, 'YYYY-MM'); lun date := hoy - ((extract(isodow from hoy)::int) - 1); pago jsonb;
begin
  select * into a from administraciones where id = mi_administracion_id();
  if a.id is null then return null; end if;
  select valor into pago from ajustes where clave = 'pago_empresa';
  return json_build_object(
    'id', a.id, 'nombre', a.nombre, 'contacto', a.contacto, 'telefono', a.telefono, 'email', a.email, 'cuit', a.cuit,
    'sel', mi_cliente_id(), 'mes', v_mes,
    'edificios', coalesce((select json_agg(x order by x.nombre) from (
       select c.id, c.nombre, c.direccion, c.abono, c.visitas_semana, c.contacto, c.contacto_tel, p.nombre as piletero,
              (select max(r.fecha) from realizadas r where r.cliente_id = c.id) as ultima,
              (select count(*) from realizadas r where r.cliente_id = c.id and to_char(r.fecha, 'YYYY-MM') = v_mes) as visitas_mes,
              (select count(distinct r.fecha) from realizadas r where r.cliente_id = c.id and r.fecha between lun and lun + 6) as semana,
              (select coalesce(array_length(r.tareas,1),0) from realizadas r where r.cliente_id = c.id order by r.fecha desc, r.id limit 1) as tareas,
              (select f.data from fotos f where f.cliente_id = c.id and coalesce(f.tipo,'') <> 'antes' order by f.creado desc limit 1) as foto
         from clientes c left join perfiles p on p.id = c.piletero_id where c.administracion_id = a.id) x), '[]'::json),
    'total', (select coalesce(sum(c2.abono), 0) from clientes c2 where c2.administracion_id = a.id),
    'productos', coalesce((select json_agg(z order by z.fecha desc) from (
       select s.fecha, s.nombre, s.cantidad, s.total, s.cobrado, c3.nombre as edificio
         from ventas s join clientes c3 on c3.id = s.cliente_id
        where c3.administracion_id = a.id and not coalesce(s.anulada, false) and s.fecha >= hoy - 60) z), '[]'::json),
    'solicitudes', coalesce((select json_agg(w order by w.creado desc) from (
       select s.id, s.nombre, s.direccion, s.visitas_semana, s.estado, s.creado from adm_solicitudes s
        where s.administracion_id = a.id and (s.estado = 'pendiente' or s.creado > now() - interval '30 days')) w), '[]'::json),
    'no_leidos', (select count(*) from mensajes_adm m where m.administracion_id = a.id and not m.de_adm and not m.leido_adm),
    'pagos', coalesce((select json_agg(y order by y.mes desc) from (select ap.mes, ap.monto, ap.pagado, ap.fecha from abono_pagos ap where ap.administracion_id = a.id order by ap.mes desc limit 12) y), '[]'::json),
    'pago_empresa', pago);
end $function$;

grant execute on function adm_mensajes(), adm_enviar(text), adm_pedir_edificio(text,text,int,text,text,text), adm_guardar_datos(text,text,text,text,text) to authenticated;
