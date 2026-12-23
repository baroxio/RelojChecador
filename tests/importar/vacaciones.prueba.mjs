// Prueba de vacaciones (solicitar / resolver / cancelar) y de documentos requeridos y vencimientos, contra PostgreSQL real (PGlite).
// Ejecutar:  node vacaciones.prueba.mjs   (usa las dependencias de esta carpeta)
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "../..");
const db = new PGlite({ extensions: { btree_gist } });

await db.exec(`
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;
create schema if not exists auth; create schema if not exists extensions; create schema if not exists storage;
create table auth.users (id uuid primary key default gen_random_uuid(), aud text, role text, email text, raw_user_meta_data jsonb);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id), provider text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create extension if not exists btree_gist schema extensions;
create role respaldo login;
`);
for (const f of readdirSync(join(raiz, "supabase/migrations")).filter((n) => n.endsWith(".sql")).sort()) {
  try { await db.exec(readFileSync(join(raiz, "supabase/migrations", f), "utf8")); }
  catch (e) { console.error("No se pudo aplicar", f, e.message); process.exit(2); }
}
console.log("OK migraciones aplicadas");

const E = "00000000-0000-0000-0000-0000000000e1";
const E2 = "00000000-0000-0000-0000-0000000000e2";
const DUENO = "00000000-0000-0000-0000-0000000000a1";
const ADMIN = "00000000-0000-0000-0000-0000000000a3";
const SUP = "00000000-0000-0000-0000-0000000000a4";
const SUP2 = "00000000-0000-0000-0000-0000000000a5"; // supervisor sin sedes
const AJENO = "00000000-0000-0000-0000-0000000000a2";
const S1 = "00000000-0000-0000-0000-0000000000b1";
const S2 = "00000000-0000-0000-0000-0000000000b2";
const EMP1 = "00000000-0000-0000-0000-0000000000d1";
const EMP_BAJA = "00000000-0000-0000-0000-0000000000d3";
const EMP_AJENO = "00000000-0000-0000-0000-0000000000d9";

await db.exec(`
insert into auth.users (id, aud, role, email) values
  ('${DUENO}', 'authenticated', 'authenticated', 'dueno@p.local'), ('${ADMIN}', 'authenticated', 'authenticated', 'admin@p.local'),
  ('${SUP}', 'authenticated', 'authenticated', 'sup@p.local'), ('${SUP2}', 'authenticated', 'authenticated', 'sup2@p.local'),
  ('${AJENO}', 'authenticated', 'authenticated', 'ajeno@p.local');
insert into public.empresas (id, nombre) values ('${E}', 'Uno'), ('${E2}', 'Dos');
insert into public.miembros (empresa_id, user_id, rol) values
  ('${E}', '${DUENO}', 'dueno'), ('${E}', '${ADMIN}', 'admin'), ('${E}', '${SUP}', 'supervisor'), ('${E}', '${SUP2}', 'supervisor'),
  ('${E2}', '${AJENO}', 'dueno');
insert into public.sedes (id, empresa_id, nombre) values ('${S1}', '${E}', 'Centro'), ('${S2}', '${E2}', 'Otra');
insert into public.miembro_sedes (miembro_id, sede_id) select m.id, '${S1}' from public.miembros m where m.user_id = '${SUP}';
insert into public.empleados (id, empresa_id, sede_id, nombre, telefono, estado, fecha_ingreso) values
  ('${EMP1}', '${E}', '${S1}', 'Ana', '+523312345678', 'activo', '2020-03-01'),
  ('${EMP_BAJA}', '${E}', '${S1}', 'Beto', '+523312345677', 'baja', '2019-01-01'),
  ('${EMP_AJENO}', '${E2}', '${S2}', 'Otro', '+523312345670', 'activo', '2020-01-01');
`);

async function como(uid, fn) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`);
  try { return await fn(); } finally { await db.exec("reset role"); }
}
const falla = async (fn, patron) => { await assert.rejects(fn, patron); };
const solicitar = (uid, emp, ini, fin, dias, coment = null, aprobar = false) => como(uid, async () =>
  (await db.query("select public.solicitar_vacaciones($1, $2, $3, $4, $5, $6) id", [emp, ini, fin, dias, coment, aprobar])).rows[0].id);
const estadoDe = async (id) => (await db.query("select estado from public.vacaciones_solicitudes where id = $1", [id])).rows[0].estado;
const eventosVac = async () => (await db.query("select id, anulado, fecha_inicio::text ini, fecha_fin::text fin, con_goce, creado_por, motivo_anulacion from public.kardex_eventos where empleado_id = $1 and tipo = 'vacaciones' order by creado_at", [EMP1])).rows;

// ----- Vacaciones -----
// 1. El supervisor de la sede captura (pendiente); sin sede, otra empresa o trabajador de baja: no.
const v1 = await solicitar(SUP, EMP1, "2027-03-01", "2027-03-05", 5, "Viaje familiar");
assert.equal(await estadoDe(v1), "pendiente");
assert.equal((await eventosVac()).length, 0, "pendiente no toca el kárdex");
await falla(() => solicitar(SUP2, EMP1, "2027-04-01", "2027-04-02", 2), /No tienes permiso/);
await falla(() => solicitar(AJENO, EMP1, "2027-04-01", "2027-04-02", 2), /No tienes permiso/);
await falla(() => solicitar(DUENO, EMP_AJENO, "2027-04-01", "2027-04-02", 2), /No tienes permiso/);
await falla(() => solicitar(DUENO, EMP_BAJA, "2027-04-01", "2027-04-02", 2), /baja/);
console.log("OK solicitar: supervisor de la sede sí; sin sede, otra empresa y baja no");

// 2. Validaciones de fechas y días.
await falla(() => solicitar(DUENO, EMP1, "2027-04-05", "2027-04-01", 1), /fechas/);
await falla(() => solicitar(DUENO, EMP1, "2027-04-01", "2027-04-03", 0), /días a descontar/);
await falla(() => solicitar(DUENO, EMP1, "2027-04-01", "2027-04-03", 4), /días a descontar/);
await falla(() => solicitar(DUENO, EMP1, "2027-03-04", "2027-03-08", 2), /exclusion|conflicts|traslap/i); // empalma con v1
await solicitar(DUENO, EMP1, "2027-03-06", "2027-03-08", 2); // contigua, no empalma
console.log("OK validaciones: fechas, días y traslape");

// 3. Aprobar: solo dueño/admin. El supervisor no puede resolver ni aprobar de una vez.
await como(SUP, () => falla(() => db.query("select public.resolver_vacaciones($1, true)", [v1]), /Solo el dueño o un administrador/));
await falla(() => solicitar(SUP, EMP1, "2027-05-03", "2027-05-04", 2, null, true), /Solo el dueño o un administrador/);
await como(ADMIN, () => db.query("select public.resolver_vacaciones($1, true, 'Autorizado')", [v1]));
assert.equal(await estadoDe(v1), "aprobada");
let ev = await eventosVac();
assert.equal(ev.length, 1);
assert.equal(ev[0].ini, "2027-03-01"); assert.equal(ev[0].fin, "2027-03-05"); assert.equal(ev[0].con_goce, true); assert.equal(ev[0].creado_por, ADMIN);
await como(ADMIN, () => falla(() => db.query("select public.resolver_vacaciones($1, false)", [v1]), /ya fue resuelta/));
console.log("OK aprobar: solo dueño/admin, deja el renglón en el kárdex");

// 4. Rechazar no toca el kárdex y libera las fechas.
const v2 = await solicitar(DUENO, EMP1, "2027-06-01", "2027-06-02", 2);
await como(DUENO, () => db.query("select public.resolver_vacaciones($1, false, 'Temporada alta')", [v2]));
assert.equal(await estadoDe(v2), "rechazada");
assert.equal((await eventosVac()).length, 1);
await solicitar(DUENO, EMP1, "2027-06-01", "2027-06-02", 2); // las fechas quedaron libres
console.log("OK rechazar: sin kárdex y libera las fechas");

// 5. Aprobación inmediata (dueño/admin).
const v3 = await solicitar(DUENO, EMP1, "2027-07-05", "2027-07-09", 5, null, true);
assert.equal(await estadoDe(v3), "aprobada");
assert.equal((await eventosVac()).length, 2);

// 6. Cancelar: motivo obligatorio, anula el kárdex, libera fechas; solo dueño/admin.
await como(SUP, () => falla(() => db.query("select public.cancelar_vacaciones($1, 'no')", [v3]), /Solo el dueño o un administrador/));
await como(DUENO, async () => {
  await falla(() => db.query("select public.cancelar_vacaciones($1, '')", [v3]), /motivo/);
  await db.query("select public.cancelar_vacaciones($1, 'Cambio de planes')", [v3]);
  await falla(() => db.query("select public.cancelar_vacaciones($1, 'otra vez')", [v3]), /pendientes o aprobadas/);
});
assert.equal(await estadoDe(v3), "cancelada");
ev = await eventosVac();
assert.equal(ev.filter((e) => e.anulado).length, 1);
assert.match(ev.find((e) => e.anulado).motivo_anulacion, /Cambio de planes/);
await solicitar(DUENO, EMP1, "2027-07-05", "2027-07-09", 5);
console.log("OK cancelar: con motivo, anula el kárdex y libera las fechas");

// 7. Lectura y escritura directa.
const cuenta = (uid) => como(uid, async () => (await db.query("select count(*)::int n from public.vacaciones_solicitudes")).rows[0].n);
assert.ok((await cuenta(DUENO)) >= 5);
assert.ok((await cuenta(SUP)) >= 5, "el supervisor de la sede ve las solicitudes");
assert.equal(await cuenta(SUP2), 0, "el supervisor sin sede no ve nada");
assert.equal(await cuenta(AJENO), 0, "otra empresa no ve nada");
await como(DUENO, async () => {
  await falla(() => db.query("insert into public.vacaciones_solicitudes (empresa_id, empleado_id, fecha_inicio, fecha_fin, dias, solicitada_por) values ($1, $2, '2028-01-01', '2028-01-02', 2, $3)", [E, EMP1, DUENO]), /permission denied/i);
  await falla(() => db.query("update public.vacaciones_solicitudes set dias = 1", []), /permission denied/i);
  await falla(() => db.query("delete from public.vacaciones_solicitudes", []), /permission denied/i);
});
console.log("OK lectura por sede y sin escritura directa");

// ----- Documentos requeridos y vencimiento -----
// 8. fecha_vencimiento solo en documentos y no antes de la fecha del documento.
await db.exec("reset role");
const doc = (extra) => db.query(`insert into public.kardex_eventos (empresa_id, empleado_id, categoria, tipo, fecha_inicio, titulo, archivo_ruta, creado_por, ${extra.col})
  values ($1, $2, $3, $4, '2026-12-01', 'Doc', 'x/y/z.pdf', $5, $6)`, [E, EMP1, extra.cat ?? "documento", extra.tipo ?? "contrato", DUENO, extra.val]);
await doc({ col: "fecha_vencimiento", val: "2027-06-30" });
await falla(() => doc({ col: "fecha_vencimiento", val: "2026-11-30" }), /kardex_vencimiento_solo_documento|check/i);
await falla(() => db.query(`insert into public.kardex_eventos (empresa_id, empleado_id, categoria, tipo, fecha_inicio, titulo, creado_por, fecha_vencimiento)
  values ($1, $2, 'nota', 'nota', '2026-12-01', 'N', $3, '2027-01-01')`, [E, EMP1, DUENO]), /kardex_vencimiento_solo_documento|check/i);
console.log("OK vencimiento: solo documentos y no antes de su fecha");

// 9. Documentos requeridos: lee dueño/admin/supervisor; escriben dueño/admin; no se cruza entre empresas.
await como(ADMIN, async () => {
  await db.query("insert into public.documentos_requeridos (empresa_id, tipo, creado_por) values ($1, 'contrato', $2), ($1, 'curp', $2)", [E, ADMIN]);
  await falla(() => db.query("insert into public.documentos_requeridos (empresa_id, tipo, creado_por) values ($1, 'ine', $2)", [E, ADMIN]), /check/i);
  await falla(() => db.query("insert into public.documentos_requeridos (empresa_id, tipo, creado_por) values ($1, 'rfc', $2)", [E, DUENO]), /row-level security/i); // creado_por ajeno
});
const lee = (uid) => como(uid, async () => (await db.query("select count(*)::int n from public.documentos_requeridos")).rows[0].n);
assert.equal(await lee(SUP), 2); assert.equal(await lee(DUENO), 2); assert.equal(await lee(AJENO), 0);
await como(SUP, async () => {
  await falla(() => db.query("insert into public.documentos_requeridos (empresa_id, tipo, creado_por) values ($1, 'rfc', $2)", [E, SUP]), /row-level security/i);
  assert.equal((await db.query("delete from public.documentos_requeridos")).affectedRows, 0, "el supervisor no borra");
});
await como(AJENO, () => falla(() => db.query("insert into public.documentos_requeridos (empresa_id, tipo, creado_por) values ($1, 'rfc', $2)", [E, AJENO]), /row-level security/i));
await como(DUENO, async () => { assert.equal((await db.query("delete from public.documentos_requeridos where tipo = 'curp'")).affectedRows, 1); });
assert.equal(await lee(SUP), 1);
console.log("OK documentos requeridos: supervisor lee, dueño/admin escriben, sin cruce entre empresas");

// 10. Bitácora de ambas.
const bit = await db.query("select tabla, count(*)::int n from public.bitacora where tabla in ('vacaciones_solicitudes', 'documentos_requeridos') group by tabla");
assert.ok(bit.rows.length === 2 && bit.rows.every((r) => r.n >= 1));
console.log("OK bitácora: ambas tablas");

console.log("\nTodo bien.");
await db.close();
