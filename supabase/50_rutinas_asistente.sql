-- 50: Rutinas del asistente. Cada persona del equipo recibe sus propios resúmenes
-- ("Prepará tu semana" el domingo, "Tu semana" el sábado, "Tu mes" el día 1), que aparecen
-- en el chat del asistente y como mensajitos que salen de la gota.

create table if not exists asistente_avisos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfiles(id) on delete cascade,
  rutina text not null,
  titulo text not null,
  texto text not null check (length(texto) between 1 and 4000),
  puntos text[] not null default '{}',
  tarjeta jsonb,
  creado timestamptz not null default now(),
  visto timestamptz
);
create index if not exists asistente_avisos_usuario on asistente_avisos (usuario_id, creado desc);
alter table asistente_avisos enable row level security;
create policy avis_ver on asistente_avisos for select to authenticated using (usuario_id = auth.uid());
create policy avis_visto on asistente_avisos for update to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy solo_equipo on asistente_avisos as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());

-- Configuración de las rutinas (coordinación y administración las prenden, apagan y cambian el horario desde la app).
create table if not exists rutinas (
  tipo text primary key,
  nombre text not null,
  descripcion text not null,
  activa boolean not null default true,
  dia int check (dia between 0 and 6),          -- 0 = domingo … 6 = sábado; null = día 1 de cada mes
  hora int not null default 18 check (hora between 0 and 23),  -- hora de Argentina
  actualizado timestamptz not null default now()
);
alter table rutinas enable row level security;
create policy rut_ver on rutinas for select to authenticated using (true);
create policy solo_equipo on rutinas as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());

insert into rutinas (tipo, nombre, descripcion, dia, hora) values
  ('preparar_semana', 'Prepará tu semana', 'Lo que tiene agendado cada uno para la semana que viene, clientes que hace mucho no se visitan, pedidos y trabajos.', 0, 18),
  ('mi_semana', 'Tu semana', 'Resumen personal de lo que hizo cada uno en la semana, comparado con la anterior.', 6, 13),
  ('mi_mes', 'Tu mes', 'Cierre personal del mes: visitas, objetivo y clientes nuevos.', null, 9)
on conflict (tipo) do nothing;

-- Notificación al celular de una sola persona.
create or replace function avisar_usuario(p_para uuid, p_titulo text, p_cuerpo text, p_url text default 'index.html')
returns void language plpgsql security definer set search_path = public as $$
begin
  perform llamar_push(jsonb_build_object('tabla', 'traspaso', 'para', p_para, 'title', left(p_titulo, 80), 'body', left(p_cuerpo, 160), 'url', p_url, 'tag', 'asistente-rutina'));
end $$;
revoke all on function avisar_usuario(uuid, text, text, text) from public, anon, authenticated;
grant execute on function avisar_usuario(uuid, text, text, text) to service_role;

-- Programa (o desprograma) el cron de una rutina según su configuración.
create or replace function rutina_cron(p_tipo text) returns void language plpgsql security definer set search_path = public, cron as $$
declare r rutinas; h int; d int; expr text; nombre text := 'rutina-' || p_tipo;
begin
  select * into r from rutinas where tipo = p_tipo;
  if exists (select 1 from cron.job where jobname = nombre) then perform cron.unschedule(nombre); end if;
  if r is null or not r.activa then return; end if;
  h := (r.hora + 3) % 24;                       -- Argentina = UTC-3
  if r.dia is null then
    expr := format('0 %s %s * *', h, case when r.hora + 3 >= 24 then 2 else 1 end);
  else
    d := case when r.hora + 3 >= 24 then (r.dia + 1) % 7 else r.dia end;
    expr := format('0 %s * * %s', h, d);
  end if;
  perform cron.schedule(nombre, expr, format($c$
    select net.http_post(
      url := 'https://gqromisweyqvdeeahxnl.supabase.co/functions/v1/rutinas',
      headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select clave_cron from public.secretario_config where id = 1)),
      body := '{"rutina":"%s"}'::jsonb, timeout_milliseconds := 300000);
  $c$, p_tipo));
end $$;
revoke all on function rutina_cron(text) from public, anon, authenticated;

-- Lo que usa la app (solo coordinación y administración).
create or replace function rutina_programar(p_tipo text, p_activa boolean, p_dia int, p_hora int)
returns rutinas language plpgsql security definer set search_path = public as $$
declare r rutinas;
begin
  if not es_gestor() then raise exception 'Solo coordinación o administración puede cambiar las rutinas'; end if;
  update rutinas set activa = p_activa, dia = case when tipo = 'mi_mes' then null else coalesce(p_dia, dia) end,
    hora = coalesce(p_hora, hora), actualizado = now() where tipo = p_tipo returning * into r;
  if r is null then raise exception 'Rutina desconocida'; end if;
  perform rutina_cron(p_tipo);
  return r;
end $$;
revoke all on function rutina_programar(text, boolean, int, int) from public, anon;
grant execute on function rutina_programar(text, boolean, int, int) to authenticated;

select rutina_cron(tipo) from rutinas;
