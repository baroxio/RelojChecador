-- Que el respaldo diario del NAS incluya a TODOS los usuarios del panel (auth.users y auth.identities)
-- sin darle al NAS un usuario con más permisos.
--
-- Supabase no deja leer el esquema `auth` al usuario de solo lectura `respaldo`. Esta función, que
-- pertenece a postgres (sí puede leerlo), entrega esos datos en JSON y SOLO la puede ejecutar `respaldo`.
-- Ojo: el JSON incluye las contraseñas ya cifradas (encrypted_password) y los datos de cada usuario:
-- el respaldo hay que guardarlo con cuidado.

create function private.respaldo_auth() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'generado', now(),
    'users',      coalesce((select jsonb_agg(to_jsonb(u) order by u.id) from auth.users u), '[]'::jsonb),
    'identities', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from auth.identities i), '[]'::jsonb))
$$;
revoke execute on function private.respaldo_auth() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'respaldo') then
    grant usage on schema private to respaldo;
    grant execute on function private.respaldo_auth() to respaldo;
  end if;
end $$;

comment on function private.respaldo_auth() is
  'Usuarios e identidades del panel en JSON para el respaldo diario. Solo la ejecuta el rol respaldo.';
