-- El Secretario puede publicar en el chat del equipo (sin autor humano) con una tarjeta visual.
alter table chat_equipo alter column autor_id drop not null;
alter table chat_equipo add column if not exists bot text;
alter table chat_equipo add column if not exists tarjeta jsonb;
alter table chat_equipo drop constraint if exists chat_equipo_check;
alter table chat_equipo add constraint chat_equipo_check check (texto is not null or foto is not null or tarjeta is not null);
alter table chat_equipo add constraint chat_equipo_autor_o_bot check (autor_id is not null or bot is not null);
create or replace function avisar_equipo(p_titulo text, p_cuerpo text, p_url text default 'index.html')
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  for u in select id from perfiles where activo loop
    perform llamar_push(jsonb_build_object('tabla', 'traspaso', 'para', u, 'title', left(p_titulo, 80), 'body', left(p_cuerpo, 160), 'url', p_url, 'tag', 'secretario-equipo'));
  end loop;
end $$;
revoke all on function avisar_equipo(text, text, text) from public, anon, authenticated;
grant execute on function avisar_equipo(text, text, text) to service_role;

-- Cierre mensual: día 1 a las 8:00 (Argentina = 11:00 UTC).
select cron.schedule('cierre-mensual', '0 11 1 * *', $$
  select net.http_post(
    url := 'https://gqromisweyqvdeeahxnl.supabase.co/functions/v1/parte-semanal',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select clave_cron from public.secretario_config where id = 1)),
    body := '{"tipo":"mensual"}'::jsonb, timeout_milliseconds := 150000);
$$);
