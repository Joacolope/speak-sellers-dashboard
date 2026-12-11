-- Planilla de pasarelas de pago (11/12/2026): Relay, Payoneer, Prex y Ualá pasan a ser plataformas de cobro válidas.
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
