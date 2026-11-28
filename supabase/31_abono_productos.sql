-- 31: el abono se divide en mano de obra + productos (precio de venta). 70/30 solo sobre la mano de obra; los productos son de la empresa.
alter table clientes add column if not exists abono_prod numeric not null default 0 check (abono_prod >= 0);
create or replace function public.abono_emp(cid uuid, monto numeric) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select monto - round(greatest(monto - least(coalesce((select abono_prod from clientes where id = cid), 0), monto), 0) * 0.7);
$$;
-- pagar(): la parte de abonos usa sum(abono_emp(cliente_id, monto)) en vez de 30% del total (ver migración aplicada "abono_productos").
-- mi_administracion(): edificios[] incluye abono_prod (migración "mi_administracion_abono_prod").
