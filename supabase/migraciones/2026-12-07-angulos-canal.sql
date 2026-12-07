-- Canal del ángulo: el contenido orgánico (Marketing) y los anuncios del webinar (Anuncios) se miden por separado.
alter table angulos add column if not exists canal text not null default 'organico' check (canal in ('organico','webinar'));
