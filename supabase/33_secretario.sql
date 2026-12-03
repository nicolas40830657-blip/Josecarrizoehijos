-- 33: "Tu Secretario": mensajes que dejan los agentes de IA (reportes, alertas, sugerencias y borradores)
--     y la clave del conector (MCP) que usa Claude. Solo coordinación ve y maneja esto.
create table if not exists secretario_mensajes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(titulo) between 1 and 200),
  texto text not null check (length(texto) between 1 and 8000),
  tipo text not null default 'reporte' check (tipo in ('reporte','alerta','sugerencia','borrador')),
  agente text,                                   -- qué agente lo escribió
  cliente_id uuid references clientes(id) on delete set null,   -- borradores dirigidos a un cliente
  canal text check (canal in ('whatsapp','mail')),
  estado text not null default 'nuevo' check (estado in ('nuevo','leido','aprobado','descartado')),
  prueba boolean not null default false,         -- escrito con el conector de prueba (datos inventados)
  creado timestamptz not null default now(),
  actualizado timestamptz
);
create index if not exists secretario_mensajes_creado on secretario_mensajes (creado desc);
alter table secretario_mensajes enable row level security;
create policy solo_equipo on secretario_mensajes as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores on secretario_mensajes for all to authenticated using (es_gestor()) with check (es_gestor());

create table if not exists secretario_config (
  id int primary key default 1 check (id = 1),
  clave text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  clave_prueba text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  activo boolean not null default true,
  regenerada timestamptz not null default now()
);
insert into secretario_config (id) values (1) on conflict do nothing;
alter table secretario_config enable row level security;
create policy solo_equipo on secretario_config as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
create policy gestores_leen on secretario_config for select to authenticated using (es_gestor());

-- Cambiar la clave (el link viejo deja de andar) y prender/apagar el conector
create or replace function public.secretario_regenerar() returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not es_gestor() then raise exception 'Solo coordinación'; end if;
  update secretario_config set clave = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
         clave_prueba = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), regenerada = now() where id = 1;
end $$;
create or replace function public.secretario_activar(p_activo boolean) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not es_gestor() then raise exception 'Solo coordinación'; end if;
  update secretario_config set activo = p_activo where id = 1;
end $$;

-- Aviso al celular de los coordinadores cuando el secretario deja algo (las pruebas no avisan)
create or replace function public.avisar_secretario() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare u uuid; ic text;
begin
  if new.prueba then return new; end if;
  ic := case new.tipo when 'alerta' then '⚠️' when 'borrador' then '✉️' when 'sugerencia' then '💡' else '📊' end;
  for u in select id from perfiles where activo and rol in ('coordinador','administrador') loop
    perform llamar_push(jsonb_build_object('tabla','traspaso','para',u,'title',ic || ' Tu Secretario: ' || left(new.titulo, 70),
      'body', left(new.texto, 140), 'url','index.html#secretario=' || new.id, 'tag','secretario'));
  end loop;
  return new;
end $$;
drop trigger if exists push_secretario on secretario_mensajes;
create trigger push_secretario after insert on secretario_mensajes for each row execute function avisar_secretario();

grant execute on function secretario_regenerar(), secretario_activar(boolean) to authenticated;
