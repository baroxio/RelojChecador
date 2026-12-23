// Prueba del historial de salario (registrar_salario / anular_salario / permisos) contra PostgreSQL real (PGlite).
// Ejecutar:  node salarios.prueba.mjs   (usa las dependencias de esta carpeta)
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
const AJENO = "00000000-0000-0000-0000-0000000000a2";
const S1 = "00000000-0000-0000-0000-0000000000b1";
const EMP1 = "00000000-0000-0000-0000-0000000000d1";
const EMP_AJENO = "00000000-0000-0000-0000-0000000000d9";
const S2 = "00000000-0000-0000-0000-0000000000b2";

await db.exec(`
insert into auth.users (id, aud, role, email) values
  ('${DUENO}', 'authenticated', 'authenticated', 'dueno@p.local'), ('${ADMIN}', 'authenticated', 'authenticated', 'admin@p.local'),
  ('${SUP}', 'authenticated', 'authenticated', 'sup@p.local'), ('${AJENO}', 'authenticated', 'authenticated', 'ajeno@p.local');
insert into public.empresas (id, nombre) values ('${E}', 'Uno'), ('${E2}', 'Dos');
insert into public.miembros (empresa_id, user_id, rol) values
  ('${E}', '${DUENO}', 'dueno'), ('${E}', '${ADMIN}', 'admin'), ('${E}', '${SUP}', 'supervisor'), ('${E2}', '${AJENO}', 'dueno');
insert into public.sedes (id, empresa_id, nombre) values ('${S1}', '${E}', 'Centro'), ('${S2}', '${E2}', 'Otra');
insert into public.miembro_sedes (miembro_id, sede_id)
  select m.id, '${S1}' from public.miembros m where m.user_id = '${SUP}';
insert into public.empleados (id, empresa_id, sede_id, nombre, telefono, estado) values
  ('${EMP1}', '${E}', '${S1}', 'Ana', '+523312345678', 'activo'),
  ('${EMP_AJENO}', '${E2}', '${S2}', 'Otro', '+523312345670', 'activo');
`);

// Corre como un usuario del panel (rol authenticated + RLS), como lo hace Supabase.
async function como(uid, fn) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`);
  try { return await fn(); } finally { await db.exec("reset role"); }
}
const falla = async (fn, patron) => { await assert.rejects(fn, patron); };
const registrar = (emp, monto, per, desde, motivo = null) =>
  db.query("select public.registrar_salario($1, $2, $3, $4, $5) id", [emp, monto, per, desde, motivo]);

// 1. Dueño y admin registran; el supervisor y otra empresa, no.
const id1 = (await como(DUENO, () => registrar(EMP1, 230, "diario", "2026-01-01", "Ingreso"))).rows[0].id;
const id2 = (await como(ADMIN, () => registrar(EMP1, 260, "diario", "2026-06-01", "Aumento por desempeño"))).rows[0].id;
await como(SUP, () => falla(() => registrar(EMP1, 999, "diario", "2026-07-01"), /Solo el dueño o un administrador/));
await como(AJENO, () => falla(() => registrar(EMP1, 999, "diario", "2026-07-01"), /Solo el dueño o un administrador/));
await como(DUENO, () => falla(() => registrar(EMP_AJENO, 999, "diario", "2026-07-01"), /Solo el dueño o un administrador/));
console.log("OK registrar: dueño y admin sí; supervisor y otra empresa no");

// 2. Validaciones.
await como(DUENO, async () => {
  await falla(() => registrar(EMP1, 0, "diario", "2026-08-01"), /check/i);
  await falla(() => registrar(EMP1, -5, "diario", "2026-08-01"), /check/i);
  await falla(() => registrar(EMP1, 100, "anual", "2026-08-01"), /check/i);
  await falla(() => registrar(EMP1, 100, "diario", null), /fecha/);
  await falla(() => registrar(EMP1, 270, "diario", "2026-06-01"), /duplicate|unique|único/i); // misma vigencia
});
console.log("OK validaciones: monto, periodicidad, fecha y vigencia repetida");

// 3. Lectura: dueño y admin ven; supervisor y otra empresa no ven ninguna fila.
const filas = async (uid) => como(uid, async () => (await db.query("select count(*)::int n from public.empleado_salarios")).rows[0].n);
assert.equal(await filas(DUENO), 2);
assert.equal(await filas(ADMIN), 2);
assert.equal(await filas(SUP), 0);
assert.equal(await filas(AJENO), 0);
console.log("OK lectura: solo dueño y admin");

// 4. Escritura directa bloqueada (todo pasa por las funciones).
await como(DUENO, async () => {
  await falla(() => db.query("insert into public.empleado_salarios (empresa_id, empleado_id, monto, periodicidad, vigente_desde, creado_por) values ($1, $2, 1, 'diario', '2026-09-01', $3)", [E, EMP1, DUENO]), /permission denied/i);
  await falla(() => db.query("update public.empleado_salarios set monto = 1 where id = $1", [id1]), /permission denied/i);
  await falla(() => db.query("delete from public.empleado_salarios where id = $1", [id1]), /permission denied/i);
});
// Aun con permisos totales (service_role), no se edita ni se borra.
await db.exec("reset role");
await falla(() => db.query("update public.empleado_salarios set monto = 1 where id = $1", [id1]), /no se edita/);
await falla(() => db.query("delete from public.empleado_salarios where id = $1", [id1]), /no se borran/);
console.log("OK inmutable: sin escritura directa, sin editar, sin borrar");

// 5. El kárdex recibe el movimiento SIN monto; el supervisor lo ve.
const kardex = await como(SUP, async () => (await db.query(
  "select titulo, detalle, valor_anterior, valor_nuevo, creado_por from public.kardex_eventos where empleado_id = $1 and tipo = 'cambio_sueldo' order by fecha_inicio", [EMP1])).rows);
assert.equal(kardex.length, 2);
assert.equal(kardex[0].titulo, "Sueldo registrado");
assert.equal(kardex[1].titulo, "Cambio de sueldo");
for (const k of kardex) {
  assert.equal(k.valor_anterior, null); assert.equal(k.valor_nuevo, null);
  assert.ok(!/\d{3}/.test(`${k.titulo} ${k.detalle}`), "el kárdex no debe traer el monto");
}
assert.equal(kardex[0].creado_por, DUENO);
assert.equal(kardex[1].creado_por, ADMIN);
console.log("OK kárdex: movimiento sin monto, visible al supervisor");

// 6. Anular: dueño/admin con motivo; supervisor no; no se anula dos veces.
await como(SUP, () => falla(() => db.query("select public.anular_salario($1, 'x1')", [id2]), /Solo el dueño o un administrador/));
await como(DUENO, async () => {
  await falla(() => db.query("select public.anular_salario($1, '')", [id2]), /motivo/);
  await db.query("select public.anular_salario($1, 'Capturado con error')", [id2]);
  await falla(() => db.query("select public.anular_salario($1, 'otra vez')", [id2]), /ya está anulado/);
  const r = (await db.query("select anulado, anulado_por, motivo_anulacion from public.empleado_salarios where id = $1", [id2])).rows[0];
  assert.equal(r.anulado, true); assert.equal(r.anulado_por, DUENO); assert.equal(r.motivo_anulacion, "Capturado con error");
  // Anulado libera la vigencia: se puede capturar de nuevo el mismo día.
  await registrar(EMP1, 265, "diario", "2026-06-01", "Corrección");
});
console.log("OK anular: con motivo, una vez, libera la vigencia");

// 7. Bitácora: guarda los movimientos, y solo dueño/admin la leen.
const bit = await db.query("select count(*)::int n from public.bitacora where tabla = 'empleado_salarios'");
assert.ok(bit.rows[0].n >= 4);
// El supervisor no la lee: sin filas o sin permiso sobre la tabla, cualquiera de las dos es correcta.
const bitSup = await como(SUP, async () => {
  try { return (await db.query("select count(*)::int n from public.bitacora where tabla = 'empleado_salarios'")).rows[0].n; }
  catch (e) { assert.match(e.message, /permission denied/i); return 0; }
});
assert.equal(bitSup, 0);
console.log("OK bitácora: registra y el supervisor no la ve");

// 8. La respaldo por archivo no incluye salarios (solo el respaldo completo del NAS).
const hay = await db.query("select 1 from information_schema.routines where routine_name = 'importar_respaldo'");
assert.equal(hay.rows.length, 1);
await como(DUENO, () => falla(() => db.query("select public.importar_respaldo($1, 'empleado_salarios', '[]'::jsonb)", [E]), /Tabla no permitida/));
console.log("OK respaldo por archivo: salarios fuera del archivo descargable");

console.log("\nTodo bien.");
await db.close();
