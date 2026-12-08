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
