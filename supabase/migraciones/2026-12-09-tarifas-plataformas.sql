-- Planilla de plataformas del cliente (09/12/2026).
-- 1. Hotmart pasa a ser una plataforma de cobro válida (su tarifa por defecto vive en lib/plataformas.ts).
-- Se borra el check viejo de la columna plataforma (sea cual sea su nombre) y se crea el nuevo.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tabla, c.conname
    from pg_constraint c
    where c.contype = 'c' and c.conrelid in ('comisiones_plataformas'::regclass, 'cobranzas'::regclass)
      and pg_get_constraintdef(c.oid) like '%DólarApp%'
  loop
    execute format('alter table %s drop constraint %I', r.tabla, r.conname);
  end loop;
end $$;
alter table comisiones_plataformas add constraint comisiones_plataformas_plataforma_check
  check (plataforma in ('Stripe','Wise','Cripto','Efectivo','Mercado Pago','DólarApp','Hotmart','Relay','Payoneer','Prex','Ualá','Otro'));
alter table cobranzas add constraint cobranzas_plataforma_check
  check (plataforma in ('Stripe','Wise','Cripto','Efectivo','Mercado Pago','DólarApp','Hotmart','Relay','Payoneer','Prex','Ualá','Otro'));

-- 2. Stripe desde diciembre: tarjeta internacional 4,4 % + 1 % de conversión = 5,4 % + 0,30 USD.
--    Cierra la tarifa anterior el 30/11 y carga la nueva una sola vez (idempotente).
update comisiones_plataformas set fecha_baja = date '2026-11-30'
where plataforma = 'Stripe' and fecha_baja is null and fecha_alta < date '2026-12-01'
  and not exists (select 1 from comisiones_plataformas where plataforma = 'Stripe' and fecha_alta = date '2026-12-01');
insert into comisiones_plataformas (plataforma, porcentaje, fijo, fecha_alta, notas, source)
select 'Stripe', 5.4, 0.30, date '2026-12-01', 'Planilla de plataformas: tarjeta internacional 4,4 % + 1 % de conversión + 0,30 USD', 'manual'
where not exists (select 1 from comisiones_plataformas where plataforma = 'Stripe' and fecha_alta = date '2026-12-01');
