-- Parte semanal: clave para que pg_cron llame a la función parte-semanal, y la tarea de los lunes 8:00 (Argentina = 11:00 UTC).
alter table secretario_config add column if not exists clave_cron text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
select cron.schedule('parte-semanal', '0 11 * * 1', $$
  select net.http_post(
    url := 'https://gqromisweyqvdeeahxnl.supabase.co/functions/v1/parte-semanal',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select clave_cron from public.secretario_config where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);
