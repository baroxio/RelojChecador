-- Vacaciones: solicitudes con aprobación.
--
-- Quien captura (dueño, administrador o supervisor de la sede del trabajador) deja la solicitud «pendiente»;
-- dueño y administrador la aprueban o la rechazan. Al aprobar se anota en el kárdex (incidencia «vacaciones»,
-- con goce), que ya alimenta el resumen anual. Cancelar una aprobada anula ese renglón del kárdex.
-- El saldo (días que le tocan por antigüedad menos los tomados) lo calcula el panel con la tabla de la LFT;
-- aquí no se bloquea pasarse del saldo, porque la empresa puede conceder más días.
--
-- Nada se escribe directo en la tabla: todo pasa por solicitar_/resolver_/cancelar_vacaciones.

create table public.vacaciones_solicitudes (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null,
  empleado_id            uuid not null,
  fecha_inicio           date not null,
  fecha_fin              date not null,
  dias                   smallint not null check (dias > 0 and dias <= 366),
  estado                 text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'cancelada')),
  comentario             text check (comentario is null or length(comentario) <= 500),
  solicitada_por         uuid not null references auth.users (id),
  solicitada_at          timestamptz not null default now(),
  resuelta_por           uuid references auth.users (id),
  resuelta_at            timestamptz,
  comentario_resolucion  text check (comentario_resolucion is null or length(comentario_resolucion) <= 500),
  kardex_evento_id       uuid references public.kardex_eventos (id),
  foreign key (empleado_id, empresa_id) references public.empleados (id, empresa_id) on delete cascade,
  check (fecha_fin >= fecha_inicio),
  check (dias <= (fecha_fin - fecha_inicio) + 1),
  -- Un trabajador no puede tener dos solicitudes vivas que se traslapen.
  exclude using gist (empleado_id with =, daterange(fecha_inicio, fecha_fin, '[]') with &&)
    where (estado in ('pendiente', 'aprobada'))
);
create index vacaciones_empleado_idx on public.vacaciones_solicitudes (empleado_id, fecha_inicio desc);
create index vacaciones_empresa_idx  on public.vacaciones_solicitudes (empresa_id, estado, fecha_inicio desc);

create trigger vacaciones_solicitudes_bitacora after insert or update or delete on public.vacaciones_solicitudes
  for each row execute function public.fn_bitacora();

alter table public.vacaciones_solicitudes enable row level security;

create policy vacaciones_select on public.vacaciones_solicitudes for select to authenticated
  using (private.tiene_rol(empresa_id, array['dueno', 'admin', 'supervisor']::public.rol_miembro[])
         and private.puede_ver_empleado(empleado_id));

revoke all on public.vacaciones_solicitudes from anon, authenticated;
grant select on public.vacaciones_solicitudes to authenticated;
grant all on public.vacaciones_solicitudes to service_role;

-- ---------------------------------------------------------------------------
-- Aprobar o rechazar (dueño y administrador). Compartida por solicitar con aprobación inmediata.
-- ---------------------------------------------------------------------------
create function private.resolver_vacaciones(p_id uuid, p_aprobar boolean, p_comentario text, p_uid uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.vacaciones_solicitudes;
  v_evento uuid;
begin
  select * into s from public.vacaciones_solicitudes where id = p_id for update;
  if not found then raise exception 'La solicitud no existe.' using errcode = 'P0002'; end if;
  if s.estado <> 'pendiente' then
    raise exception 'La solicitud ya fue resuelta (%).', s.estado using errcode = '22023';
  end if;

  if p_aprobar then
    insert into public.kardex_eventos (empresa_id, empleado_id, categoria, tipo, fecha_inicio, fecha_fin, titulo, detalle, con_goce, creado_por)
    values (s.empresa_id, s.empleado_id, 'incidencia', 'vacaciones', s.fecha_inicio, s.fecha_fin, 'Vacaciones',
            s.dias || case when s.dias = 1 then ' día' else ' días' end || ' de vacaciones.' ||
              coalesce(E'\n' || nullif(btrim(s.comentario), ''), ''), true, p_uid)
    returning id into v_evento;
  end if;

  update public.vacaciones_solicitudes
     set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
         resuelta_por = p_uid, resuelta_at = now(),
         comentario_resolucion = nullif(btrim(p_comentario), ''),
         kardex_evento_id = v_evento
   where id = p_id;
end $$;
revoke execute on function private.resolver_vacaciones(uuid, boolean, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Capturar una solicitud. Dueño y administrador pueden aprobarla de una vez.
-- ---------------------------------------------------------------------------
create function public.solicitar_vacaciones(
  p_empleado uuid, p_inicio date, p_fin date, p_dias integer, p_comentario text default null, p_aprobar boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_empresa uuid;
  v_estado  public.estado_empleado;
  v_id      uuid;
begin
  select e.empresa_id, e.estado into v_empresa, v_estado from public.empleados e where e.id = p_empleado;
  if v_uid is null or v_empresa is null
     or not private.tiene_rol(v_empresa, array['dueno', 'admin', 'supervisor']::public.rol_miembro[])
     or not private.puede_ver_empleado(p_empleado) then
    raise exception 'No tienes permiso para registrar vacaciones de este trabajador.' using errcode = '42501';
  end if;
  if v_estado = 'baja' then
    raise exception 'El trabajador está dado de baja.' using errcode = '22023';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio then
    raise exception 'Revisa las fechas: la última no puede ser anterior a la primera.' using errcode = '22023';
  end if;
  if p_dias is null or p_dias < 1 or p_dias > (p_fin - p_inicio) + 1 then
    raise exception 'Los días a descontar deben ser de 1 hasta los días del periodo.' using errcode = '22023';
  end if;
  if p_aprobar and not private.tiene_rol(v_empresa, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede aprobar vacaciones.' using errcode = '42501';
  end if;

  insert into public.vacaciones_solicitudes (empresa_id, empleado_id, fecha_inicio, fecha_fin, dias, comentario, solicitada_por)
  values (v_empresa, p_empleado, p_inicio, p_fin, p_dias, nullif(btrim(p_comentario), ''), v_uid)
  returning id into v_id;

  if p_aprobar then
    perform private.resolver_vacaciones(v_id, true, null, v_uid);
  end if;
  return v_id;
end $$;
revoke execute on function public.solicitar_vacaciones(uuid, date, date, integer, text, boolean) from public, anon;
grant execute on function public.solicitar_vacaciones(uuid, date, date, integer, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Aprobar o rechazar una solicitud pendiente.
-- ---------------------------------------------------------------------------
create function public.resolver_vacaciones(p_id uuid, p_aprobar boolean, p_comentario text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_empresa uuid;
begin
  select s.empresa_id into v_empresa from public.vacaciones_solicitudes s where s.id = p_id;
  if v_uid is null or v_empresa is null
     or not private.tiene_rol(v_empresa, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede resolver vacaciones.' using errcode = '42501';
  end if;
  perform private.resolver_vacaciones(p_id, p_aprobar, p_comentario, v_uid);
end $$;
revoke execute on function public.resolver_vacaciones(uuid, boolean, text) from public, anon;
grant execute on function public.resolver_vacaciones(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Cancelar una solicitud pendiente o aprobada (con motivo). Si estaba aprobada, anula su renglón del kárdex.
-- ---------------------------------------------------------------------------
create function public.cancelar_vacaciones(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  s     public.vacaciones_solicitudes;
begin
  select * into s from public.vacaciones_solicitudes where id = p_id for update;
  if v_uid is null or not found
     or not private.tiene_rol(s.empresa_id, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede cancelar vacaciones.' using errcode = '42501';
  end if;
  if s.estado not in ('pendiente', 'aprobada') then
    raise exception 'Solo se cancelan solicitudes pendientes o aprobadas.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 2 then
    raise exception 'Escribe el motivo de la cancelación.' using errcode = '22023';
  end if;

  if s.kardex_evento_id is not null then
    update public.kardex_eventos
       set anulado = true, anulado_por = v_uid, anulado_at = now(),
           motivo_anulacion = 'Vacaciones canceladas: ' || btrim(p_motivo)
     where id = s.kardex_evento_id and not anulado;
  end if;
  update public.vacaciones_solicitudes
     set estado = 'cancelada', resuelta_por = v_uid, resuelta_at = now(), comentario_resolucion = btrim(p_motivo)
   where id = p_id;
end $$;
revoke execute on function public.cancelar_vacaciones(uuid, text) from public, anon;
grant execute on function public.cancelar_vacaciones(uuid, text) to authenticated;

comment on table public.vacaciones_solicitudes is
  'Solicitudes de vacaciones. Se escriben con solicitar_/resolver_/cancelar_vacaciones; al aprobar quedan en el kárdex.';
