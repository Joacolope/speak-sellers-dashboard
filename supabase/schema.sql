-- Dashboard de ventas · schema de Supabase (los {{PLACEHOLDERS}} los completa scripts/db-setup.mjs desde cliente.json)
-- Se aplica solo en cada deploy (scripts/db-setup.mjs). También se puede pegar
-- en el SQL Editor. Idempotente: correrlo de nuevo no rompe ni borra nada.
--
-- Seguridad:
--  · Nadie anónimo lee ni escribe (se revocan permisos a anon).
--  · Usuarios logueados con Google leen SOLO si su email está en `usuarios` y activo.
--  · Escribir solo lo hace el servidor (service role) después de verificar el rol.
--  · Las vistas respetan RLS (security_invoker).

create extension if not exists "pgcrypto";

-- ───────────────────────── Enums ─────────────────────────
do $$ begin
  create type source_t as enum ('ghl','meta','ig','manual','agente','migracion');
exception when duplicate_object then null; end $$;
do $$ begin
  create type fuente_t as enum ('Instagram','WhatsApp','Webinar','YouTube','Referido','Otro');
exception when duplicate_object then null; end $$;
do $$ begin
  create type asistio_t as enum ('Asistió','No show','Canceló','Pendiente');
exception when duplicate_object then null; end $$;
do $$ begin
  create type compro_t as enum ('Si','No','Reserva');
exception when duplicate_object then null; end $$;
do $$ begin
  create type metodo_pago_t as enum ('PIF','Cuotas','Reserva');
exception when duplicate_object then null; end $$;
do $$ begin
  create type campana_t as enum ('follow_me','webinar');
exception when duplicate_object then null; end $$;
do $$ begin
  create type tipo_historia_t as enum ('CTA a LM','CTA de Venta','Nutrición','Q&A','Personal');
exception when duplicate_object then null; end $$;
do $$ begin
  create type formato_reel_t as enum ('Reel','Carrusel','Imagen');
exception when duplicate_object then null; end $$;
do $$ begin
  create type frecuencia_costo_t as enum ('Mensual','Anual','Único');
exception when duplicate_object then null; end $$;

-- ───────────────────────── Tablas ─────────────────────────
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'ghl',
  notas text,
  ghl_contact_id text unique,
  nombre text not null,
  email text,
  telefono text,
  pais text,
  instagram text,
  fuente fuente_t,
  tags text[] default '{}',
  closer_en_actividad text,
  rango_comisiones text,
  nicho text,
  dato_previo text,
  cualificacion_economica int check (cualificacion_economica between 1 and 10),
  primer_punto_contacto text,
  ultimo_punto_contacto text,
  etapa_pipeline text
);

-- Cita que no es una llamada de venta (p. ej. un cliente que agendó su onboarding por el link de ventas).
-- No se borra porque GoHighLevel la volvería a traer: se marca y el dashboard no la cuenta.
alter table agendas add column if not exists ignorada boolean not null default false;

-- Link a la grabación de la llamada (Fathom).
alter table agendas add column if not exists fathom_url text;

-- Link a la conversación de ManyChat del lead (para ver de dónde vino cada venta).
alter table leads add column if not exists manychat_url text;
-- Trazabilidad inversa de cada venta: desde cuándo nos sigue, cómo agendó, si hubo setter y el recorrido en una línea.
alter table leads add column if not exists seguidor_desde date;
alter table leads add column if not exists como_agendo text;
alter table leads add column if not exists intervino_setter boolean;
alter table leads add column if not exists recorrido text;
-- Datos que trae el sync de ManyChat (solo lectura): etiquetas, alta y última interacción.
alter table leads add column if not exists manychat_tags text[];
alter table leads add column if not exists manychat_desde timestamptz;
alter table leads add column if not exists manychat_ultima timestamptz;

create table if not exists agendas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'ghl',
  notas text,
  ghl_event_id text unique,
  lead_id uuid not null references leads(id) on delete cascade,
  closer text not null,  -- id corto del closer (cliente.json)
  fecha_llamada timestamptz not null,
  fecha_agendada timestamptz,
  estado_ghl text,
  confirmada_whatsapp boolean,
  asistio asistio_t not null default 'Pendiente',
  oferta_hecha boolean,
  compro compro_t,
  producto text,
  cash_collected numeric(12,2),
  revenue numeric(12,2),
  metodo_pago metodo_pago_t,
  reprogramada_desde timestamptz
);
create index if not exists agendas_fecha_idx on agendas (fecha_llamada);
create index if not exists agendas_lead_idx on agendas (lead_id);

create table if not exists cobranzas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  agenda_id uuid not null references agendas(id) on delete cascade,
  fecha_cobro date not null,
  monto_cobrado numeric(12,2) not null,
  pendiente numeric(12,2),
  cuotas_restantes int,
  proximo_vencimiento date,
  closer text not null,  -- id corto del closer (cliente.json)
  es_reembolso boolean not null default false
);
create index if not exists cobranzas_fecha_idx on cobranzas (fecha_cobro);

create table if not exists setter_diario (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  fecha date not null unique,
  conv_organicas int,
  conv_pagadas int,
  bienvenidas int,
  conv_frio int,
  mensajes_seguimiento int,
  respuestas int,           -- outbound con respuesta: cuenta como conversación
  seguimientos int,
  links_enviados int,
  agendas int
);
-- Outbound por canal: conv_frio / mensajes_seguimiento / respuestas son de Instagram; estas, de WhatsApp.
alter table setter_diario add column if not exists frio_wa int;
alter table setter_diario add column if not exists seguimiento_wa int;
alter table setter_diario add column if not exists respuestas_wa int;
-- Velocidad de respuesta en los DMs de Instagram (la calcula el cron con la API de mensajes).
alter table setter_diario add column if not exists tr_mediana_min numeric(8,1);
alter table setter_diario add column if not exists tr_promedio_min numeric(8,1);
alter table setter_diario add column if not exists pct_rapidas numeric(5,4);
alter table setter_diario add column if not exists sin_respuesta int;
alter table setter_diario add column if not exists conv_api int;          -- conversaciones con ida y vuelta según Instagram
alter table setter_diario add column if not exists respuestas_lentas jsonb;
-- Conversaciones nuevas del día contadas solas por el webhook de ManyChat (se usan si el setter no cargó su reporte).
alter table setter_diario add column if not exists conv_manychat int;
alter table setter_diario add column if not exists chats_manychat int;   -- personas distintas que escribieron ese día
create table if not exists conversaciones_manychat (
  fecha date not null,
  subscriber_id text not null,
  nombre text,
  instagram text,
  nuevo boolean not null default false,   -- el contacto se creó ese día en ManyChat
  created_at timestamptz not null default now(),
  primary key (fecha, subscriber_id)
);

create table if not exists ads_diario (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'meta',
  notas text,
  fecha date not null,
  campana campana_t not null,
  inversion numeric(12,2) not null default 0,
  impresiones int,
  alcance int,
  frecuencia numeric(8,2),
  cpm numeric(10,2),
  ctr numeric(8,4),
  visitas_perfil int,
  seguidores int,
  conversaciones int,
  bitacora text,
  unique (fecha, campana)
);
-- Campañas de webinar: registros que reporta Meta (no conversaciones).
alter table ads_diario add column if not exists registros int;
-- Follow Me Ads: comentarios en los anuncios (además de conversaciones y seguidores).
alter table ads_diario add column if not exists comentarios int;

-- Foto de las campañas de Meta (la pisa el cron): estado, presupuesto y rendimiento.
create table if not exists campanas_meta (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'meta',
  nombre text not null,
  estado text not null,                -- effective_status: ACTIVE, PAUSED, ...
  objetivo text,
  tipo text not null default 'otra' check (tipo in ('follow_me','webinar','otra')),
  presupuesto_diario numeric(12,2),
  presupuesto_total numeric(12,2),
  inicio timestamptz,
  fin timestamptz,
  inversion_7d numeric(12,2),
  resultados_7d int,
  inversion_mes numeric(12,2),
  resultados_mes int,
  resultado text                       -- qué cuenta como resultado (registros, seguidores, conversaciones)
);

create table if not exists organico_diario (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'ig',
  notas text,
  fecha date not null unique,
  tipo_historia tipo_historia_t,
  views_primera int,
  views_ultima int,
  cantidad_historias int,
  respuestas int,
  respuestas_encuesta int,
  formato_reel formato_reel_t,
  tipo_cta text,
  comentarios_48h int
);

create table if not exists organico_piezas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'ig',
  notas text,
  ig_media_id text not null unique,
  fecha date not null,
  tipo text not null check (tipo in ('reel','historia')),
  titulo text not null,
  views int,
  alcance int,
  comentarios int,
  respuestas int,
  guardados int,
  compartidos int,
  promocionado boolean not null default false,
  url text,
  a_confirmar boolean not null default false
);

create table if not exists ajustes_mensuales (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  mes date not null unique,
  costo_software numeric(12,2),
  objetivo_asistencia numeric(5,4) default {{OBJ_ASISTENCIA}},
  objetivo_cierre_oferta numeric(5,4) default {{OBJ_CIERRE}}
);
-- Metas del mes (para la barra de avance y la proyección).
alter table ajustes_mensuales add column if not exists meta_revenue numeric(12,2) check (meta_revenue >= 0);
alter table ajustes_mensuales add column if not exists meta_cash numeric(12,2) check (meta_cash >= 0);
alter table ajustes_mensuales add column if not exists meta_ventas int check (meta_ventas >= 0);
alter table ajustes_mensuales add column if not exists meta_agendas int check (meta_agendas >= 0);
alter table ajustes_mensuales add column if not exists editado_por text;

-- % de comisión de cada closer sobre lo cobrado (neto de reembolsos).
-- Un cambio de % cierra la fila vieja (fecha_baja) y abre una nueva.
create table if not exists comisiones (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  closer text not null,  -- id corto del closer (cliente.json)
  porcentaje numeric(5,2) not null check (porcentaje >= 0 and porcentaje <= 100),
  fecha_alta date not null default current_date,
  fecha_baja date,
  editado_por text,
  check (fecha_baja is null or fecha_baja >= fecha_alta)
);

-- Comisión de cada plataforma de pago: % sobre cada cobro + fijo por cobro (USD), con historial.
create table if not exists comisiones_plataformas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  plataforma text not null check (plataforma in ('Stripe','Wise','Cripto','Efectivo','Mercado Pago','DólarApp','Hotmart','Relay','Payoneer','Prex','Ualá','Otro')),
  porcentaje numeric(5,2) not null check (porcentaje >= 0 and porcentaje <= 100),
  fijo numeric(10,2) not null default 0 check (fijo >= 0),
  fecha_alta date not null default current_date,
  fecha_baja date,
  editado_por text,
  check (fecha_baja is null or fecha_baja >= fecha_alta)
);

-- Comisiones iniciales: las carga scripts/db-setup.mjs desde cliente.json (comisionInicial de cada closer),
-- una sola vez, si la tabla está vacía. Después se cambian desde Costos.

-- Webinars: registrados y asistentes de cada uno (para el embudo de Webinar).
create table if not exists webinars (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  fecha date not null unique,
  nombre text,
  registrados int check (registrados >= 0),
  asistentes int check (asistentes >= 0),
  editado_por text
);
-- Registrados que cumplen el perfil (respuestas del formulario de registro).
alter table webinars add column if not exists registrados_calificados int check (registrados_calificados >= 0);
-- Presupuesto de anuncios del webinar (USD), para ver cuánto queda por invertir.
alter table webinars add column if not exists presupuesto numeric(12,2) check (presupuesto >= 0);


-- Quién puede entrar. El login es con Google; si el email no está acá (o está
-- inactivo) no ve nada. admin y editor cargan datos; lector solo mira.
create table if not exists usuarios (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  nombre text,
  rol text not null default 'lector' check (rol in ('admin','editor','lector')),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ultimo_ingreso timestamptz
);

-- Los usuarios autorizados se cargan desde ADMIN_EMAILS / EDITOR_EMAILS / LECTOR_EMAILS (scripts/db-setup.mjs).

-- Software y costos fijos. Cuenta desde fecha_alta hasta fecha_baja (incluida).
-- Anual = monto/12 por mes. Único = entero en el mes de fecha_alta.
-- Un cambio de precio cierra la fila vieja y abre una nueva (historial intacto).
create table if not exists costos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  nombre text not null,
  categoria text not null default 'Otro',
  frecuencia frecuencia_costo_t not null default 'Mensual',
  monto numeric(12,2) not null check (monto >= 0),
  fecha_alta date not null default current_date,
  fecha_baja date,
  check (fecha_baja is null or fecha_baja >= fecha_alta)
);

-- Ángulos de comunicación (marketing): qué mensaje se está usando, en qué etapa del embudo y si funciona.
create table if not exists angulos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'manual',
  notas text,
  nombre text not null,
  etapa text not null default 'TOFU' check (etapa in ('TOFU','MOFU','BOFU')),
  estado text not null default 'Probando' check (estado in ('Funcionando','Probando','Descartado')),
  tipo text,
  formato text,
  hook text,
  resultado text,
  url text,
  -- Palabras para cruzar con las etiquetas de ManyChat y los reels (p. ej. "precio al principio", "CTA INFO")
  palabras_clave text[] not null default '{}',
  editado_por text
);

-- De dónde sale el dato del ángulo (chat del equipo, ManyChat, Instagram, lo dijo alguien)
alter table angulos add column if not exists fuente text;
-- Canal del ángulo: el contenido orgánico (Marketing) y los anuncios del webinar (Anuncios) se miden por separado
alter table angulos add column if not exists canal text not null default 'organico' check (canal in ('organico','webinar'));

create table if not exists log_agente (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source source_t not null default 'agente',
  notas text,
  fecha timestamptz not null default now(),
  resumen text not null,
  cambios jsonb,
  pendientes jsonb
);

-- Los costos (software, herramientas) se cargan desde la pantalla Costos.

-- Tarifas de plataformas de cobro (se cargan una sola vez, si la tabla está vacía).
-- Planilla de plataformas: Stripe (cuenta US, tarjeta internacional) 4,4 % + 1 % de conversión + 0,30 USD.
-- Las plataformas que no se precargan usan su tarifa por defecto del código (lib/plataformas.ts).
insert into comisiones_plataformas (plataforma, porcentaje, fijo, fecha_alta, notas, source)
select v.plataforma, v.pct, v.fijo, date '2026-08-01', v.notas, 'manual'
from (values
  ('Stripe', 2.9::numeric, 0.30::numeric, 'Tarjeta nacional 2,9 % + 0,30 USD'),
  ('Wise', 0.5, 0, 'Transferencia/conversión ~0,5 %'),
  ('Mercado Pago', 7.25, 0, 'Crédito al instante 5,99 % + 21 % IVA'),
  ('DólarApp', 0, 3, 'Recepción USDc/ACH: 3 USD fijo'),
  ('Efectivo', 0, 0, null),
  ('Cripto', 0, 0, 'Binance P2P / USDT: sin comisión de plataforma')
) as v(plataforma, pct, fijo, notas)
where not exists (select 1 from comisiones_plataformas);

-- Auditoría: quién hizo cada carga manual (email o "token:claude")
alter table leads add column if not exists editado_por text;
-- Por dónde entró cada cobro
alter table cobranzas add column if not exists plataforma text check (plataforma in ('Stripe','Wise','Cripto','Efectivo','Mercado Pago','DólarApp','Hotmart','Relay','Payoneer','Prex','Ualá','Otro'));
-- Funnel por el que entró el lead (para los embudos por fuente)
-- Orgánico (incluye Follow Me Ads), Webinar o YouTube. Valores viejos se leen como Orgánico.
alter table leads add column if not exists funnel text;
alter table leads drop constraint if exists leads_funnel_check;
alter table leads add constraint leads_funnel_check check (funnel in ('Orgánico','Webinar','YouTube','Follow Me Ads','Lead magnet'));
-- UTMs del link por el que agendó (atribución de GoHighLevel)
alter table leads add column if not exists utm_source text;
alter table leads add column if not exists utm_medium text;
alter table leads add column if not exists utm_campaign text;
alter table leads add column if not exists utm_content text;
alter table leads add column if not exists utm_term text;
alter table setter_diario add column if not exists editado_por text;
-- Inbound (el lead escribió primero) u Outbound (salió de un mensaje en frío)
alter table leads add column if not exists canal text not null default 'Inbound' check (canal in ('Inbound','Outbound'));
alter table agendas add column if not exists editado_por text;
alter table cobranzas add column if not exists editado_por text;
-- Comisión del setter de ese pago (10 % cuando intervino), tal como la lleva la planilla de ingresos
alter table cobranzas add column if not exists comision_setter numeric;
-- Seguimiento de lo que falta cobrar: quién lo sigue y cuándo se lo contactó por última vez
alter table cobranzas add column if not exists responsable text;
alter table cobranzas add column if not exists ultimo_contacto date;
-- Plan de pagos de lo que falta: [{"fecha":"2026-12-10","monto":500}, ...]. Sin plan, todo el saldo vence en proximo_vencimiento.
alter table cobranzas add column if not exists plan_pagos jsonb;
-- Tipo de venta: una renovación o un upsell de un cliente que ya compró es back end, no una venta nueva.
-- Vacío = se deduce sola (renovación si el lead ya había comprado más de 45 días antes).
alter table agendas add column if not exists tipo_venta text check (tipo_venta in ('Nueva','Renovación','Upsell'));
-- Descripción de la publicación (para deducir de qué ángulo habla) y etapa del embudo cargada a mano
alter table organico_piezas add column if not exists caption text;
alter table organico_piezas add column if not exists etapa text check (etapa in ('TOFU','MOFU','BOFU'));
alter table costos add column if not exists editado_por text;
alter table ajustes_mensuales add column if not exists editado_por text;

-- ───────────────────────── Closers configurables ─────────────────────────
-- Antes el closer era un enum fijo (closer_t). Ahora es texto y los válidos salen de cliente.json.
-- Bases creadas con el enum se convierten acá una sola vez (las vistas se recrean más abajo).
do $$ begin
  if exists (select 1 from pg_type where typname = 'closer_t') then
    drop view if exists v_closer_mes, v_metricas_mes, v_funnel_mes, v_top_organico_mes, v_cobranzas_pendientes, v_costos_mes cascade;
    alter table agendas alter column closer type text using closer::text;
    alter table cobranzas alter column closer type text using closer::text;
    alter table comisiones alter column closer type text using closer::text;
    drop type closer_t;
  end if;
end $$;
-- Los objetivos por defecto de ajustes_mensuales siguen a cliente.json si cambian.
alter table ajustes_mensuales alter column objetivo_asistencia set default {{OBJ_ASISTENCIA}};
alter table ajustes_mensuales alter column objetivo_cierre_oferta set default {{OBJ_CIERRE}};

-- ───────────────────────── updated_at automático ─────────────────────────
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['leads','agendas','cobranzas','setter_diario','ads_diario','campanas_meta','organico_diario','organico_piezas','ajustes_mensuales','costos','comisiones','comisiones_plataformas','webinars','usuarios','log_agente','angulos'] loop
    execute format('drop trigger if exists %I_updated_at on %I', t, t);
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- ───────────────────────── Costos por mes ─────────────────────────
-- Software del mes (USD). Si no hay ningún costo cargado, devuelve null y se usa
-- ajustes_mensuales.costo_software como respaldo.
create or replace function costo_software_mes(p_mes date) returns numeric language sql stable as $$
  select case when not exists (select 1 from costos) then null else round(coalesce(sum(
    case
      when frecuencia = 'Único' then case when date_trunc('month', fecha_alta) = date_trunc('month', p_mes) then monto else 0 end
      when fecha_alta <= (date_trunc('month', p_mes) + interval '1 month - 1 day')::date
       and (fecha_baja is null or fecha_baja >= date_trunc('month', p_mes)::date)
        then case when frecuencia = 'Anual' then monto / 12 else monto end
      else 0
    end), 0), 2) end
  from costos
$$;

-- Comisiones del mes: % vigente de cada closer × lo cobrado ese mes por él (neto).
-- null si todavía no se cargó ningún %.
create or replace function comisiones_mes(p_mes date) returns numeric language sql stable as $$
  with cobrado as (
    select closer, sum(monto_cobrado) as base from cobranzas
    where date_trunc('month', fecha_cobro) = date_trunc('month', p_mes)
    group by closer
  ), pct as (
    select distinct on (closer) closer, porcentaje from comisiones
    where fecha_alta <= (date_trunc('month', p_mes) + interval '1 month - 1 day')::date
      and (fecha_baja is null or fecha_baja >= date_trunc('month', p_mes)::date)
    order by closer, fecha_alta desc
  )
  select case when not exists (select 1 from comisiones) then null
    else round(coalesce((select sum(c.base * p.porcentaje / 100) from cobrado c join pct p using (closer)), 0), 2) end
$$;

-- Comisiones de plataformas del mes: % × cobros positivos + fijo × cantidad (los reembolsos no devuelven comisión).
create or replace function comisiones_plataformas_mes(p_mes date) returns numeric language sql stable as $$
  with cobros as (
    select plataforma, sum(monto_cobrado) as bruto, count(*) as n from cobranzas
    where monto_cobrado > 0 and plataforma is not null
      and date_trunc('month', fecha_cobro) = date_trunc('month', p_mes)
    group by plataforma
  ), tarifa as (
    select distinct on (plataforma) plataforma, porcentaje, fijo from comisiones_plataformas
    where fecha_alta <= (date_trunc('month', p_mes) + interval '1 month - 1 day')::date
      and (fecha_baja is null or fecha_baja >= date_trunc('month', p_mes)::date)
    order by plataforma, fecha_alta desc
  )
  select case when not exists (select 1 from comisiones_plataformas) then null
    else round(coalesce((select sum(c.bruto * t.porcentaje / 100 + t.fijo * c.n) from cobros c join tarifa t using (plataforma)), 0), 2) end
$$;

create or replace view v_costos_mes with (security_invoker = true) as
select m.mes::date as mes, costo_software_mes(m.mes::date) as software, comisiones_mes(m.mes::date) as comisiones,
       comisiones_plataformas_mes(m.mes::date) as plataformas
from generate_series(date_trunc('month', now()) - interval '24 months', date_trunc('month', now()) + interval '1 month', interval '1 month') as m(mes);

-- ───────────────────────── Vistas ─────────────────────────
-- Todo se calcula, nada se tipea.

create or replace view v_funnel_mes with (security_invoker = true) as
with ag as (
  select date_trunc('month', fecha_llamada at time zone '{{ZONA_HORARIA}}')::date as mes,
         count(*) as agendas,
         count(*) filter (where asistio = 'Asistió') as asistencias,
         count(*) filter (where oferta_hecha) as ofertas,
         count(*) filter (where compro in ('Si','Reserva')) as cierres,
         coalesce(sum(revenue) filter (where compro in ('Si','Reserva')), 0) as revenue_bruto
  from agendas group by 1
), conv as (
  -- Conversaciones con ida y vuelta: inbound (orgánicas + pagadas) + outbound con respuesta
  select date_trunc('month', fecha)::date as mes,
         sum(coalesce(conv_organicas,0) + coalesce(conv_pagadas,0) + coalesce(respuestas,0)) as conversaciones
  from setter_diario group by 1
), rf as (
  -- Solo reembolsos de ventas que siguen contando como venta (parciales); una venta
  -- devuelta por completo ya salió del conteo con compro = 'No'.
  select date_trunc('month', c.fecha_cobro)::date as mes, coalesce(sum(abs(c.monto_cobrado)),0) as reembolsos
  from cobranzas c join agendas a on a.id = c.agenda_id
  where c.es_reembolso and a.compro in ('Si','Reserva') group by 1
)
select ag.mes, conv.conversaciones, ag.agendas, ag.asistencias, ag.ofertas, ag.cierres,
       ag.revenue_bruto - coalesce(rf.reembolsos,0) as ventas_usd
from ag left join conv using (mes) left join rf using (mes);

create or replace view v_metricas_mes with (security_invoker = true) as
with f as (select * from v_funnel_mes),
ag as (
  select date_trunc('month', fecha_llamada at time zone '{{ZONA_HORARIA}}')::date as mes,
         count(*) filter (where asistio = 'No show') as no_show,
         count(*) filter (where compro = 'Reserva') as reservas
  from agendas group by 1
),
st as (
  select date_trunc('month', fecha)::date as mes,
         sum(conv_organicas) as conv_organicas, sum(conv_pagadas) as conv_pagadas,
         sum(respuestas) as conv_outbound,
         sum(seguimientos) as seguimientos, sum(links_enviados) as links_enviados
  from setter_diario group by 1
),
ads as (select date_trunc('month', fecha)::date as mes, sum(inversion) as inversion_ads from ads_diario group by 1),
aj as (
  select f.mes, coalesce(costo_software_mes(f.mes), a.costo_software) as costo_software, comisiones_mes(f.mes) as comisiones,
         comisiones_plataformas_mes(f.mes) as plataformas
  from v_funnel_mes f left join ajustes_mensuales a on a.mes = f.mes
),
cash as (
  select date_trunc('month', c.fecha_cobro)::date as mes,
         sum(c.monto_cobrado) filter (where not c.es_reembolso and date_trunc('month', a.fecha_llamada at time zone '{{ZONA_HORARIA}}')::date = date_trunc('month', c.fecha_cobro)::date) as new_cash,
         sum(c.monto_cobrado) filter (where not c.es_reembolso and date_trunc('month', a.fecha_llamada at time zone '{{ZONA_HORARIA}}')::date <> date_trunc('month', c.fecha_cobro)::date) as old_cash
  from cobranzas c join agendas a on a.id = c.agenda_id group by 1
)
select f.mes,
       st.conv_organicas, st.conv_pagadas, st.conv_outbound, f.conversaciones, st.seguimientos, st.links_enviados, f.agendas,
       f.asistencias,
       case when f.agendas > 0 then f.asistencias::numeric / f.agendas end as pct_asistencia,
       ag.no_show,
       case when f.agendas > 0 then ag.no_show::numeric / f.agendas end as pct_no_show,
       ag.reservas, f.cierres as ventas, f.ofertas,
       case when f.agendas > 0 then f.cierres::numeric / f.agendas end as pct_cierre_total,
       case when f.asistencias > 0 then f.cierres::numeric / f.asistencias end as pct_cierre_asistencia,
       case when f.ofertas > 0 then f.cierres::numeric / f.ofertas end as pct_cierre_oferta,
       f.ventas_usd - coalesce(ads.inversion_ads,0) - coalesce(aj.costo_software,0) - coalesce(aj.comisiones,0) - coalesce(aj.plataformas,0) as cash_collected,
       f.ventas_usd as revenue,
       coalesce(cash.new_cash,0) as new_cash, coalesce(cash.old_cash,0) as old_cash,
       case when f.conversaciones > 0 then f.agendas::numeric / f.conversaciones end as pct_agenda_conversacion,
       case when st.links_enviados > 0 then f.agendas::numeric / st.links_enviados end as pct_agenda_link,
       coalesce(ads.inversion_ads,0) as inversion_ads, aj.costo_software, aj.comisiones, aj.plataformas as comisiones_plataformas
from f left join ag using (mes) left join st using (mes) left join ads using (mes) left join aj using (mes) left join cash using (mes);

create or replace view v_closer_mes with (security_invoker = true) as
select date_trunc('month', fecha_llamada at time zone '{{ZONA_HORARIA}}')::date as mes, closer,
       count(*) as agendas,
       count(*) filter (where asistio = 'Asistió') as asistencias,
       case when count(*) > 0 then (count(*) filter (where asistio = 'Asistió'))::numeric / count(*) end as pct_show,
       count(*) filter (where oferta_hecha) as ofertas,
       count(*) filter (where compro in ('Si','Reserva')) as cierres,
       case when count(*) filter (where oferta_hecha) > 0 then (count(*) filter (where compro in ('Si','Reserva')))::numeric / (count(*) filter (where oferta_hecha)) end as pct_cierre,
       coalesce(sum(cash_collected) filter (where compro in ('Si','Reserva')),0) as cash,
       coalesce(sum(revenue) filter (where compro in ('Si','Reserva')),0) as revenue
from agendas group by 1, 2;

create or replace view v_top_organico_mes with (security_invoker = true) as
select * from (
  select date_trunc('month', fecha)::date as mes, 'historia_respuestas' as ranking, ig_media_id, titulo, fecha, respuestas as valor,
         row_number() over (partition by date_trunc('month', fecha) order by respuestas desc nulls last) as pos
  from organico_piezas where tipo = 'historia' and not promocionado
  union all
  select date_trunc('month', fecha)::date, 'reel_comentarios', ig_media_id, titulo, fecha, comentarios,
         row_number() over (partition by date_trunc('month', fecha) order by comentarios desc nulls last)
  from organico_piezas where tipo = 'reel' and not promocionado
  union all
  select date_trunc('month', fecha)::date, 'reel_views', ig_media_id, titulo, fecha, views,
         row_number() over (partition by date_trunc('month', fecha) order by views desc nulls last)
  from organico_piezas where tipo = 'reel' and not promocionado
) t where pos <= 5;

create or replace view v_cobranzas_pendientes with (security_invoker = true) as
select distinct on (c.agenda_id)
       c.agenda_id, l.nombre, c.closer, c.pendiente, c.cuotas_restantes, c.proximo_vencimiento, c.fecha_cobro as ultimo_cobro
from cobranzas c
join agendas a on a.id = c.agenda_id
join leads l on l.id = a.lead_id
where c.pendiente > 0
order by c.agenda_id, c.fecha_cobro desc;

-- ───────────────────────── RLS y permisos ─────────────────────────
-- ¿El usuario logueado (JWT de Supabase Auth) está en la lista y activo?
create or replace function es_usuario_permitido() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where email = lower(coalesce(auth.jwt() ->> 'email', '')) and activo
  )
$$;

do $$
declare t text;
begin
  foreach t in array array['leads','agendas','cobranzas','setter_diario','ads_diario','campanas_meta','organico_diario','organico_piezas','ajustes_mensuales','costos','comisiones','comisiones_plataformas','webinars','log_agente','angulos','conversaciones_manychat'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists %I_anon_lee on %I', t, t);           -- política vieja, insegura
    execute format('drop policy if exists %I_lectura_permitidos on %I', t, t);
    execute format('create policy %I_lectura_permitidos on %I for select to authenticated using (es_usuario_permitido())', t, t);
  end loop;
end $$;

alter table usuarios enable row level security;
alter table usuarios force row level security;
drop policy if exists usuarios_ve_su_fila on usuarios;
create policy usuarios_ve_su_fila on usuarios for select to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Sin acceso anónimo; los logueados solo leen (RLS filtra); escribir es solo del servidor.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
revoke all on function es_usuario_permitido() from public, anon;
grant execute on function es_usuario_permitido() to authenticated;
revoke all on function costo_software_mes(date) from public, anon;
grant execute on function costo_software_mes(date) to authenticated;
revoke all on function comisiones_mes(date) from public, anon;
grant execute on function comisiones_mes(date) to authenticated;
revoke all on function comisiones_plataformas_mes(date) from public, anon;
grant execute on function comisiones_plataformas_mes(date) to authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;

-- Socio/a que compró junto con el lead (p. ej. dos socias que pagan un mismo programa): sus etiquetas de ManyChat
-- también cuentan para el recorrido y los ángulos de esa venta
alter table leads add column if not exists socio_nombre text;
alter table leads add column if not exists socio_manychat_url text;
alter table leads add column if not exists socio_manychat_tags text[];
-- Etiquetas de ManyChat de algo que el lead hizo después de comprar (p. ej. comentó un reel): no cuentan para atribuir la venta.
alter table leads add column if not exists tags_post_compra text[];
-- Cuándo se creó el contacto en GoHighLevel (registro al webinar, formulario o primera agenda). Junto con
-- manychat_desde marca el primer contacto del lead, base de Time to book y Time to buy.
alter table leads add column if not exists ghl_desde timestamptz;
alter table leads add column if not exists socio_email text;
-- El nombre se corrigió a mano (p. ej. GoHighLevel lo trae mal escrito): el sync no lo vuelve a pisar
alter table leads add column if not exists nombre_fijo boolean not null default false;
