-- Facturas que la empresa emite y manda por mail (abonos de edificios y trabajos).
alter table clientes add column if not exists email_factura text;
create table if not exists facturas (
  id uuid primary key default gen_random_uuid(),
  mes text check (mes ~ '^\d{4}-\d{2}$'),
  administracion_id uuid references administraciones(id) on delete set null,
  cliente_id uuid references clientes(id) on delete set null,
  trabajo_id uuid references trabajos(id) on delete set null,
  concepto text not null,
  numero text,
  monto numeric not null default 0,
  email text,
  estado text not null default 'enviada' check (estado in ('pendiente','enviada','pagada','anulada')),
  enviada timestamptz,
  gmail_id text,
  creado timestamptz not null default now(),
  creado_por uuid references perfiles(id)
);
create index if not exists facturas_mes on facturas(mes);
alter table facturas enable row level security;
create policy facturas_gestor on facturas for all to authenticated using (es_gestor()) with check (es_gestor());
create policy solo_equipo on facturas as restrictive for all to authenticated using (es_equipo()) with check (es_equipo());
