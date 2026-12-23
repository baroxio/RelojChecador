-- Historial de salario por empleado.
--
-- Cada cambio de salario es una fila con su vigencia («vigente desde»). El salario de una fecha es el de la
-- fila más reciente cuya vigencia ya llegó. Las filas no se editan ni se borran: solo se anulan, con motivo
-- (igual que el kárdex y las checadas), para que el historial sirva de evidencia.
--
-- Solo dueño y administrador ven y escriben salarios; el supervisor no ve ninguno. Todo se escribe con
-- registrar_salario() y anular_salario(), que además dejan el movimiento en el kárdex SIN el monto
-- (el kárdex sí lo ve el supervisor).

create table public.empleado_salarios (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null,
  empleado_id      uuid not null,
  monto            numeric(12, 2) not null check (monto > 0 and monto < 10000000),
  periodicidad     text not null check (periodicidad in ('diario', 'semanal', 'quincenal', 'mensual')),
  vigente_desde    date not null,
  motivo           text check (motivo is null or length(motivo) <= 500),
  creado_por       uuid not null references auth.users (id),
  creado_at        timestamptz not null default now(),
  anulado          boolean not null default false,
  anulado_por      uuid references auth.users (id),
  anulado_at       timestamptz,
  motivo_anulacion text check (motivo_anulacion is null or length(motivo_anulacion) <= 500),
  foreign key (empleado_id, empresa_id) references public.empleados (id, empresa_id) on delete cascade,
  check (not anulado or (anulado_at is not null and length(btrim(coalesce(motivo_anulacion, ''))) >= 2))
);
-- Un solo salario vigente por día y por empleado (los anulados no cuentan).
create unique index empleado_salarios_vigencia_uq on public.empleado_salarios (empleado_id, vigente_desde)
  where not anulado;
create index empleado_salarios_empresa_idx on public.empleado_salarios (empresa_id, creado_at desc);

-- Una vez guardado, solo se puede anular: nada más cambia ni se borra.
create function public.fn_salarios_solo_anular() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los salarios no se borran; se anulan.' using errcode = '42501';
  end if;
  if old.anulado then
    raise exception 'El salario ya está anulado.' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'anulado' - 'anulado_por' - 'anulado_at' - 'motivo_anulacion')
     is distinct from
     (to_jsonb(old) - 'anulado' - 'anulado_por' - 'anulado_at' - 'motivo_anulacion') then
    raise exception 'Un salario no se edita; solo se anula.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.fn_salarios_solo_anular() from public, anon, authenticated;
create trigger salarios_no_editar before update or delete on public.empleado_salarios
  for each row execute function public.fn_salarios_solo_anular();

create trigger empleado_salarios_bitacora after insert or update or delete on public.empleado_salarios
  for each row execute function public.fn_bitacora();

alter table public.empleado_salarios enable row level security;

-- Solo lectura directa; las escrituras pasan por las funciones de abajo.
create policy salarios_select on public.empleado_salarios for select to authenticated
  using (private.tiene_rol(empresa_id, array['dueno', 'admin']::public.rol_miembro[]));

revoke all on public.empleado_salarios from anon, authenticated;
grant select on public.empleado_salarios to authenticated;
grant all on public.empleado_salarios to service_role;

-- ---------------------------------------------------------------------------
-- Registrar un salario (y dejar el movimiento en el kárdex, sin el monto).
-- ---------------------------------------------------------------------------
create function public.registrar_salario(
  p_empleado uuid, p_monto numeric, p_periodicidad text, p_vigente_desde date, p_motivo text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_empresa uuid;
  v_id      uuid;
  v_previo  boolean;
begin
  select e.empresa_id into v_empresa from public.empleados e where e.id = p_empleado;
  if v_uid is null or v_empresa is null
     or not private.tiene_rol(v_empresa, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede registrar salarios.' using errcode = '42501';
  end if;
  if p_vigente_desde is null then
    raise exception 'Indica desde qué fecha vale el salario.' using errcode = '22023';
  end if;

  select exists (select 1 from public.empleado_salarios s where s.empleado_id = p_empleado and not s.anulado)
    into v_previo;

  insert into public.empleado_salarios (empresa_id, empleado_id, monto, periodicidad, vigente_desde, motivo, creado_por)
  values (v_empresa, p_empleado, p_monto, p_periodicidad, p_vigente_desde, nullif(btrim(p_motivo), ''), v_uid)
  returning id into v_id;

  insert into public.kardex_eventos (empresa_id, empleado_id, categoria, tipo, fecha_inicio, titulo, detalle, creado_por)
  values (v_empresa, p_empleado, 'laboral', 'cambio_sueldo', p_vigente_desde,
          case when v_previo then 'Cambio de sueldo' else 'Sueldo registrado' end,
          'El monto se consulta en la pestaña Sueldo (solo dueño y administrador).', v_uid);

  return v_id;
end $$;
revoke execute on function public.registrar_salario(uuid, numeric, text, date, text) from public, anon;
grant execute on function public.registrar_salario(uuid, numeric, text, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Anular un salario capturado por error (queda en el historial, marcado).
-- ---------------------------------------------------------------------------
create function public.anular_salario(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_empresa uuid;
begin
  select s.empresa_id into v_empresa from public.empleado_salarios s where s.id = p_id;
  if v_uid is null or v_empresa is null
     or not private.tiene_rol(v_empresa, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede anular salarios.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 2 then
    raise exception 'Escribe el motivo de la anulación.' using errcode = '22023';
  end if;
  update public.empleado_salarios
     set anulado = true, anulado_por = v_uid, anulado_at = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
end $$;
revoke execute on function public.anular_salario(uuid, text) from public, anon;
grant execute on function public.anular_salario(uuid, text) to authenticated;

comment on table public.empleado_salarios is
  'Historial de salario por empleado. Solo dueño y administrador. No se edita ni se borra: se anula.';
