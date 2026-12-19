-- Datos estructurados de un mensaje (tarjeta visual del parte semanal).
alter table secretario_mensajes add column if not exists datos jsonb;
