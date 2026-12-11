// Prueba de public.importar_respaldo() contra un PostgreSQL real (PGlite, sin instalar nada).
// Requiere:  npm install @electric-sql/pglite   (en esta carpeta)
// Ejecutar:  node prueba.mjs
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
const AJENO = "00000000-0000-0000-0000-0000000000a2";
const FANTASMA = "00000000-0000-0000-0000-0000000000f9"; // usuario que ya no existe
const S1 = "00000000-0000-0000-0000-0000000000b1";
const H1 = "00000000-0000-0000-0000-0000000000c1";
const EMP1 = "00000000-0000-0000-0000-0000000000d1";
const EMP2 = "00000000-0000-0000-0000-0000000000d2";
const R1 = "00000000-0000-0000-0000-000000000011";
const R2 = "00000000-0000-0000-0000-000000000012";
const R3 = "00000000-0000-0000-0000-000000000013";

await db.exec(`
insert into auth.users (id, aud, role, email) values
  ('${DUENO}', 'authenticated', 'authenticated', 'dueno@prueba.local'),
  ('${AJENO}', 'authenticated', 'authenticated', 'ajeno@prueba.local');
insert into public.empresas (id, nombre) values ('${E}', 'Empresa uno'), ('${E2}', 'Empresa dos');
insert into public.miembros (empresa_id, user_id, rol) values ('${E}', '${DUENO}', 'dueno'), ('${E2}', '${AJENO}', 'dueno');
insert into public.sedes (id, empresa_id, nombre) values ('${S1}', '${E}', 'Centro');
insert into public.geocercas (empresa_id, sede_id, lat, lng, radio_m) values ('${E}', '${S1}', 20.6, -103.4, 100);
insert into public.horarios (id, empresa_id, nombre) values ('${H1}', '${E}', 'Oficina');
insert into public.horario_dias (horario_id, dia_semana, hora_entrada, hora_salida) values ('${H1}', 1, '09:00', '18:00'), ('${H1}', 2, '22:00', '06:00');
insert into public.dias_festivos (empresa_id, fecha, nombre) values ('${E}', '2026-12-25', 'Navidad');
insert into public.empleados (id, empresa_id, sede_id, nombre, telefono, estado) values
  ('${EMP1}', '${E}', '${S1}', 'Ana', '+523312345678', 'activo'), ('${EMP2}', '${E}', '${S1}', 'Luis', '+523312345679', 'activo');
insert into public.empleado_horarios (empresa_id, empleado_id, horario_id) values ('${E}', '${EMP1}', '${H1}');
insert into public.consentimientos (empresa_id, empleado_id, tipo, version) values ('${E}', '${EMP1}', 'aviso_privacidad', 'v1');
insert into public.registros (id, empresa_id, empleado_id, sede_id, tipo, canal, lat, lng, dentro_geocerca) values
  ('${R1}', '${E}', '${EMP1}', '${S1}', 'entrada', 'whatsapp', 20.6, -103.4, true),
  ('${R2}', '${E}', '${EMP1}', '${S1}', 'salida',  'whatsapp', 20.6, -103.4, true);
insert into public.registros (id, empresa_id, empleado_id, sede_id, tipo, canal, creado_por, motivo) values
  ('${R3}', '${E}', '${EMP2}', '${S1}', 'entrada', 'manual', '${DUENO}', 'Olvidó checar');
insert into public.correcciones (empresa_id, empleado_id, registro_id, tipo, nueva_hora, motivo, origen, estado, resuelto_at, resuelto_por)
  values ('${E}', '${EMP1}', '${R1}', 'modificar_hora', now(), 'Hora mal', 'admin', 'aprobada', now(), '${DUENO}');
insert into public.kardex_eventos (empresa_id, empleado_id, categoria, tipo, fecha_inicio, titulo, creado_por)
  values ('${E}', '${EMP1}', 'nota', 'nota', '2026-12-01', 'Nota de prueba', '${DUENO}');
`);

const TABLAS = ["sedes", "geocercas", "horarios", "horario_dias", "dias_festivos", "empleados", "empleado_horarios", "consentimientos", "registros", "correcciones", "kardex_eventos"];
const consultas = {
  horario_dias: `select to_jsonb(t) j from public.horario_dias t where horario_id in (select id from public.horarios where empresa_id = '${E}')`,
};
async function exportar() {
  const archivo = {};
  for (const t of TABLAS) {
    const r = await db.query(consultas[t] ?? `select to_jsonb(t) j from public.${t} t where empresa_id = '${E}'`);
    archivo[t] = r.rows.map((x) => x.j);
  }
  return JSON.parse(JSON.stringify(archivo)); // como si hubiera pasado por un archivo
}
const cuenta = async (t) => Number((await db.query(`select count(*)::int n from public.${t} ${t === "horario_dias" ? "" : `where empresa_id = '${E}'`}`)).rows[0].n);
async function como(uid) { await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false)`); }
async function importar(archivo, empresa = E, tablas = TABLAS) {
  const res = {};
  for (const t of tablas) res[t] = (await db.query("select public.importar_respaldo($1, $2, $3::jsonb) r", [empresa, t, JSON.stringify(archivo[t] ?? [])])).rows[0].r;
  return res;
}

const antes = {};
for (const t of TABLAS) antes[t] = await cuenta(t);
const archivo = await exportar();
assert.equal(archivo.registros.length, 3);

// 1. Importar encima de lo que ya existe no cambia nada.
await como(DUENO);
let r = await importar(archivo);
for (const t of TABLAS) { assert.equal(r[t].agregadas, 0, `${t}: no debe agregar nada si ya existe`); assert.equal(await cuenta(t), antes[t]); }
console.log("OK importar sobre datos existentes no agrega ni duplica nada");
assert.equal(Number((await db.query(`select count(*)::int n from public.bitacora where tabla = 'empleados' and accion = 'INSERT'`)).rows[0].n), 2, "la bitácora no se duplicó");

// 2. Desastre: se pierde todo menos la empresa y su dueño; se restaura desde el archivo.
await db.exec(`
set reloj.permitir_purga = 'on';
delete from public.correcciones where empresa_id = '${E}';
delete from public.registros where empresa_id = '${E}';
alter table public.kardex_eventos disable trigger kardex_no_editar;
delete from public.kardex_eventos where empresa_id = '${E}';
alter table public.kardex_eventos enable trigger kardex_no_editar;
delete from public.empleados where empresa_id = '${E}';
delete from public.sedes where empresa_id = '${E}';
delete from public.horarios where empresa_id = '${E}';
delete from public.dias_festivos where empresa_id = '${E}';
reset reloj.permitir_purga;
`);
for (const t of TABLAS) assert.equal(await cuenta(t), 0, `${t} quedó vacía`);
r = await importar(archivo);
for (const t of TABLAS) assert.equal(await cuenta(t), antes[t], `${t} restaurada completa (${antes[t]})`);
console.log("OK restaurar en una empresa vacía devuelve todas las tablas:", Object.entries(antes).map(([k, v]) => `${k}=${v}`).join(" "));
assert.equal((await db.query(`select cruza_medianoche from public.horario_dias where dia_semana = 2`)).rows[0].cruza_medianoche, true, "la columna calculada se recalculó");

// 3. Repetir la restauración es inofensivo.
r = await importar(archivo);
for (const t of TABLAS) assert.equal(r[t].agregadas, 0);
console.log("OK repetir la restauración no agrega nada");

// 4. Usuarios que ya no existen.
const raro = structuredClone(archivo);
const idRaro = "00000000-0000-0000-0000-0000000000aa";
raro.registros = [{ ...archivo.registros[2], id: idRaro, creado_por: FANTASMA, motivo: "Original" }];
r = await importar(raro, E, ["registros"]);
assert.equal(r.registros.agregadas, 1);
const fila = (await db.query(`select creado_por, motivo from public.registros where id = '${idRaro}'`)).rows[0];
assert.equal(fila.creado_por, DUENO, "queda quien restaura");
assert.match(fila.motivo, /Original.*ya no existe.*00000000-0000-0000-0000-0000000000f9/);
console.log("OK un registro manual de un usuario inexistente se restaura anotando el original");

// 5. Una fila de otra empresa se fuerza a la empresa indicada, y nunca toca a la otra.
const ajena = structuredClone(archivo);
ajena.sedes = [{ ...archivo.sedes[0], id: "00000000-0000-0000-0000-0000000000b9", nombre: "Otra sede", empresa_id: E2 }];
r = await importar(ajena, E, ["sedes"]);
assert.equal((await db.query(`select empresa_id from public.sedes where id = '00000000-0000-0000-0000-0000000000b9'`)).rows[0].empresa_id, E);
assert.equal(await cuenta("sedes") , antes.sedes + 1);
console.log("OK una fila marcada de otra empresa se guarda en la empresa indicada");

// 6. Permisos.
await como(AJENO);
await assert.rejects(importar(archivo, E, ["sedes"]), /Solo el dueño o un administrador/);
await como("00000000-0000-0000-0000-00000000dead");
await assert.rejects(importar(archivo, E, ["sedes"]), /Solo el dueño o un administrador/);
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
await assert.rejects(importar(archivo, E, ["sedes"]), /Solo el dueño o un administrador/);
await como(DUENO);
await assert.rejects(importar(archivo, E2, ["sedes"]), /Solo el dueño o un administrador/);
console.log("OK solo dueño o administrador de esa empresa puede restaurar");

// 7. Entradas inválidas.
await assert.rejects(db.query("select public.importar_respaldo($1, 'miembros', '[]'::jsonb)", [E]), /Tabla no permitida/);
await assert.rejects(db.query("select public.importar_respaldo($1, 'bitacora', '[]'::jsonb)", [E]), /Tabla no permitida/);
await assert.rejects(db.query(`select public.importar_respaldo($1, 'sedes', '{"a":1}'::jsonb)`, [E]), /lista de filas/);
await assert.rejects(db.query(`select public.importar_respaldo($1, 'sedes', (select jsonb_agg('{}'::jsonb) from generate_series(1, 1001)))`, [E]), /máximo es 1000/);
console.log("OK tablas no permitidas, forma y tamaño del lote");

// 8. Un lote con una fila mala no aplica nada.
const malo = [{ ...archivo.registros[0], id: "00000000-0000-0000-0000-0000000000bb" }, { ...archivo.registros[0], id: "00000000-0000-0000-0000-0000000000bc", empleado_id: "00000000-0000-0000-0000-0000000000ff" }];
const total = await cuenta("registros");
await assert.rejects(db.query("select public.importar_respaldo($1, 'registros', $2::jsonb)", [E, JSON.stringify(malo)]), /foreign key|violates/i);
assert.equal(await cuenta("registros"), total, "el lote completo se revirtió");
console.log("OK un lote con una fila inválida no se aplica a medias");

// 9. Respaldo de usuarios para el NAS: solo lo ejecuta el rol «respaldo» y trae a todos.
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
await db.exec("set role respaldo");
const au = (await db.query("select private.respaldo_auth() r")).rows[0].r;
assert.equal(au.users.length, 2, "trae a todos los usuarios");
assert.equal(au.identities.length, 0);
assert.ok(au.users.every((u) => "encrypted_password" in u || "email" in u), "trae sus datos");
console.log("OK el rol respaldo obtiene todos los usuarios en JSON");
await db.exec("reset role; set role authenticated");
await assert.rejects(db.query("select private.respaldo_auth()"), /permission denied/);
await db.exec("reset role; set role anon");
await assert.rejects(db.query("select private.respaldo_auth()"), /permission denied/);
await db.exec("reset role");
console.log("OK ningún otro rol puede pedir los usuarios");

console.log("\nTodo bien");
