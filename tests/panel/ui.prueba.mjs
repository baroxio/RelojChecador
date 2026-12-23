// Prueba de humo de la interfaz con una base de datos simulada. Requiere jsdom (npm install jsdom@24).
// Ejecutar desde esta carpeta: node ui.prueba.mjs
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";

const dom = new JSDOM(`<!doctype html><html><body><div id="app"></div><div id="avisos"></div></body></html>`, { url: "https://ejemplo.test/panel/", pretendToBeVisual: true });
for (const k of ["window", "document", "location", "navigator", "HTMLElement", "URLSearchParams"]) {
  try { globalThis[k] = dom.window[k]; } catch { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true }); }
}
dom.window.scrollTo = () => {};
Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => {} }, onLine: true }, configurable: true });
globalThis.localStorage = dom.window.localStorage;

import { createRequire } from "node:module";
globalThis.qrcode = createRequire(import.meta.url)("../../docs/panel/vendor/qrcode.js");
const { iniciarApp } = await import("../../docs/panel/ui.js");

const ahora = Date.now();
const hace = (min) => new Date(ahora - min * 60000).toISOString();
const datos = {
  miembros: [{ id: "m1", empresa_id: "emp", rol: "dueno", user_id: "u1", activo: true }],
  empresas: [{ id: "emp", nombre: "Empresa de prueba" }],
  sedes: [{ id: "s1", empresa_id: "emp", nombre: "Sede Centro", zona_horaria: "America/Mexico_City", activa: true }],
  empleados: [
    { empresa_id: "emp", id: "e1", nombre: "Ana López", telefono: "+523312840590", estado: "activo", sede_id: "s1" },
    { empresa_id: "emp", id: "e2", nombre: "Luis Martínez", telefono: "+528120407645", estado: "activo", sede_id: "s1" },
    { empresa_id: "emp", id: "e3", nombre: "Rosa Pérez", telefono: "+523399990000", estado: "invitado", sede_id: "s1" },
  ],
  registros_efectivos: [
    { empresa_id: "emp", origen: "registro", fuente_id: "r1", empleado_id: "e2", sede_id: "s1", tipo: "entrada", hora_efectiva: hace(30), hora_original: hace(30), canal: "whatsapp", senales: ["ubicacion_elegida", "foto_repetida"], medio_id: "med1", corregido: false },
  ],
  registros: [{ id: "r1", empresa_id: "emp", lat: 20.6, lng: -103.4, distancia_m: 42, dentro_geocerca: true, medio_id: "med1", tipo: "entrada", ocurrido_at: hace(30), empleado_id: "e2" }],
  medios: [{ id: "med1", ruta_storage: "emp/e2/med1.jpg" }],
  horarios: [], horario_dias: [], empleado_horarios: [],
  plataforma_admins: [{ user_id: "u1" }],
  usuarios: [
    { miembro_id: "m1", user_id: "u1", correo: "dueno@prueba.mx", nombre: "Dueño Prueba", rol: "dueno", activo: true, sedes: [] },
    { miembro_id: "m2", user_id: "u2", correo: "sup@prueba.mx", nombre: "Sara Supervisora", rol: "supervisor", activo: true, sedes: ["s1"] },
    { miembro_id: "m3", user_id: "u3", correo: "baja@prueba.mx", nombre: null, rol: "consulta", activo: false, sedes: [] },
  ],
  correcciones: [{ id: "c1", empresa_id: "emp", empleado_id: "e2", registro_id: "r1", tipo: "modificar_hora", nuevo_tipo: null, nueva_hora: hace(10), motivo: "Se equivocó de hora", origen: "supervisor", estado: "pendiente", creada_at: hace(5), resuelto_at: null, comentario_resolucion: null }],
};
const llamadas = [];

function crearSb(sesion) {
  function tabla(nombre) {
    const filtros = []; let modo = "select"; let carga = null; let cabeza = false; let unico = false; let rango = null;
    const b = {
      select(_c, o) { if (o?.head) cabeza = true; return b; },
      eq(c, v) { filtros.push((r) => r[c] === v); return b; },
      neq(c, v) { filtros.push((r) => r[c] !== v); return b; },
      gte(c, v) { filtros.push((r) => String(r[c]) >= String(v)); return b; },
      lt(c, v) { filtros.push((r) => String(r[c]) < String(v)); return b; },
      range(a, z) { rango = [a, z]; return b; },
      in(c, vs) { filtros.push((r) => vs.includes(r[c])); return b; },
      order() { return b; }, limit() { return b; },
      insert(v) { modo = "insert"; carga = v; return b; },
      update(v) { modo = "update"; carga = v; return b; },
      delete() { modo = "delete"; return b; },
      single() { unico = true; return b; },
      then(ok, mal) { return ejecutar().then(ok, mal); },
    };
    async function ejecutar() {
      if (globalThis.__sinRed) return { data: null, error: { message: "TypeError: Failed to fetch" } };
      const filas = (datos[nombre] ?? []).filter((r) => filtros.every((f) => f(r)));
      if (modo === "insert") {
        llamadas.push(["insert", nombre, carga]);
        const nuevas = [].concat(carga).map((c, i) => ({ id: `nuevo-${nombre}-${(datos[nombre] ?? []).length + i}`, ...c }));
        (datos[nombre] ??= []).push(...nuevas);
        return { data: unico ? nuevas[0] : null, error: null };
      }
      if (modo === "delete") { llamadas.push(["delete", nombre, filas.map((r) => r.id)]); datos[nombre] = (datos[nombre] ?? []).filter((r) => !filas.includes(r)); return { data: null, error: null }; }
      if (modo === "update") { llamadas.push(["update", nombre, carga]); filas.forEach((r) => Object.assign(r, carga)); return { data: null, error: null }; }
      if (rango) return { data: filas.slice(rango[0], rango[1] + 1), error: null };
      if (unico && nombre === "empresas") return { data: filas[0] ?? null, error: null };
      return cabeza ? { data: null, count: filas.length, error: null } : { data: filas, error: null };
    }
    return b;
  }
  return {
    from: tabla,
    rpc: async (n, a) => { llamadas.push(["rpc", n, a]); if (n === "miembros_de_empresa") return { data: datos.usuarios, error: null };
      if (n === "importar_respaldo") return { data: { tabla: a.p_tabla, recibidas: a.p_filas.length, agregadas: a.p_tabla === "sedes" ? 0 : a.p_filas.length, ya_existian: a.p_tabla === "sedes" ? a.p_filas.length : 0 }, error: null }; datos.correcciones.forEach((c) => { if (c.id === a.p_id) c.estado = a.p_aprobar ? "aprobada" : "rechazada"; }); return { data: null, error: null }; },
    auth: {
      getSession: async () => ({ data: { session: sesion } }),
      onAuthStateChange() {},
      signInWithPassword: async ({ password }) => (password === "bien" ? { error: null } : { error: { message: "x" } }),
      signOut: async () => {},
      updateUser: async (v) => { llamadas.push(["updateUser", v]); return { error: null }; },
      refreshSession: async () => ({}),
    },
    storage: { from: (b) => ({ upload: async (ruta, f, o) => { llamadas.push(["upload", b, ruta, o]); return { data: {}, error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: "https://ejemplo.test/selfie.jpg" }, error: null }) }) },
  };
}

globalThis.fetch = async (u, o) => {
  const cuerpo = JSON.parse(o.body);
  llamadas.push(["fetch", String(u), cuerpo]);
  const resp = (c, estado = 200) => ({ ok: estado < 400, status: estado, json: async () => c });
  switch (cuerpo.accion) {
    case undefined: if (String(u).includes("crear-invitacion")) return resp({ codigo: "K7M2Q9XA", enlace: "https://wa.me/15556428542?text=ALTA%20K7M2Q9XA", expira_at: new Date(Date.now() + 72 * 3600_000).toISOString(), aviso: "no_configurado" }); return resp({ ok: true });
    case "crear_usuario": return resp({ miembro_id: "m9", correo: cuerpo.correo.toLowerCase(), clave_temporal: "Tmp9Abc2Def3Gh", ya_existia: false });
    case "listar_empresas": return resp({ empresas: [{ id: "emp", nombre: "Empresa de prueba", usuarios: 3, empleados: 2 }, { id: "otra", nombre: "Otra Empresa", usuarios: 1, empleados: 0 }] });
    case "crear_empresa": return resp({ empresa_id: "nueva", correo: cuerpo.correo_dueno, clave_temporal: "Emp5Xyz7Wvu4Ts", ya_existia: false });
    default: return resp({ ok: true });
  }
};
const esperar = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const texto = () => document.getElementById("app").textContent.replace(/\s+/g, " ");

// 1. Sin sesión: pantalla de acceso
let raiz = document.getElementById("app");
await iniciarApp({ sb: crearSb(null), url: "https://x.supabase.co", key: "k", raiz, avisos: document.getElementById("avisos") });
assert.match(texto(), /Entrar al panel/);
const form = raiz.querySelector("form");
raiz.querySelector("#correo").value = "a@b.c"; raiz.querySelector("#clave").value = "mal";
form.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar();
assert.match(texto(), /Correo o contraseña incorrectos/);
console.log("OK acceso: pantalla y error de credenciales");

// 2. Con sesión: Hoy
document.getElementById("app").replaceChildren();
location.hash = "";
await iniciarApp({ sb: crearSb({ user: { id: "u1", email: "dueno@prueba.mx" } }), url: "https://x.supabase.co", key: "k", raiz: document.getElementById("app"), avisos: document.getElementById("avisos") });
await esperar(80);
let t = texto();
assert.match(t, /Empresa de prueba · Dueño/, "la barra muestra empresa y rol");
assert.match(t, /Dueno/, "la barra muestra el usuario (sacado del correo)");
assert.ok(document.querySelector(".barra__nombre"), "hay nombre grande de usuario");
assert.ok([...document.querySelectorAll(".nav a")].some((a) => a.textContent.includes("Cuenta")), "el menú dice Cuenta");
assert.ok(![...document.querySelectorAll(".nav a")].some((a) => a.textContent.trim() === "Más"), "ya no hay un menú Más");
assert.match(t, /Hoy/);
assert.ok(!/\bnull\b|undefined/.test(t), "no se cuela ningún null ni undefined en pantalla");
assert.match(t, /Faltan/);
assert.match(t, /Ana López/);
assert.match(t, /En turno/);
assert.match(t, /Luis Martínez/);
assert.match(t, /2 señales/);
assert.ok(!/Rosa Pérez/.test(t), "los invitados no salen en Hoy");
assert.equal(document.querySelectorAll(".sello").length >= 1, true);
console.log("OK Hoy: grupos Faltan y En turno, sello, señales");

// 3. Detalle de Luis
const botonLuis = [...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Luis"));
botonLuis.click();
await esperar(80);
t = texto();
assert.match(t, /Señales para revisar/);
assert.match(t, /La ubicación se eligió en el mapa/);
assert.match(t, /a 42 m de la sede/);
const botonSelfie = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Ver selfie"));
assert.ok(botonSelfie, "hay botón de selfie");
botonSelfie.click();
await esperar(50);
const img = document.querySelector("img.selfie");
assert.ok(img && img.src.startsWith("https://ejemplo.test/selfie.jpg"));
assert.match(img.alt, /Selfie de Luis Martínez/);
console.log("OK detalle: cronología, señales con texto, selfie con URL firmada");

// 4. Equipo
location.hash = "#/equipo";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(80);
t = texto();
assert.match(t, /Rosa Pérez/);
assert.match(t, /Invitado/);
assert.match(t, /\+52 33 9999 0000/);
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Agregar")).click();
await esperar();
const f2 = document.querySelector("form.formulario");
f2.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar();
assert.match(texto(), /Escribe el nombre del empleado/);
assert.match(texto(), /celular de 10 dígitos/);
document.getElementById("n-nombre").value = "Pedro Ruiz"; document.getElementById("n-tel").value = "81 1234 5678";
f2.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(80);
const ins = llamadas.find((c) => c[0] === "insert" && c[1] === "empleados");
assert.ok(ins, "se insertó el empleado");
assert.equal(ins[2].telefono, "+528112345678");
assert.equal(ins[2].empresa_id, "emp");
console.log("OK Equipo: lista, validación en español, alta con teléfono normalizado");

// 4b. Equipo: editar los datos de un empleado
const nombreOriginal = datos.empleados.find((e) => e.id === "e2").nombre;
document.querySelector('button[aria-controls="eq-e2"]').click();
await esperar(80);
[...document.querySelectorAll("button")].find((b) => b.textContent === "Editar datos").click();
await esperar();
const fEd = document.querySelector("#eq-e2 form");
assert.ok(fEd, "aparece el formulario de edición");
assert.equal(document.getElementById("ed-e2-nombre").value, "Luis Martínez");
assert.equal(document.getElementById("ed-e2-tel").value, "81 2040 7645");
assert.match(fEd.textContent, /deja de servir al instante/); // aviso del cambio de teléfono (empleado activo)
// sin cambios: no escribe
const antes = llamadas.filter((c) => c[0] === "update" && c[1] === "empleados").length;
fEd.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar();
assert.match(document.getElementById("avisos").textContent, /No hay cambios/);
assert.equal(llamadas.filter((c) => c[0] === "update" && c[1] === "empleados").length, antes);
// validación
document.getElementById("ed-e2-nombre").value = "";
document.getElementById("ed-e2-tel").value = "123";
fEd.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar();
assert.match(fEd.textContent, /Escribe el nombre del empleado/);
assert.match(fEd.textContent, /celular de 10 dígitos/);
assert.equal(document.getElementById("ed-e2-nombre").getAttribute("aria-invalid"), "true");
// cambios válidos: solo se mandan los campos que cambiaron
document.getElementById("ed-e2-nombre").value = "Luis A. Martínez";
document.getElementById("ed-e2-tel").value = "33 9876 5432";
const opNorte = document.createElement("option"); opNorte.value = "s2"; opNorte.textContent = "Sede Norte";
document.getElementById("ed-e2-sede").append(opNorte); document.getElementById("ed-e2-sede").value = "s2";
document.getElementById("ed-e2-num").value = "77";
document.getElementById("ed-e2-ing").value = "2026-02-10";
fEd.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(100);
const upd = llamadas.filter((c) => c[0] === "update" && c[1] === "empleados").at(-1);
assert.deepEqual(upd[2], { nombre: "Luis A. Martínez", telefono: "+523398765432", sede_id: "s2", num_empleado: "77", fecha_ingreso: "2026-02-10" });
assert.match(document.getElementById("avisos").textContent, /ya no sirve: invítalo de nuevo/);
assert.match(texto(), /Luis A\. Martínez/);
// restaurar los datos para las pruebas siguientes
Object.assign(datos.empleados.find((e) => e.id === "e2"), { nombre: nombreOriginal, telefono: "+528120407645", sede_id: "s1", num_empleado: undefined, fecha_ingreso: undefined });
console.log("OK Equipo: editar datos del empleado (validación, solo lo que cambió, aviso de teléfono)");

// 5. Correcciones
location.hash = "#/correcciones";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(100);
t = texto();
assert.match(t, /Luis Martínez/);
assert.match(t, /Cambiar entrada/);
assert.match(t, /Motivo: Se equivocó de hora/);
[...document.querySelectorAll("button")].find((b) => b.textContent === "Aprobar").click();
await esperar(100);
const rpc = llamadas.find((c) => c[0] === "rpc");
assert.ok(rpc && rpc[1] === "resolver_correccion" && rpc[2].p_aprobar === true && rpc[2].p_id === "c1");
console.log("OK Correcciones: pendiente visible y aprobación por la función del servidor");

// 5-bis. Historial de un trabajador: ver, corregir, anular y agregar
location.hash = "#/historial?empleado=e2";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Historial/);
assert.match(t, /Luis Martínez · 1 registro/);
assert.ok(!/object HTML|undefined/.test(t), "sin valores sueltos en pantalla");
assert.match(t, /Luis Martínez/);
const corregirBtn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Corregir"));
assert.ok(corregirBtn, "el dueño ve el botón Corregir");
corregirBtn.click();
await esperar(30);
const fHist = document.querySelector("form.formulario h3")?.closest("form");
assert.ok(fHist);
const antesHist = llamadas.length;
fHist.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(30);
assert.match(texto(), /No cambiaste ni la hora ni el tipo/);
fHist.querySelector("select").value = "pausa_fin";
fHist.querySelector("textarea").value = "x";
fHist.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(30);
assert.match(texto(), /Escribe el motivo/);
assert.equal(llamadas.length, antesHist, "con errores no se llama a la base");
fHist.querySelector("textarea").value = "Fue el regreso de la pausa, no una entrada";
fHist.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(120);
const insH = llamadas.filter((c) => c[0] === "insert" && c[1] === "correcciones").at(-1);
assert.equal(insH[2].tipo, "modificar_hora");
assert.equal(insH[2].registro_id, "r1");
assert.equal(insH[2].nuevo_tipo, "pausa_fin");
assert.equal(insH[2].estado, "pendiente");
assert.equal(insH[2].empleado_id, "e2");
const rpcAprobar = llamadas.filter((c) => c[0] === "rpc" && c[1] === "resolver_correccion").at(-1);
assert.equal(rpcAprobar[2].p_aprobar, true);
assert.equal(rpcAprobar[2].p_id, datos.correcciones.at(-1).id, "se aprueba la corrección recién creada");
assert.match(document.getElementById("avisos").textContent, /Registro corregido/);
// agregar un registro olvidado
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Agregar registro")).click();
await esperar(30);
const fAgr = document.getElementById("ha-tipo").closest("form");
document.getElementById("ha-tipo").value = "salida";
document.getElementById("ha-hora").value = "00:00"; // siempre en el pasado: la prueba no depende de la hora del día
document.getElementById("ha-motivo").value = "Olvidó checar la salida";
fAgr.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(120);
const insHA = llamadas.filter((c) => c[0] === "insert" && c[1] === "correcciones").at(-1);
assert.equal(insHA[2].tipo, "agregar");
assert.equal(insHA[2].registro_id, null);
assert.equal(insHA[2].nuevo_tipo, "salida");
assert.match(document.getElementById("avisos").textContent, /Registro agregado/);
console.log("OK Historial: ver, corregir (hora y tipo con motivo), aprobar al momento y agregar");

// 5a. Reportes
datos.horarios = [{ id: "h1", empresa_id: "emp", tolerancia_retardo_min: 10 }];
datos.horario_dias = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ horario_id: "h1", dia_semana: d, hora_entrada: "00:00:00" }));
datos.empleado_horarios = [{ empresa_id: "emp", empleado_id: "e1", horario_id: "h1", vigencia: "[2020-01-01,)" }];
datos.empleados.find((e) => e.id === "e1").fecha_ingreso = "2020-01-01";
location.hash = "#/reportes";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Reportes/);
assert.ok(!/\bfalse\b|\bnull\b|undefined/.test(t), "no debe haber valores sueltos en pantalla");
assert.match(t, /Esta semana/);
assert.match(t, /Ana López/);       // activa, sin registros: aparece
assert.match(t, /Luis Martínez/);   // con una entrada reciente
assert.ok(!/Rosa Pérez/.test(t), "un empleado invitado sin registros no entra al reporte");
const botonResumen = [...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Descargar resumen"));
assert.ok(botonResumen);
let blobs = [];
dom.window.URL.createObjectURL = (b) => { blobs.push(b); return "blob:x"; };
dom.window.URL.revokeObjectURL = () => {};
globalThis.URL = dom.window.URL; globalThis.Blob = dom.window.Blob;
dom.window.HTMLAnchorElement.prototype.click = function () { blobs.at(-1).descarga = this.download; };
botonResumen.click();
await esperar();
assert.match(blobs[0].descarga, /^asistencia_empresa_de_prueba_\d{4}-\d{2}-\d{2}_a_\d{4}-\d{2}-\d{2}\.csv$/);
assert.ok(blobs[0].size > 50);
// Excel y PDF salen de las mismas filas que el CSV
[...document.querySelectorAll("button")].find((b) => b.textContent === "Descargar Excel").click();
await esperar();
assert.match(blobs.at(-1).descarga, /^asistencia_empresa_de_prueba_\d{4}-\d{2}-\d{2}_a_\d{4}-\d{2}-\d{2}\.xlsx$/);
assert.ok(blobs.at(-1).size > 500, "el libro de Excel no está vacío");
dom.window.print = () => { llamadas.push(["print", document.getElementById("impresion")?.textContent ?? ""]); };
[...document.querySelectorAll("button")].find((b) => b.textContent === "Guardar PDF").click();
const imp = llamadas.find((c) => c[0] === "print");
assert.ok(imp && /Reporte de asistencia/.test(imp[1]) && /Ana López/.test(imp[1]) && /Detalle por día/.test(imp[1]), "la hoja de impresión lleva resumen y detalle");
// detalle de un empleado
document.querySelector('button[aria-controls="rep-e2"]').click();
await esperar();
assert.match(document.getElementById("rep-e2").textContent, /Entrada/);
// periodo personalizado inválido
const selPeriodo = document.getElementById("rep-periodo");
selPeriodo.value = "personalizado"; selPeriodo.dispatchEvent(new dom.window.Event("change"));
await esperar(60);
document.getElementById("rep-desde").value = "2026-11-05"; document.getElementById("rep-hasta").value = "2026-11-01";
document.getElementById("rep-hasta").dispatchEvent(new dom.window.Event("change"));
await esperar(60);
assert.match(texto(), /no puede ser anterior/);
console.log("OK Reportes: periodo, empleados, detalle, exportación y validación de fechas");
datos.horarios = []; datos.horario_dias = []; datos.empleado_horarios = [];

// 5b. Cuenta y ayuda
for (const ruta of ["#/cuenta", "#/mas"]) {
  location.hash = ruta;
  window.dispatchEvent(new dom.window.Event("hashchange"));
  await esperar(60);
  t = texto();
  assert.match(t, /Ayuda y aplicación/);
  assert.match(t, /Versión de la aplicación/);
  assert.match(t, /Jose Rigoberto Barocio Sida/);
  assert.match(t, /Cómo se usa/);
  assert.ok(!/\bnull\b|undefined|\[object/.test(t), "Cuenta no debe mostrar valores sueltos");
  assert.match(t, /Cómo corregir o agregar una checada/);
  assert.equal(document.querySelectorAll("details.tutorial img").length, 3);
  assert.match(t, /Cerrar sesión/);
}
console.log("OK Cuenta: usuario, ayuda, actualización y datos del desarrollador (también por #/mas)");

// 5c. Sin internet: Hoy muestra lo último que cargó
location.hash = "#/hoy";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(100); // carga con red y guarda la copia
globalThis.__sinRed = true;
Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
window.dispatchEvent(new dom.window.Event("offline"));
location.hash = "#/equipo"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(40);
location.hash = "#/hoy"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(100);
t = texto();
assert.match(t, /Sin conexión\. Esto es lo último que cargaste/);
assert.match(t, /Luis Martínez/);
assert.ok(!document.getElementById("franja").hidden, "la franja de sin conexión está visible");
globalThis.__sinRed = false;
Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
window.dispatchEvent(new dom.window.Event("online"));
console.log("OK sin internet: se muestra la última copia y el aviso");

// 5d. Administrar: usuarios
location.hash = "#/administrar";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Usuarios, sedes y horarios de Empresa de prueba/);
assert.match(t, /Sara Supervisora/);
assert.match(t, /baja@prueba\.mx/, "sin nombre se muestra el correo");
assert.ok([...document.querySelectorAll(".nav a")].some((a) => a.textContent.includes("Administrar")), "el menú tiene Administrar");
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Agregar usuario")).click();
await esperar();
const fu = document.querySelector("form.formulario");
fu.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar();
assert.match(texto(), /Escribe el nombre de la persona/);
document.getElementById("u-nombre").value = "Nora Ruiz"; document.getElementById("u-correo").value = "Nora@Prueba.mx";
document.getElementById("u-rol").value = "consulta";
fu.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(100);
const crear = llamadas.find((c) => c[0] === "fetch" && c[2].accion === "crear_usuario");
assert.ok(crear, "se llamó a la función del servidor");
assert.equal(crear[2].empresa_id, "emp"); assert.equal(crear[2].rol, "consulta");
assert.match(crear[1], /\/functions\/v1\/administrar$/);
assert.match(texto(), /Contraseña temporal: Tmp9Abc2Def3Gh/);
assert.match(texto(), /Se muestra una sola vez/);
console.log("OK Administrar: lista de usuarios, alta y clave temporal de un solo uso");

// detalle de un usuario: cambiar rol
const filaSara = [...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Sara"));
filaSara.click(); await esperar(30);
const selRol = document.getElementById("rol-m2");
assert.ok(selRol, "hay selector de rol");
selRol.value = "consulta"; selRol.dispatchEvent(new dom.window.Event("change"));
[...document.querySelectorAll("button")].find((b) => b.textContent === "Guardar cambios").click();
await esperar(80);
const cambio = llamadas.find((c) => c[0] === "fetch" && c[2].accion === "cambiar_rol");
assert.ok(cambio && cambio[2].miembro_id === "m2" && cambio[2].rol === "consulta");
// el dueño no se puede modificar a sí mismo
[...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Dueño Prueba")).click(); await esperar(30);
assert.match(texto(), /Eres tú/);
console.log("OK Administrar: cambio de rol y protección de la propia cuenta");

// 5d-bis. Lugares: sedes y geocercas
[...document.querySelectorAll("button")].find((b) => b.textContent === "Lugares").click();
await esperar(100);
t = texto();
assert.match(t, /Sede Centro/);
assert.match(t, /Falta geocerca/, "una sede sin geocerca se marca");
[...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Sede Centro")).click(); await esperar(30);
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Agregar geocerca")).click(); await esperar();
document.getElementById("gc-nueva").value = "no son coordenadas";
let fg = document.getElementById("gc-nueva").closest("form");
fg.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar();
assert.match(texto(), /Pon la ubicación/);
document.getElementById("gc-nueva").value = "20.6597, -103.3496"; document.getElementById("gr-nueva").value = "9";
fg.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar();
assert.match(texto(), /entre 10 y 5000/);
document.getElementById("gr-nueva").value = "150";
fg.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar(100);
const geo = llamadas.find((c) => c[0] === "insert" && c[1] === "geocercas");
assert.ok(geo && geo[2].sede_id === "s1" && geo[2].empresa_id === "emp" && geo[2].radio_m === 150 && geo[2].lat === 20.6597 && geo[2].lng === -103.3496);
assert.match(texto(), /1 geocerca activa/);
// nueva sede
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Agregar sede")).click(); await esperar();
document.getElementById("ns-nombre").value = "Bodega Norte"; document.getElementById("ns-zona").value = "America/Hermosillo";
document.getElementById("ns-nombre").closest("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar(100);
const sedeNueva = llamadas.find((c) => c[0] === "insert" && c[1] === "sedes");
assert.ok(sedeNueva && sedeNueva[2].nombre === "Bodega Norte" && sedeNueva[2].zona_horaria === "America/Hermosillo");
console.log("OK Lugares: sede nueva y geocerca con validación");

// Selfie: la empresa y cada sede pueden apagarla (solo dueño/administrador llegan aquí)
const selEmpresa = document.getElementById("emp-selfie");
assert.ok(selEmpresa, "se ve la opción de selfie de la empresa");
selEmpresa.value = "no";
[...document.querySelectorAll("button")].find((b) => b.textContent === "Guardar" && b.closest("div.formulario")?.querySelector("#emp-selfie")).click(); await esperar(100);
const updEmp = llamadas.find((c) => c[0] === "update" && c[1] === "empresas" && "selfie_requerida" in c[2]);
assert.ok(updEmp && updEmp[2].selfie_requerida === false, "guarda selfie_requerida=false en la empresa");
console.log("OK Lugares: la empresa puede dejar de pedir selfie");

// 5d-ter. Horarios
[...document.querySelectorAll("button")].find((b) => b.textContent === "Horarios").click();
await esperar(100);
assert.match(texto(), /Aún no hay horarios/);
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Nuevo horario")).click(); await esperar();
document.getElementById("h-nombre").value = "Oficina";
const fh = document.getElementById("h-nombre").closest("form");
fh.dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar(100);
const cab = llamadas.find((c) => c[0] === "insert" && c[1] === "horarios");
assert.ok(cab && cab[2].tolerancia_retardo_min === 10);
const diasIns = llamadas.find((c) => c[0] === "insert" && c[1] === "horario_dias");
assert.equal(diasIns[2].length, 5, "por defecto lunes a viernes");
assert.deepEqual(diasIns[2].map((d) => d.dia_semana), [1, 2, 3, 4, 5]);
assert.ok(diasIns[2].every((d) => d.hora_entrada === "09:00" && d.hora_salida === "18:00"));
assert.match(texto(), /Oficina/);
assert.match(texto(), /Lun–Vie 09:00–18:00/);
console.log("OK Horarios: alta con días y resumen");

// Equipo: asignar el horario a un empleado
location.hash = "#/equipo"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(100);
[...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Ana López")).click(); await esperar(120);
const selH = document.getElementById("eh-e1");
assert.ok(selH, "hay selector de horario");
selH.value = datos.horarios[0].id;
[...document.querySelectorAll("button")].find((b) => b.textContent === "Cambiar horario").click(); await esperar(100);
const asig = llamadas.find((c) => c[0] === "insert" && c[1] === "empleado_horarios");
assert.ok(asig && asig[2].empleado_id === "e1" && asig[2].horario_id === datos.horarios[0].id && /^\[\d{4}-\d{2}-\d{2},\)$/.test(asig[2].vigencia));
console.log("OK Equipo: horario por empleado");
location.hash = "#/administrar"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(100);

// 5e. Respaldo por archivo: descargar y restaurar
{
  let descargado = null;
  const crearOriginal = URL.createObjectURL;
  URL.createObjectURL = (b) => { descargado = b; return crearOriginal.call(URL, b); };
  [...document.querySelectorAll("button")].find((b) => b.textContent === "Respaldo").click(); await esperar(100);
  assert.match(texto(), /Descargar un respaldo/);
  assert.match(texto(), /Restaurar desde un archivo/);
  [...document.querySelectorAll("button")].find((b) => b.textContent === "Descargar respaldo").click(); await esperar(300);
  assert.ok(descargado, "se generó un archivo");
  const contenido = await descargado.text();
  const arch = JSON.parse(contenido);
  assert.equal(arch.formato, "relojchecador-respaldo");
  assert.equal(arch.empresa.id, "emp");
  assert.ok(arch.tablas.empleados.length >= 3 && arch.tablas.registros.length >= 1, "trae empleados y registros");
  assert.ok(!("miembros" in arch.tablas) && !("medios" in arch.tablas), "no incluye usuarios ni selfies");
  assert.match(texto(), /Listo: se descargó respaldo_empresa-de-prueba_\d{4}-\d{2}-\d{2}\.json/);
  URL.createObjectURL = crearOriginal;
  console.log("OK Respaldo: se descarga un archivo con empleados y registros");

  const elegir = async (texto_) => {
    const entrada = document.getElementById("archivo-respaldo");
    Object.defineProperty(entrada, "files", { value: [{ text: async () => texto_ }], configurable: true });
    entrada.dispatchEvent(new dom.window.Event("change", { bubbles: true })); await esperar(100);
  };
  const botonRest = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Restaurar");
  await elegir("esto no es json");
  assert.match(texto(), /No se pudo leer el archivo/); assert.ok(botonRest().disabled);
  await elegir(JSON.stringify({ ...arch, empresa: { id: "otra", nombre: "Otra Empresa" } }));
  assert.match(texto(), /es de otra empresa/); assert.ok(botonRest().disabled);
  await elegir(contenido.replace("Ana López", "Ana Lopez X"));
  assert.match(texto(), /dañado o fue modificado/); assert.ok(botonRest().disabled);
  await elegir(contenido);
  assert.match(texto(), /Archivo correcto/); assert.match(texto(), /Empleados: \d+/);
  assert.ok(!botonRest().disabled);
  const antes = llamadas.length;
  botonRest().click(); await esperar(200);
  const imp = llamadas.slice(antes).filter((c) => c[0] === "rpc" && c[1] === "importar_respaldo");
  assert.ok(imp.length >= 2 && imp.every((c) => c[2].p_empresa === "emp"), "restaura por lotes en la empresa activa");
  const orden = imp.map((c) => c[2].p_tabla);
  assert.ok(orden.indexOf("sedes") < orden.indexOf("empleados") && orden.indexOf("empleados") < orden.indexOf("registros"), "respeta el orden de dependencias");
  assert.match(texto(), /Listo: se agregaron \d+ datos que faltaban/);
  assert.match(texto(), /Sedes: 0 nuevas, \d+ ya estaban/);
  console.log("OK Respaldo: valida el archivo y restaura por lotes en orden");
}

// 5e. Administrar: empresas (administrador de la plataforma)
[...document.querySelectorAll("button")].find((b) => b.textContent === "Empresas").click();
await esperar(100);
t = texto();
assert.match(t, /Otra Empresa/);
assert.match(t, /3 usuarios · 2 empleados/);
assert.match(t, /Activa/);
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Nueva empresa")).click(); await esperar();
document.getElementById("e-nombre").value = "Cafetería Sol"; document.getElementById("e-dueno").value = "Carla Soto"; document.getElementById("e-correo").value = "carla@sol.mx";
document.querySelector("form.formulario").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
await esperar(100);
assert.ok(llamadas.find((c) => c[0] === "fetch" && c[2].accion === "crear_empresa" && c[2].correo_dueno === "carla@sol.mx"));
assert.match(texto(), /Contraseña temporal: Emp5Xyz7Wvu4Ts/);
console.log("OK Administrar: empresas de la plataforma y alta con dueño");

// 5e. Invitación: código QR del enlace
location.hash = "#/equipo"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(100);
[...document.querySelectorAll("button.fila")].find((b) => b.textContent.includes("Rosa Pérez")).click();
await esperar(60);
await esperar(120);
[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Invitar por WhatsApp")).click();
await esperar(100);
assert.match(texto(), /K7M2Q9XA/);
let botonQR = [...document.querySelectorAll("button")].find((b) => b.textContent === "Mostrar QR");
assert.ok(botonQR, "hay botón Mostrar QR");
assert.ok(document.querySelector(".invitacion__qr").hidden, "el QR empieza oculto");
botonQR.click();
assert.ok(!document.querySelector(".invitacion__qr").hidden, "el QR se muestra");
assert.ok(document.querySelector(".invitacion__qr svg rect, .invitacion__qr svg path"), "hay un SVG con el código");
assert.equal(botonQR.textContent, "Ocultar QR");
botonQR.click();
assert.ok(document.querySelector(".invitacion__qr").hidden, "el QR se vuelve a ocultar");
console.log("OK invitación: se puede mostrar el código QR");

// 5-ter. Kárdex del empleado: ver, agregar incidencia, subir documento y anular
datos.kardex_eventos = [
  { id: "k1", empresa_id: "emp", empleado_id: "e1", categoria: "laboral", tipo: "cambio_sueldo", fecha_inicio: "2026-06-01", fecha_fin: null, titulo: "Aumento por desempeño", detalle: null, valor_anterior: "$230", valor_nuevo: "$260", con_goce: null, archivo_ruta: null, creado_at: "2026-06-01T10:00:00Z", anulado: false },
  { id: "k2", empresa_id: "emp", empleado_id: "e1", categoria: "incidencia", tipo: "vacaciones", fecha_inicio: "2026-07-14", fecha_fin: "2026-07-18", titulo: "Vacaciones de verano", detalle: null, valor_anterior: null, valor_nuevo: null, con_goce: true, archivo_ruta: null, creado_at: "2026-07-01T10:00:00Z", anulado: false },
  { id: "k3", empresa_id: "emp", empleado_id: "e2", categoria: "nota", tipo: "nota", fecha_inicio: "2026-05-01", titulo: "Nota de otro empleado", creado_at: "2026-05-01T10:00:00Z", anulado: false },
];
location.hash = "#/kardex?empleado=e1";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Kárdex/);
assert.match(t, /Aumento por desempeño/);
assert.match(t, /\$230 → \$260/);
assert.match(t, /Vacaciones de verano/);
assert.match(t, /5 días/);
assert.ok(!/Nota de otro empleado/.test(t), "solo el kárdex del empleado elegido");
assert.equal(document.querySelector('.nav a[aria-current="page"]')?.dataset.ruta, "historial", "el Kárdex resalta Historial en el menú");

const botonK = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const enviarK = () => document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
botonK("Agregar al kárdex").click();
await esperar();
document.getElementById("ke-cat").value = "incidencia"; document.getElementById("ke-cat").dispatchEvent(new dom.window.Event("change"));
document.getElementById("ke-tipo").value = "permiso";
document.getElementById("ke-titulo").value = "x";
document.getElementById("ke-fecha").value = "2026-11-10";
enviarK(); await esperar();
assert.match(texto(), /título corto/, "valida el título");
document.getElementById("ke-titulo").value = "Cita médica";
document.getElementById("ke-fin").value = "2026-11-11";
document.getElementById("ke-goce").value = "si";
enviarK(); await esperar(120);
let insK = llamadas.filter((c) => c[0] === "insert" && c[1] === "kardex_eventos").at(-1);
assert.ok(insK, "se guardó el evento");
assert.equal(insK[2].empleado_id, "e1"); assert.equal(insK[2].categoria, "incidencia"); assert.equal(insK[2].tipo, "permiso");
assert.equal(insK[2].fecha_fin, "2026-11-11"); assert.equal(insK[2].con_goce, true); assert.equal(insK[2].creado_por, "u1");
assert.match(texto(), /Cita médica/);

// documento con archivo
botonK("Agregar al kárdex").click(); await esperar();
document.getElementById("ke-cat").value = "documento"; document.getElementById("ke-cat").dispatchEvent(new dom.window.Event("change"));
document.getElementById("ke-titulo").value = "Contrato firmado";
enviarK(); await esperar();
assert.match(texto(), /Elige el archivo/);
const pdf = new dom.window.File(["%PDF-1.4"], "contrato.pdf", { type: "application/pdf" });
Object.defineProperty(document.getElementById("ke-archivo"), "files", { value: [pdf], configurable: true });
globalThis.crypto ??= dom.window.crypto;
enviarK(); await esperar(150);
const sube = llamadas.find((c) => c[0] === "upload");
assert.ok(sube && sube[1] === "kardex" && /^emp\/e1\/[0-9a-f-]{36}\.pdf$/.test(sube[2]), "sube al bucket kardex con ruta empresa/empleado/uuid.pdf");
insK = llamadas.filter((c) => c[0] === "insert" && c[1] === "kardex_eventos").at(-1);
assert.equal(insK[2].archivo_ruta, sube[2]); assert.equal(insK[2].archivo_mime, "application/pdf"); assert.equal(insK[2].categoria, "documento");

// documento con foto de la cámara
botonK("Agregar al kárdex").click(); await esperar();
document.getElementById("ke-cat").value = "documento"; document.getElementById("ke-cat").dispatchEvent(new dom.window.Event("change"));
document.getElementById("ke-titulo").value = "INE frente";
assert.equal(document.getElementById("ke-foto").getAttribute("capture"), "environment", "abre la cámara trasera");
assert.match(document.getElementById("ke-foto").accept, /image/);
assert.ok(document.getElementById("ke-camara"), "botón Tomar foto");
const jpg = new dom.window.File([new Uint8Array(2048)], "IMG_001.jpg", { type: "image/jpeg" });
Object.defineProperty(document.getElementById("ke-foto"), "files", { value: [jpg], configurable: true });
document.getElementById("ke-foto").dispatchEvent(new dom.window.Event("change"));
assert.match(document.getElementById("ke-elegido").textContent, /IMG_001\.jpg/);
enviarK(); await esperar(150);
const subeFoto = llamadas.filter((c) => c[0] === "upload").at(-1);
assert.ok(/\.jpg$/.test(subeFoto[2]) && subeFoto[3].contentType === "image/jpeg", "sube la foto como JPEG");
console.log("OK Kárdex: documento con foto de la cámara");

// cámara en vivo: permiso denegado muestra mensaje; con cámara muestra la vista y se detiene
botonK("Agregar al kárdex").click(); await esperar();
document.getElementById("ke-cat").value = "documento"; document.getElementById("ke-cat").dispatchEvent(new dom.window.Event("change"));
let pistasDetenidas = 0;
Object.defineProperty(globalThis.navigator, "mediaDevices", { value: { getUserMedia: async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); } }, configurable: true });
document.getElementById("ke-camara").click(); await esperar();
assert.match(texto(), /no tiene permiso para usar la cámara/);
globalThis.navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop: () => { pistasDetenidas += 1; } }] });
document.getElementById("ke-camara").click(); await esperar();
assert.ok(document.querySelector('video[aria-label="Vista de la cámara"]'), "muestra la vista en vivo");
assert.ok(document.getElementById("ke-capturar"), "botón Capturar");
[...document.querySelectorAll("button")].find((b) => b.textContent === "Cerrar cámara").click();
assert.equal(pistasDetenidas, 1, "al cerrar se apaga la cámara");
assert.equal(document.querySelector("video"), null);
delete globalThis.navigator.mediaDevices;
botonK("Cancelar").click(); await esperar();
console.log("OK Kárdex: cámara en vivo (permiso, vista, capturar y apagado)");

// anular (dos pasos, con motivo)
const anular = [...document.querySelectorAll("button")].find((b) => b.textContent === "Anular");
anular.click(); await esperar();
botonK("Anular evento").click(); await esperar();
assert.match(texto(), /Escribe el motivo/);
document.querySelector('textarea[aria-label="Motivo de la anulación"]').value = "Capturado por error";
botonK("Anular evento").click(); await esperar();
assert.ok(!llamadas.some((c) => c[0] === "update" && c[1] === "kardex_eventos"), "el primer clic solo pide confirmar");
botonK("Confirmar anulación").click(); await esperar(120);
const updK = llamadas.find((c) => c[0] === "update" && c[1] === "kardex_eventos");
assert.ok(updK && updK[2].anulado === true && updK[2].motivo_anulacion === "Capturado por error" && updK[2].anulado_por === "u1");
console.log("OK Kárdex: ver, agregar incidencia, subir documento con ruta segura y anular con motivo");

// Equipo enlaza al kárdex
location.hash = "#/equipo"; window.dispatchEvent(new dom.window.Event("hashchange")); await esperar(100);
document.querySelector("button.fila").click(); await esperar();
assert.ok([...document.querySelectorAll("a")].some((a) => /#\/kardex\?empleado=/.test(a.getAttribute("href") ?? "")), "Equipo enlaza al Kárdex");
console.log("OK Equipo: enlace al Kárdex del empleado");

// 5-quater. Sueldo: historial por empleado (solo dueño/admin), registrar con validación y anular con motivo
datos.empleado_salarios = [
  { id: "s1", empresa_id: "emp", empleado_id: "e1", monto: 230, periodicidad: "diario", vigente_desde: "2026-01-01", motivo: "Ingreso", creado_at: "2026-01-01T10:00:00Z", anulado: false },
  { id: "s2", empresa_id: "emp", empleado_id: "e1", monto: 253, periodicidad: "diario", vigente_desde: "2026-06-01", motivo: "Aumento por desempeño", creado_at: "2026-06-01T10:00:00Z", anulado: false },
  { id: "s3", empresa_id: "emp", empleado_id: "e2", monto: 999, periodicidad: "diario", vigente_desde: "2026-01-01", motivo: null, creado_at: "2026-01-01T10:00:00Z", anulado: false },
];
location.hash = "#/sueldo?empleado=e1";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Historial de salario/);
assert.match(t, /Salario vigente: \$253\.00 diarios/);
assert.match(t, /\$230\.00 diarios/);
assert.match(t, /\+10 %/, "muestra el aumento contra el salario anterior");
assert.ok(!/999/.test(t), "solo el salario del empleado elegido");
assert.equal(document.querySelector('.nav a[aria-current="page"]')?.dataset.ruta, "historial", "Sueldo resalta Historial en el menú");
assert.ok([...document.querySelectorAll("a")].some((a) => a.textContent === "Sueldo"), "las pestañas incluyen Sueldo para el dueño");

const botonS = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const enviarS = () => document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
botonS("Registrar salario").click(); await esperar();
document.getElementById("s-monto").value = "";
enviarS(); await esperar();
assert.match(texto(), /Escribe el monto/, "valida el monto");
assert.ok(!llamadas.some((c) => c[0] === "rpc" && c[1] === "registrar_salario"), "no manda nada si es inválido");
document.getElementById("s-monto").value = "$1,250.50";
document.getElementById("s-per").value = "semanal";
document.getElementById("s-desde").value = "2026-12-01";
document.getElementById("s-motivo").value = "Revisión anual";
enviarS(); await esperar(120);
const rpcSal = llamadas.find((c) => c[0] === "rpc" && c[1] === "registrar_salario");
assert.ok(rpcSal && rpcSal[2].p_empleado === "e1" && rpcSal[2].p_monto === 1250.5 && rpcSal[2].p_periodicidad === "semanal" && rpcSal[2].p_vigente_desde === "2026-12-01" && rpcSal[2].p_motivo === "Revisión anual", "manda el salario por la función de la base");

// anular (dos pasos, con motivo) por la función de la base
[...document.querySelectorAll("button")].find((b) => b.textContent === "Anular").click(); await esperar();
botonS("Anular salario").click(); await esperar();
assert.match(texto(), /Escribe el motivo/);
document.querySelector('textarea[aria-label="Motivo de la anulación"]').value = "Capturado con error";
botonS("Anular salario").click(); await esperar();
assert.ok(!llamadas.some((c) => c[0] === "rpc" && c[1] === "anular_salario"), "el primer clic solo pide confirmar");
botonS("Confirmar anulación").click(); await esperar(120);
const rpcAnul = llamadas.find((c) => c[0] === "rpc" && c[1] === "anular_salario");
assert.ok(rpcAnul && rpcAnul[2].p_motivo === "Capturado con error" && typeof rpcAnul[2].p_id === "string");
console.log("OK Sueldo: historial, vigente, variación, registrar con validación y anular con motivo");

// 5-quinquies. Vacaciones: saldo por antigüedad, solicitar, aprobar, rechazar y cancelar
const ahoraT = Date.now();
const fechaT = (dias) => new Date(ahoraT + dias * 86400000).toISOString().slice(0, 10);
datos.empleados[0].fecha_ingreso = fechaT(-(3 * 365 + 10)); // 3 años cumplidos: 12 + 14 + 16 = 42 días
datos.vacaciones_solicitudes = [
  { id: "v1", empresa_id: "emp", empleado_id: "e1", fecha_inicio: "2026-03-02", fecha_fin: "2026-03-13", dias: 10, estado: "aprobada", comentario: "Semana santa", comentario_resolucion: null },
  { id: "v2", empresa_id: "emp", empleado_id: "e1", fecha_inicio: "2027-02-01", fecha_fin: "2027-02-03", dias: 3, estado: "pendiente", comentario: null, comentario_resolucion: null },
  { id: "v3", empresa_id: "emp", empleado_id: "e1", fecha_inicio: "2026-08-03", fecha_fin: "2026-08-04", dias: 2, estado: "rechazada", comentario: null, comentario_resolucion: "Temporada alta" },
  { id: "v4", empresa_id: "emp", empleado_id: "e2", fecha_inicio: "2026-03-02", fecha_fin: "2026-03-03", dias: 99, estado: "aprobada", comentario: "De otro", comentario_resolucion: null },
];
location.hash = "#/vacaciones?empleado=e1";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Antigüedad: 3 años/);
assert.match(t, /Acumulado por ley: 42 días/);
assert.match(t, /Aprobados: 10 días/);
assert.match(t, /Disponible: 32 días/);
assert.match(t, /Pendientes de aprobar: 3 días/);
assert.match(t, /Semana santa/);
assert.match(t, /Rechazada: Temporada alta/);
assert.ok(!/De otro/.test(t), "solo las solicitudes del trabajador elegido");
assert.equal(document.querySelector('.nav a[aria-current="page"]')?.dataset.ruta, "historial", "Vacaciones resalta Historial en el menú");

const botonV = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const enviarV = () => document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true }));
botonV("Registrar solicitud").click(); await esperar();
document.getElementById("v-inicio").value = "2027-03-01"; document.getElementById("v-inicio").dispatchEvent(new dom.window.Event("change"));
document.getElementById("v-fin").value = "2027-03-05"; document.getElementById("v-fin").dispatchEvent(new dom.window.Event("change"));
assert.equal(document.getElementById("v-dias").value, "5", "sugiere los días sin domingos");
document.getElementById("v-dias").value = "0";
enviarV(); await esperar();
assert.match(texto(), /al menos 1/, "valida los días");
assert.ok(!llamadas.some((c) => c[0] === "rpc" && c[1] === "solicitar_vacaciones"));
document.getElementById("v-dias").value = "40"; document.getElementById("v-dias").dispatchEvent(new dom.window.Event("input"));
assert.equal(document.getElementById("v-aviso").hidden, false, "pasarse del saldo avisa, pero no bloquea");
assert.match(document.getElementById("v-aviso").textContent, /pide 40 días y el saldo disponible es 32/);
document.getElementById("v-dias").value = "5"; document.getElementById("v-dias").dispatchEvent(new dom.window.Event("input"));
assert.equal(document.getElementById("v-aviso").hidden, true, "dentro del saldo no avisa");
document.getElementById("v-comentario").value = "Viaje";
enviarV(); await esperar(120);
const rpcSol = llamadas.find((c) => c[0] === "rpc" && c[1] === "solicitar_vacaciones");
assert.ok(rpcSol && rpcSol[2].p_empleado === "e1" && rpcSol[2].p_inicio === "2027-03-01" && rpcSol[2].p_fin === "2027-03-05" && rpcSol[2].p_dias === 5 && rpcSol[2].p_comentario === "Viaje" && rpcSol[2].p_aprobar === true, "el dueño aprueba de una vez por defecto");

document.querySelector('button[data-accion="aprobar"]').click(); await esperar(120);
const rpcApr = llamadas.find((c) => c[0] === "rpc" && c[1] === "resolver_vacaciones" && c[2].p_aprobar === true);
assert.ok(rpcApr && rpcApr[2].p_id === "v2");

document.querySelector('button[data-accion="rechazar"]').click(); await esperar();
botonV("Rechazar solicitud").click(); await esperar();
assert.match(texto(), /Escribe el motivo/);
document.querySelector('textarea[aria-label="Motivo del rechazo"]').value = "No hay cobertura";
botonV("Rechazar solicitud").click(); await esperar(120);
const rpcRech = llamadas.find((c) => c[0] === "rpc" && c[1] === "resolver_vacaciones" && c[2].p_aprobar === false);
assert.ok(rpcRech && rpcRech[2].p_comentario === "No hay cobertura");

[...document.querySelectorAll('button[data-accion="cancelar"]')][0].click(); await esperar();
botonV("Cancelar vacaciones").click(); await esperar();
document.querySelector('textarea[aria-label="Motivo de la cancelación"]').value = "Cambio de planes";
botonV("Cancelar vacaciones").click(); await esperar();
assert.ok(!llamadas.some((c) => c[0] === "rpc" && c[1] === "cancelar_vacaciones"), "el primer clic solo pide confirmar");
botonV("Confirmar cancelación").click(); await esperar(120);
const rpcCan = llamadas.find((c) => c[0] === "rpc" && c[1] === "cancelar_vacaciones");
assert.ok(rpcCan && rpcCan[2].p_motivo === "Cambio de planes");
console.log("OK Vacaciones: saldo, solicitar, aprobar, rechazar y cancelar con motivo");

// 5-sexies. Expediente: avisos en el kárdex, vista general y documentos requeridos en Administrar
datos.documentos_requeridos = [{ id: "r-con", empresa_id: "emp", tipo: "contrato" }, { id: "r-cur", empresa_id: "emp", tipo: "curp" }];
datos.kardex_eventos = [
  { id: "d1", empresa_id: "emp", empleado_id: "e1", categoria: "documento", tipo: "contrato", titulo: "Contrato temporal", fecha_inicio: fechaT(-60), fecha_vencimiento: fechaT(10), archivo_ruta: "emp/e1/x.pdf", creado_at: `${fechaT(-60)}T10:00:00Z`, anulado: false },
];
location.hash = "#/kardex?empleado=e1";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(120);
t = texto();
assert.match(t, /Faltan: CURP/, "avisa qué documento requerido falta");
assert.match(t, /Vence en 10 días: Contrato temporal/);
assert.match(t, /vence \d+ \w+ \d{4}/, "el documento muestra su vencimiento");
assert.ok(!/Expediente completo/.test(t));

location.hash = "#/expedientes";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(150);
t = texto();
assert.equal(t.match(/Trabajadores: (\d+)/)[1], t.match(/Con pendientes: (\d+)/)[1], "sin documentos, todos tienen pendientes");
assert.match(t, /Por vencer: 1/);
assert.match(t, /Ana López/); assert.match(t, /Luis Martínez/);
assert.match(t, /Faltan: Contrato, CURP/, "quien no tiene nada, le faltan los dos");
assert.equal(document.querySelector('.nav a[aria-current="page"]')?.dataset.ruta, "historial");

location.hash = "#/administrar?p=expediente";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(150);
assert.equal(document.getElementById("req-contrato").checked, true);
assert.equal(document.getElementById("req-rfc").checked, false);
document.getElementById("req-contrato").checked = false;
document.getElementById("req-rfc").checked = true;
document.getElementById("req-guardar").click(); await esperar(150);
const delReq = llamadas.filter((c) => c[0] === "delete" && c[1] === "documentos_requeridos").at(-1);
assert.ok(delReq && delReq[2].includes("r-con"), "quita el contrato de los requeridos");
const insReq = llamadas.filter((c) => c[0] === "insert" && c[1] === "documentos_requeridos").at(-1);
assert.ok(insReq && insReq[2].length === 1 && insReq[2][0].tipo === "rfc" && insReq[2][0].creado_por === "u1" && insReq[2][0].empresa_id === "emp", "agrega el RFC");
console.log("OK Expediente: avisos en el kárdex, vista general y documentos requeridos");

// 6. Texto de la base no se interpreta como HTML
datos.empleados.push({ empresa_id: "emp", id: "e9", nombre: '<img src=x onerror="window.pwned=1">', telefono: "+523300000000", estado: "activo", sede_id: "s1" });
location.hash = "#/hoy";
window.dispatchEvent(new dom.window.Event("hashchange"));
await esperar(100);
assert.equal(document.querySelectorAll('img[src="x"]').length, 0);
assert.ok(!window.pwned);
assert.match(texto(), /<img src=x/);
console.log("OK seguridad: un nombre con HTML se muestra como texto");

// 5f. Cambio de contraseña obligatorio con clave temporal
document.getElementById("app").replaceChildren();
location.hash = "";
await iniciarApp({ sb: crearSb({ user: { id: "u1", email: "nuevo@prueba.mx", user_metadata: { debe_cambiar_clave: true } } }), url: "https://x.supabase.co", key: "k", raiz: document.getElementById("app"), avisos: document.getElementById("avisos") });
await esperar(80);
assert.match(texto(), /Elige tu contraseña/);
document.getElementById("cl-nueva").value = "abc"; document.getElementById("cl-rep").value = "abc";
document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar();
assert.match(texto(), /al menos 8 caracteres/);
document.getElementById("cl-nueva").value = "claveNueva123"; document.getElementById("cl-rep").value = "otraDistinta1";
document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar();
assert.match(texto(), /no coinciden/);
document.getElementById("cl-rep").value = "claveNueva123";
document.querySelector("form").dispatchEvent(new dom.window.Event("submit", { cancelable: true, bubbles: true })); await esperar(100);
const act = llamadas.find((c) => c[0] === "updateUser");
assert.ok(act && act[1].password === "claveNueva123" && act[1].data.debe_cambiar_clave === false);
console.log("OK contraseña temporal: se obliga a elegir una propia");

process.exit(0);
