-- Expediente completo y documentos por vencer.
--
--  1. Cada documento del kárdex puede traer una fecha de vencimiento (contrato temporal, certificado médico...).
--  2. La empresa elige qué documentos pide a todos sus trabajadores. El panel avisa quién tiene el
--     expediente incompleto y qué documentos están vencidos o por vencer.
--
-- Los eventos del kárdex siguen siendo inmutables: la fecha de vencimiento se captura al subir el documento.

alter table public.kardex_eventos
  add column fecha_vencimiento date;
alter table public.kardex_eventos
  add constraint kardex_vencimiento_solo_documento
  check (fecha_vencimiento is null or (categoria = 'documento' and fecha_vencimiento >= fecha_inicio));

create table public.documentos_requeridos (
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  tipo        text not null check (tipo in ('contrato', 'identificacion', 'curp', 'rfc', 'nss', 'comprobante_domicilio', 'certificado_medico')),
  creado_por  uuid references auth.users (id) on delete set null,
  creado_at   timestamptz not null default now(),
  primary key (empresa_id, tipo)
);

create trigger documentos_requeridos_bitacora after insert or update or delete on public.documentos_requeridos
  for each row execute function public.fn_bitacora();

alter table public.documentos_requeridos enable row level security;

-- El supervisor lo lee (necesita saber qué falta); solo dueño y administrador lo cambian.
create policy docreq_select on public.documentos_requeridos for select to authenticated
  using (private.tiene_rol(empresa_id, array['dueno', 'admin', 'supervisor']::public.rol_miembro[]));
create policy docreq_insert on public.documentos_requeridos for insert to authenticated
  with check (private.tiene_rol(empresa_id, array['dueno', 'admin']::public.rol_miembro[])
              and creado_por = (select auth.uid()));
create policy docreq_delete on public.documentos_requeridos for delete to authenticated
  using (private.tiene_rol(empresa_id, array['dueno', 'admin']::public.rol_miembro[]));

revoke all on public.documentos_requeridos from anon, authenticated;
grant select, insert, delete on public.documentos_requeridos to authenticated;
grant all on public.documentos_requeridos to service_role;

comment on table public.documentos_requeridos is
  'Documentos que la empresa pide en el expediente de todos sus trabajadores (los faltantes se avisan en el panel).';
