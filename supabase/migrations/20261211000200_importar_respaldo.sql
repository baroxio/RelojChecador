-- Restaurar un respaldo por archivo (Administrar > Respaldo).
--
-- El panel baja un archivo con los datos de la empresa y, para restaurar, lo manda aquí por lotes.
-- La función SOLO AGREGA lo que falta (on conflict do nothing): nunca cambia ni borra lo que ya existe,
-- así que se puede repetir sin riesgo y no duplica registros ni bitácora.
--
--  - Solo dueño y administrador de la empresa.
--  - Toda fila se fuerza a la empresa indicada: un archivo no puede escribir en otra empresa.
--  - Los usuarios que ya no existen (creado_por, solicitada_por...) se sustituyen por quien restaura
--    cuando la columna es obligatoria, y se dejan vacíos cuando no lo es.
--  - Cada lote es una sola transacción: si una fila no cumple las reglas, el lote completo no se aplica.

create function private.usuario_existente(p_id text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where u.id = nullif(p_id, '')::uuid
$$;
revoke execute on function private.usuario_existente(text) from public, anon, authenticated;

create function public.importar_respaldo(p_empresa uuid, p_tabla text, p_filas jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_total integer;
  v_n     integer;
begin
  if v_uid is null or not private.tiene_rol(p_empresa, array['dueno', 'admin']::public.rol_miembro[]) then
    raise exception 'Solo el dueño o un administrador puede restaurar un respaldo.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' then
    raise exception 'El lote debe ser una lista de filas.' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_filas);
  if v_total > 1000 then
    raise exception 'El lote trae % filas; el máximo es 1000.', v_total using errcode = '22023';
  end if;

  case p_tabla
    when 'sedes' then
      insert into public.sedes
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.sedes, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'geocercas' then
      insert into public.geocercas
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.geocercas, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'horarios' then
      insert into public.horarios
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.horarios, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'horario_dias' then
      -- cruza_medianoche es una columna calculada: no se inserta.
      insert into public.horario_dias (id, horario_id, dia_semana, hora_entrada, hora_salida, minutos_pausa)
      select r.id, r.horario_id, r.dia_semana, r.hora_entrada, r.hora_salida, r.minutos_pausa
        from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.horario_dias, f) r
       where exists (select 1 from public.horarios h where h.id = r.horario_id and h.empresa_id = p_empresa)
      on conflict do nothing;

    when 'dias_festivos' then
      insert into public.dias_festivos
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.dias_festivos, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'empleados' then
      insert into public.empleados
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.empleados, f || jsonb_build_object(
          'empresa_id', p_empresa,
          'user_id', to_jsonb(private.usuario_existente(f ->> 'user_id')),
          'supervisor_id', (select to_jsonb(m.id) from public.miembros m
                             where m.id = nullif(f ->> 'supervisor_id', '')::uuid and m.empresa_id = p_empresa))) r
      on conflict do nothing;

    when 'empleado_horarios' then
      insert into public.empleado_horarios
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.empleado_horarios, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'consentimientos' then
      insert into public.consentimientos
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.consentimientos, f || jsonb_build_object('empresa_id', p_empresa)) r
      on conflict do nothing;

    when 'registros' then
      -- Lo que no viene en el archivo (selfies, sesiones del chat) se deja vacío; el registro no lo necesita.
      -- Un registro manual exige quién lo creó: si ese usuario ya no existe, queda quien restaura y el
      -- original se anota en el motivo.
      insert into public.registros
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.registros, f || jsonb_build_object(
          'empresa_id', p_empresa,
          'sesion_id', null,
          'medio_id', (select to_jsonb(md.id) from public.medios md
                        where md.id = nullif(f ->> 'medio_id', '')::uuid and md.empresa_id = p_empresa),
          'geocerca_id', (select to_jsonb(g.id) from public.geocercas g
                           where g.id = nullif(f ->> 'geocerca_id', '')::uuid and g.empresa_id = p_empresa),
          'creado_por', case
              when private.usuario_existente(f ->> 'creado_por') is not null then f -> 'creado_por'
              when f ->> 'canal' = 'manual' then to_jsonb(v_uid)
              else 'null'::jsonb end,
          'motivo', case
              when f ->> 'canal' = 'manual' and private.usuario_existente(f ->> 'creado_por') is null
                then to_jsonb(coalesce(f ->> 'motivo', '') || ' [creado por un usuario que ya no existe: ' || coalesce(f ->> 'creado_por', '?') || ']')
              else f -> 'motivo' end)) r
      on conflict do nothing;

    when 'correcciones' then
      insert into public.correcciones
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.correcciones, f || jsonb_build_object(
          'empresa_id', p_empresa,
          'solicitada_por', to_jsonb(private.usuario_existente(f ->> 'solicitada_por')),
          'resuelto_por', to_jsonb(private.usuario_existente(f ->> 'resuelto_por')))) r
      on conflict do nothing;

    when 'kardex_eventos' then
      -- Solo el texto del evento. Los documentos adjuntos (PDF, fotos) no viajan en el archivo.
      insert into public.kardex_eventos
      select r.* from jsonb_array_elements(p_filas) f,
        lateral jsonb_populate_record(null::public.kardex_eventos, f || jsonb_build_object(
          'empresa_id', p_empresa,
          'creado_por', coalesce(to_jsonb(private.usuario_existente(f ->> 'creado_por')), to_jsonb(v_uid)),
          'anulado_por', to_jsonb(private.usuario_existente(f ->> 'anulado_por')))) r
      on conflict do nothing;

    else
      raise exception 'Tabla no permitida en el respaldo: %', p_tabla using errcode = '22023';
  end case;

  get diagnostics v_n = row_count;
  return jsonb_build_object('tabla', p_tabla, 'recibidas', v_total, 'agregadas', v_n, 'ya_existian', v_total - v_n);
end $$;

revoke execute on function public.importar_respaldo(uuid, text, jsonb) from public, anon;
grant execute on function public.importar_respaldo(uuid, text, jsonb) to authenticated;

comment on function public.importar_respaldo(uuid, text, jsonb) is
  'Restaura un lote de un respaldo por archivo. Solo agrega lo que falta; nunca cambia ni borra. Dueño y administrador.';
