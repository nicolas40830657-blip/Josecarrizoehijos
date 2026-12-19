-- Borradores de WhatsApp de Tu Secretario: destinatario (teléfono) y PDF adjunto (bucket privado "documentos").
alter table secretario_mensajes add column if not exists telefono text;
alter table secretario_mensajes add column if not exists para_nombre text;
alter table secretario_mensajes add column if not exists administracion_id uuid references administraciones(id) on delete set null;
alter table secretario_mensajes add column if not exists archivo text;
alter table secretario_mensajes add column if not exists archivo_nombre text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;
create policy documentos_gestor_leer on storage.objects for select to authenticated using (bucket_id = 'documentos' and es_gestor());
create policy documentos_gestor_subir on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and es_gestor());
