-- La selfie queda apagada por defecto: cada empresa la activa solo si la pide
-- (Administrar → Lugares). Las sedes y empleados que heredan siguen a su empresa.
alter table public.empresas alter column selfie_requerida set default false;
update public.empresas set selfie_requerida = false where selfie_requerida;
comment on column public.empresas.selfie_requerida is
  'Si el bot pide y guarda la selfie en cada registro. Apagada por defecto; la sede o el empleado pueden cambiarla.';
