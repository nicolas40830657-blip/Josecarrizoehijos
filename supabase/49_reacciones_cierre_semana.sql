-- Reacciones en el chat del equipo y cierre de semana del Secretario al grupo (sábados 18:00 Argentina = 21:00 UTC).
create table if not exists chat_reacciones (
  mensaje_id uuid not null references chat_equipo(id) on delete cascade,
  usuario_id uuid not null default auth.uid() references perfiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','👏','🔥','😂','🙌')),
  creado timestamptz not null default now(),
  primary key (mensaje_id, usuario_id, emoji)
);
alter table chat_reacciones enable row level security;
create policy reac_ver on chat_reacciones for select to authenticated using (true);
create policy reac_poner on chat_reacciones for insert to authenticated with check (usuario_id = auth.uid());
create policy reac_sacar on chat_reacciones for delete to authenticated using (usuario_id = auth.uid());
create policy solo_equipo on chat_reacciones as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
alter table secretario_config add column if not exists cierre_semana_grupo boolean not null default true;
select cron.schedule('cierre-semana', '0 21 * * 6', $$
  select net.http_post(
    url := 'https://gqromisweyqvdeeahxnl.supabase.co/functions/v1/parte-semanal',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select clave_cron from public.secretario_config where id = 1)),
    body := '{"tipo":"cierre_semana"}'::jsonb, timeout_milliseconds := 150000);
$$);
