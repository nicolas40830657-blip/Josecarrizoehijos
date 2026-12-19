-- clientes.cuit (CUIT del consorcio, para reconocer facturas)
alter table clientes add column if not exists cuit text;
