-- Usuario editor pedido por el operador (12/12/2026): puede ver y cargar datos, no administrar.
-- Alta o reactivación; si ya existía con un rol más alto, no se lo baja.
insert into usuarios (email, rol) values ('lackyedicion@gmail.com', 'editor')
on conflict (email) do update set
  activo = true,
  rol = case when usuarios.rol = 'admin' then 'admin' else 'editor' end;
