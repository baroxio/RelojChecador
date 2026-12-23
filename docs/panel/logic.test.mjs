// Ejecutar: node --test docs/panel/logic.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aUTCdesdeLocal, contarGrupos, diaSemana, enlaceMensajeEmpleado, fechaLocal, formatearDistancia,
  formatearDuracion, formatearTelefono, horaLocal, horarioDelDia, iniciales, minutosDeRetardo,
  normalizarTelefonoMx, parsearVigencia, resumenDelDia, etiquetaSenal, rolesAsignables, puedeGestionarRol,
  parsearCoordenadas, errorDeGeocerca, errorDeHorario, resumenHorario, planearCambioHorario,
  sumarDias, rangoDeFechas, periodoPredefinido, errorDePeriodo, armarJornadas, reporteAsistencia, totalesGenerales,
  armarHistorial, agruparPorDia, validarDatosEmpleado, diferenciasEmpleado, celdaCSV, aCSV, horasDecimales, formatearHoras, filasCSVDetalle, ENCABEZADOS_CSV_DETALLE,
} from "./logic.js";

const MX = "America/Mexico_City";

test("teléfonos mexicanos", () => {
  assert.equal(normalizarTelefonoMx("33 1284 0590"), "+523312840590");
  assert.equal(normalizarTelefonoMx("+52 1 33 1284 0590"), "+523312840590");
  assert.equal(normalizarTelefonoMx("5213312840590"), "+523312840590");
  assert.equal(normalizarTelefonoMx("523312840590"), "+523312840590");
  assert.equal(normalizarTelefonoMx("12345"), null);
  assert.equal(normalizarTelefonoMx(""), null);
  assert.equal(formatearTelefono("+523312840590"), "+52 33 1284 0590");
  assert.equal(formatearTelefono("+15556428542"), "+15556428542");
});

test("iniciales", () => {
  assert.equal(iniciales("Ana López"), "AL");
  assert.equal(iniciales("Jose Rigoberto Barocio Sida"), "JS");
  assert.equal(iniciales("  luis "), "L");
  assert.equal(iniciales(""), "?");
});

test("fechas locales y conversión a UTC", () => {
  const d = new Date("2026-10-19T14:13:00Z"); // 08:13 en CDMX (UTC-6)
  assert.equal(horaLocal(d, MX), "08:13");
  assert.equal(fechaLocal(d, MX), "2026-10-19");
  assert.equal(fechaLocal(new Date("2026-10-19T03:00:00Z"), MX), "2026-10-18");
  assert.equal(aUTCdesdeLocal("2026-10-19", "08:13", MX).toISOString(), "2026-10-19T14:13:00.000Z");
  assert.equal(aUTCdesdeLocal("2026-10-19", "23:30", MX).toISOString(), "2026-10-20T05:30:00.000Z");
  // Sonora no cambia de horario y está en UTC-7
  assert.equal(aUTCdesdeLocal("2026-07-01", "09:00", "America/Hermosillo").toISOString(), "2026-07-01T16:00:00.000Z");
  assert.equal(diaSemana("2026-10-19"), 1); // lunes
  assert.equal(diaSemana("2026-10-18"), 0); // domingo
});

test("vigencia de horarios", () => {
  assert.deepEqual(parsearVigencia("[2026-10-01,)"), { desde: "2026-10-01", hasta: null });
  assert.deepEqual(parsearVigencia("[2026-10-01,2026-12-31)"), { desde: "2026-10-01", hasta: "2026-12-31" });
  assert.equal(parsearVigencia("basura"), null);
});

const datos = {
  horarios: [{ id: "h1", tolerancia_retardo_min: 10 }],
  horarioDias: [1, 2, 3, 4, 5].map((n) => ({ horario_id: "h1", dia_semana: n, hora_entrada: "09:00:00" })),
  empleadoHorarios: [{ empleado_id: "e1", horario_id: "h1", vigencia: "[2026-01-01,)" }],
};

test("horario del día y retardos", () => {
  const lun = horarioDelDia("e1", "2026-10-19", datos);
  assert.deepEqual(lun, { laboral: true, entradas: ["09:00"], tolerancia: 10 });
  assert.equal(horarioDelDia("e1", "2026-10-18", datos).laboral, false); // domingo
  assert.equal(horarioDelDia("e2", "2026-10-19", datos), null);
  assert.equal(minutosDeRetardo("09:10", lun), 0); // dentro de la tolerancia
  assert.equal(minutosDeRetardo("09:11", lun), 11);
  assert.equal(minutosDeRetardo("08:30", lun), 0);
  assert.equal(minutosDeRetardo("09:30", null), 0);
});

const emp = (id, nombre, estado = "activo") => ({ id, nombre, estado, sede_id: "s1" });
const reg = (empleado_id, tipo, iso, senales = []) => ({ empleado_id, tipo, hora_efectiva: iso, senales });

test("resumen del día agrupa por situación", () => {
  const ahora = new Date("2026-10-19T20:00:00Z"); // 14:00 CDMX, lunes
  const tz = { s1: MX };
  const empleados = [
    emp("e1", "Ana"), emp("e2", "Luis"), emp("e3", "Rosa"), emp("e4", "Pedro"), emp("e5", "Baja", "baja"),
  ];
  const registros = [
    reg("e1", "entrada", "2026-10-19T15:20:00Z"), // 09:20 -> retardo de 20 min
    reg("e3", "entrada", "2026-10-19T14:00:00Z"),
    reg("e3", "pausa_inicio", "2026-10-19T18:00:00Z"),
    reg("e4", "entrada", "2026-10-19T14:50:00Z", ["foto_repetida"]),
    reg("e4", "salida", "2026-10-19T19:00:00Z", ["secuencia_inusual"]),
  ];
  const filas = resumenDelDia(empleados, registros, ahora, tz, datos);
  const por = Object.fromEntries(filas.map((f) => [f.empleado.id, f]));
  assert.equal(filas.length, 4); // la baja no cuenta
  assert.equal(por.e1.grupo, "en_turno");
  assert.equal(por.e1.retardo, 20);
  assert.equal(por.e2.grupo, "faltan");
  assert.equal(por.e3.grupo, "en_pausa");
  assert.equal(por.e4.grupo, "salieron");
  assert.deepEqual(por.e4.senales.sort(), ["foto_repetida", "secuencia_inusual"]);
  assert.deepEqual(contarGrupos(filas), { en_turno: 1, faltan: 1, en_pausa: 1, salieron: 1 });
});

test("antes de la hora de entrada no se marca falta", () => {
  const ahora = new Date("2026-10-19T13:00:00Z"); // 07:00 CDMX
  const filas = resumenDelDia([emp("e1", "Ana")], [], ahora, { s1: MX }, datos);
  assert.equal(filas[0].grupo, "por_llegar");
});

test("domingo sin horario laboral es descanso, sin horario es falta", () => {
  const domingo = new Date("2026-10-18T20:00:00Z");
  assert.equal(resumenDelDia([emp("e1", "Ana")], [], domingo, { s1: MX }, datos)[0].grupo, "descanso");
  assert.equal(resumenDelDia([emp("e2", "Luis")], [], domingo, { s1: MX }, datos)[0].grupo, "faltan");
});

test("turno nocturno abierto desde ayer sigue en turno", () => {
  const ahora = new Date("2026-10-19T09:00:00Z"); // 03:00 CDMX del lunes
  const filas = resumenDelDia(
    [emp("e1", "Ana")], [reg("e1", "entrada", "2026-10-19T03:00:00Z")], ahora, { s1: MX }, {},
  );
  assert.equal(filas[0].grupo, "en_turno");
  assert.equal(filas[0].desdeAyer, true);
});

test("formatos", () => {
  assert.equal(formatearDuracion(12), "12 min");
  assert.equal(formatearDuracion(65), "1 h 05 min");
  assert.equal(formatearDuracion(120), "2 h");
  assert.equal(formatearDistancia(849.6), "850 m");
  assert.equal(formatearDistancia(12400), "12.4 km");
  assert.equal(formatearDistancia(NaN), "distancia desconocida");
  assert.equal(etiquetaSenal("foto_repetida"), "La selfie es idéntica a una anterior");
  assert.equal(etiquetaSenal("otra_cosa"), "otra cosa");
});

test("mensaje de invitación por WhatsApp al empleado", () => {
  const url = enlaceMensajeEmpleado("+523312840590", "Ana López", "https://wa.me/15556428542?text=ALTA%20ABC");
  assert.ok(url.startsWith("https://wa.me/523312840590?text="));
  const texto = decodeURIComponent(url.split("?text=")[1]);
  assert.ok(texto.startsWith("Hola Ana,"));
  assert.ok(texto.includes("https://wa.me/15556428542?text=ALTA%20ABC"));
});

test("roles: qué ve cada quien", () => {
  assert.deepEqual(rolesAsignables("admin"), ["supervisor", "consulta"]);
  assert.deepEqual(rolesAsignables("supervisor"), []);
  assert.equal(puedeGestionarRol("dueno", "dueno"), true);
  assert.equal(puedeGestionarRol("admin", "admin"), false);
  assert.equal(puedeGestionarRol("admin", "consulta"), true);
});

test("coordenadas y geocercas", () => {
  assert.deepEqual(parsearCoordenadas("20.6597, -103.3496"), { lat: 20.6597, lng: -103.3496 });
  assert.deepEqual(parsearCoordenadas(" 20.6597 -103.3496 "), { lat: 20.6597, lng: -103.3496 });
  assert.equal(parsearCoordenadas("91, 10"), null);
  assert.equal(parsearCoordenadas("hola"), null);
  assert.equal(errorDeGeocerca({ lat: 20.6, lng: -103.3, radio: 100 }), null);
  assert.match(errorDeGeocerca({ lat: NaN, lng: -103.3, radio: 100 }), /ubicación/);
  assert.match(errorDeGeocerca({ lat: 20.6, lng: -103.3, radio: 5 }), /radio/);
  assert.match(errorDeGeocerca({ lat: 20.6, lng: -103.3, radio: 100.5 }), /radio/);
});

const dia = (n, e = "09:00", s = "18:00", p = 60) => ({ dia_semana: n, hora_entrada: e, hora_salida: s, minutos_pausa: p });

test("validación y resumen de horarios", () => {
  const base = { nombre: "Oficina", tolerancia_retardo_min: 10, tolerancia_salida_min: 0 };
  assert.equal(errorDeHorario({ ...base, dias: [dia(1)] }), null);
  assert.match(errorDeHorario({ ...base, nombre: " ", dias: [dia(1)] }), /nombre/);
  assert.match(errorDeHorario({ ...base, dias: [] }), /al menos un día/);
  assert.match(errorDeHorario({ ...base, dias: [dia(2, "09:00", "09:00")] }), /martes/);
  assert.match(errorDeHorario({ ...base, tolerancia_retardo_min: -1, dias: [dia(1)] }), /tolerancia/);
  assert.equal(errorDeHorario({ ...base, dias: [dia(5, "22:00", "06:00")] }), null); // turno nocturno
  assert.equal(resumenHorario([1, 2, 3, 4, 5].map((n) => dia(n))), "Lun–Vie 09:00–18:00");
  assert.equal(resumenHorario([...[1, 2, 3, 4, 5].map((n) => dia(n)), dia(6, "09:00", "14:00")]), "Lun–Vie 09:00–18:00 · Sáb 09:00–14:00");
  assert.equal(resumenHorario([dia(1), dia(3)]), "Lun 09:00–18:00 · Mié 09:00–18:00");
  assert.equal(resumenHorario([dia(0), dia(6)]), "Sáb–Dom 09:00–18:00");
});

test("cambio de horario cierra lo vigente", () => {
  const hoy = "2026-10-19";
  const plan = planearCambioHorario([
    { id: "a", vigencia: "[2026-01-01,)" },
    { id: "b", vigencia: "[2026-10-19,)" },
    { id: "c", vigencia: "[2026-12-01,)" },
    { id: "d", vigencia: "[2025-01-01,2026-01-01)" },
  ], hoy);
  assert.deepEqual(plan, { borrar: ["b", "c"], cerrar: [{ id: "a", desde: "2026-01-01" }] });
});

// --- Reportes ---------------------------------------------------------------

test("fechas y periodos", () => {
  assert.equal(sumarDias("2026-10-31", 1), "2026-11-01");
  assert.equal(sumarDias("2026-03-01", -1), "2026-02-28");
  assert.deepEqual(rangoDeFechas("2026-10-30", "2026-11-02"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  // 2026-11-04 es miércoles
  assert.deepEqual(periodoPredefinido("semana", "2026-11-04"), { desde: "2026-11-02", hasta: "2026-11-04" });
  assert.deepEqual(periodoPredefinido("semana", "2026-11-01"), { desde: "2026-10-26", hasta: "2026-11-01" }); // domingo
  assert.deepEqual(periodoPredefinido("semana_pasada", "2026-11-04"), { desde: "2026-10-26", hasta: "2026-11-01" });
  assert.deepEqual(periodoPredefinido("quincena", "2026-11-04"), { desde: "2026-11-01", hasta: "2026-11-04" });
  assert.deepEqual(periodoPredefinido("quincena", "2026-11-20"), { desde: "2026-11-16", hasta: "2026-11-20" });
  assert.deepEqual(periodoPredefinido("mes", "2026-11-20"), { desde: "2026-11-01", hasta: "2026-11-20" });
  assert.deepEqual(periodoPredefinido("mes_pasado", "2026-01-10"), { desde: "2025-12-01", hasta: "2025-12-31" });
  assert.deepEqual(periodoPredefinido("mes_pasado", "2026-03-10"), { desde: "2026-02-01", hasta: "2026-02-28" });
  assert.equal(periodoPredefinido("otro", "2026-11-04"), null);
  assert.match(errorDePeriodo("2026-11-05", "2026-11-01"), /anterior/);
  assert.match(errorDePeriodo("2026-01-01", "2026-12-31"), /62 días/);
  assert.match(errorDePeriodo("", "2026-11-01"), /Elige/);
  assert.equal(errorDePeriodo("2026-11-01", "2026-11-15"), null);
});

const rg = (tipo, utc, extra = {}) => ({ empleado_id: "e1", tipo, hora_efectiva: utc, senales: [], corregido: false, ...extra });

test("jornadas: horas netas de pausa, turno nocturno y registros sueltos", () => {
  // CDMX es UTC-6 (sin horario de verano desde 2022): 14:00Z = 08:00 local
  const ahora = new Date("2026-11-04T23:00:00Z");
  const { jornadas, sueltos } = armarJornadas([
    rg("entrada", "2026-11-02T14:00:00Z"), rg("pausa_inicio", "2026-11-02T18:00:00Z"),
    rg("pausa_fin", "2026-11-02T18:30:00Z"), rg("salida", "2026-11-03T00:00:00Z"), // 08:00–18:00 con 30 min de pausa
    rg("salida", "2026-11-03T15:00:00Z"),                                        // salida sin entrada
    rg("entrada", "2026-11-04T04:00:00Z"), rg("salida", "2026-11-04T12:00:00Z"), // 22:00 → 06:00, empezó el día 3
  ], MX, ahora);
  assert.equal(sueltos.length, 1);
  assert.equal(jornadas.length, 2);
  assert.equal(jornadas[0].fecha, "2026-11-02");
  assert.equal(jornadas[0].minutos, 570);
  assert.equal(jornadas[0].pausaMin, 30);
  assert.equal(jornadas[1].fecha, "2026-11-03");
  assert.equal(jornadas[1].minutos, 480);
});

test("jornadas: una entrada sin salida reciente está en curso y una vieja queda abierta", () => {
  const ahora = new Date("2026-11-04T20:00:00Z");
  const a = armarJornadas([rg("entrada", "2026-11-04T14:00:00Z")], MX, ahora).jornadas[0];
  assert.equal(a.enCurso, true); assert.equal(a.abierta, false); assert.equal(a.minutos, null);
  const b = armarJornadas([rg("entrada", "2026-11-02T14:00:00Z")], MX, ahora).jornadas[0];
  assert.equal(b.enCurso, false); assert.equal(b.abierta, true);
  // dos entradas seguidas: la primera queda abierta
  const c = armarJornadas([rg("entrada", "2026-11-03T14:00:00Z"), rg("entrada", "2026-11-03T15:00:00Z"), rg("salida", "2026-11-03T23:00:00Z")], MX, ahora).jornadas;
  assert.equal(c.length, 2); assert.equal(c[0].abierta, true); assert.equal(c[1].minutos, 480);
});

const datosHorario = {
  horarios: [{ id: "h1", tolerancia_retardo_min: 10 }],
  horarioDias: [1, 2, 3, 4, 5].map((d) => ({ horario_id: "h1", dia_semana: d, hora_entrada: "09:00:00" })),
  empleadoHorarios: [{ empleado_id: "e1", horario_id: "h1", vigencia: "[2026-01-01,)" }],
};
const ana = { id: "e1", nombre: "Ana López", sede_id: "s1", estado: "activo", fecha_ingreso: "2026-01-01", num_empleado: "7" };
const tzs = { s1: MX };

test("reporte: asistencia, retardo, falta, descanso y horas", () => {
  // Semana lun 2 nov – vie 6 nov 2026 (hoy: viernes 6, 20:00 local)
  const ahora = new Date("2026-11-07T02:00:00Z");
  const r = reporteAsistencia({
    empleados: [ana], desde: "2026-11-02", hasta: "2026-11-08", ahora, tzPorSede: tzs, datos: datosHorario,
    registros: [
      rg("entrada", "2026-11-02T15:00:00Z"), rg("salida", "2026-11-03T00:00:00Z"),           // lun 09:00–18:00
      rg("entrada", "2026-11-03T15:25:00Z", { senales: ["foto_repetida"] }), rg("salida", "2026-11-04T00:00:00Z"), // mar 09:25 retardo
      // miércoles: falta
      rg("entrada", "2026-11-05T15:00:00Z"), rg("pausa_inicio", "2026-11-05T19:00:00Z"), rg("pausa_fin", "2026-11-05T20:00:00Z"), rg("salida", "2026-11-06T00:00:00Z", { corregido: true }), // jue, 1 h de pausa
      // viernes: sin registros, ya pasó la hora
    ],
  });
  const f = r.filas[0];
  assert.deepEqual(f.dias.map((d) => d.estado), ["asistio", "retardo", "falta", "asistio", "falta", "descanso", "descanso"]);
  assert.equal(f.dias[1].retardoMin, 25);
  assert.equal(f.dias[0].minutos, 540);
  assert.equal(f.dias[3].minutos, 480); // 9 h menos 1 h de pausa
  assert.equal(f.dias[3].corregido, true);
  assert.deepEqual(f.dias[1].senales, ["foto_repetida"]);
  assert.equal(f.totales.faltas, 2);
  assert.equal(f.totales.retardos, 1);
  assert.equal(f.totales.minutosRetardo, 25);
  assert.equal(f.totales.asistencias, 3);
  assert.equal(f.totales.minutos, 540 + 515 + 480);
  assert.deepEqual(totalesGenerales(r.filas), { empleados: 1, asistencias: 3, faltas: 2, retardos: 1, minutos: 1535, sinSalida: 0 });
});

test("reporte: hoy no es falta hasta una hora después de la entrada, y el futuro queda pendiente", () => {
  const casos = [["2026-11-04T15:30:00Z", "pendiente"], ["2026-11-04T16:30:00Z", "falta"]]; // 09:30 y 10:30 locales
  for (const [ahoraIso, esperado] of casos) {
    const r = reporteAsistencia({ empleados: [ana], registros: [], desde: "2026-11-04", hasta: "2026-11-05", ahora: new Date(ahoraIso), tzPorSede: tzs, datos: datosHorario });
    assert.equal(r.filas[0].dias[0].estado, esperado);
    assert.equal(r.filas[0].dias[1].estado, "pendiente");
  }
});

test("reporte: no cuenta faltas antes del ingreso ni después de la baja, ni sin horario", () => {
  const ahora = new Date("2026-11-07T02:00:00Z");
  const nuevo = { ...ana, fecha_ingreso: "2026-11-04", fecha_baja: "2026-11-06" };
  const r = reporteAsistencia({ empleados: [nuevo], registros: [], desde: "2026-11-02", hasta: "2026-11-06", ahora, tzPorSede: tzs, datos: datosHorario });
  assert.deepEqual(r.filas[0].dias.map((d) => d.estado), ["sin_alta", "sin_alta", "falta", "falta", "sin_alta"]);
  const sinHorario = reporteAsistencia({ empleados: [ana], registros: [], desde: "2026-11-02", hasta: "2026-11-03", ahora, tzPorSede: tzs, datos: {} });
  assert.deepEqual(sinHorario.filas[0].dias.map((d) => d.estado), ["sin_horario", "sin_horario"]);
  assert.equal(sinHorario.filas[0].totales.faltas, 0);
});

test("reporte: descanso trabajado, sin salida, invitados y bajas sin registros", () => {
  const ahora = new Date("2026-11-10T02:00:00Z");
  const r = reporteAsistencia({
    empleados: [ana, { ...ana, id: "e2", nombre: "Beto", estado: "invitado" }, { ...ana, id: "e3", nombre: "Carla", estado: "baja", fecha_baja: "2026-10-01" }],
    desde: "2026-11-02", hasta: "2026-11-08", ahora, tzPorSede: tzs, datos: datosHorario,
    registros: [
      rg("entrada", "2026-11-07T15:00:00Z"), rg("salida", "2026-11-07T20:00:00Z"), // sábado
      rg("entrada", "2026-11-03T15:00:00Z"),                                      // martes sin salida (ya viejo)
    ],
  });
  assert.equal(r.filas.length, 1); // el invitado y la baja sin registros no aparecen
  const f = r.filas[0];
  assert.equal(f.dias[5].estado, "descanso_trabajado");
  assert.equal(f.dias[1].estado, "incompleto");
  assert.equal(f.totales.sinSalida, 1);
  assert.equal(f.totales.descansosTrabajados, 1);
});

test("reporte: turno nocturno cuenta en el día de la entrada", () => {
  const nocturno = { ...ana, id: "e1" };
  const ahora = new Date("2026-11-10T02:00:00Z");
  const r = reporteAsistencia({
    empleados: [nocturno], desde: "2026-11-02", hasta: "2026-11-03", ahora, tzPorSede: tzs, datos: datosHorario,
    registros: [rg("entrada", "2026-11-03T04:00:00Z"), rg("salida", "2026-11-03T12:00:00Z")], // 22:00 lun → 06:00 mar
  });
  assert.equal(r.filas[0].dias[0].minutos, 480);
  assert.equal(r.filas[0].dias[0].salida, "06:00");
  assert.equal(r.filas[0].dias[1].minutos, 0);
});

test("CSV: comillas, BOM y protección contra fórmulas", () => {
  assert.equal(celdaCSV("Ana, López"), '"Ana, López"');
  assert.equal(celdaCSV('di "hola"'), '"di ""hola"""');
  assert.equal(celdaCSV("=SUMA(A1)"), "'=SUMA(A1)");
  assert.equal(celdaCSV("+5255"), "'+5255");
  assert.equal(celdaCSV("-3"), "-3");
  assert.equal(celdaCSV(null), "");
  assert.equal(celdaCSV(0), "0");
  const csv = aCSV(["a", "b"], [["x", "y,z"]]);
  assert.ok(csv.startsWith("\ufeffa,b\r\n"));
  assert.ok(csv.endsWith('x,"y,z"\r\n'));
  assert.equal(horasDecimales(90), "1.50");
  assert.equal(formatearHoras(0), "0 h");
  assert.equal(formatearHoras(125), "2 h 05 min");
});

test("CSV de detalle: una fila por día salvo los pendientes", () => {
  const ahora = new Date("2026-11-04T20:00:00Z");
  const r = reporteAsistencia({ empleados: [ana], desde: "2026-11-04", hasta: "2026-11-05", ahora, tzPorSede: tzs, datos: datosHorario,
    registros: [rg("entrada", "2026-11-04T15:20:00Z", { senales: ["foto_repetida", "ubicacion_elegida"] }), rg("salida", "2026-11-05T00:00:00Z")] });
  const filas = filasCSVDetalle(r, () => "Centro");
  assert.equal(filas.length, 1);
  assert.equal(filas[0].length, ENCABEZADOS_CSV_DETALLE.length);
  assert.deepEqual(filas[0].slice(0, 8), ["2026-11-04", "7", "Ana López", "Centro", "Retardo", "09:20", "18:00", 20]);
  assert.match(filas[0][10], /idéntica.*; .*mapa/);
});

// --- Edición de empleados ---------------------------------------------------

test("empleado: validación y normalización del formulario", () => {
  const ok = validarDatosEmpleado({ nombre: "  Ana   López ", telefono: "33 1234 5678", sede_id: "s1", num_empleado: " 12 ", fecha_ingreso: "2026-03-01" });
  assert.deepEqual(ok.errores, {});
  assert.deepEqual(ok.valores, { nombre: "Ana López", telefono: "+523312345678", sede_id: "s1", num_empleado: "12", fecha_ingreso: "2026-03-01" });
  const vacios = validarDatosEmpleado({ nombre: "", telefono: "123", sede_id: "", num_empleado: "", fecha_ingreso: "" });
  assert.deepEqual(Object.keys(vacios.errores).sort(), ["nombre", "sede", "telefono"]);
  assert.equal(vacios.valores.num_empleado, null);
  assert.equal(vacios.valores.fecha_ingreso, null);
  assert.match(validarDatosEmpleado({ nombre: "Ana", telefono: "3312345678", sede_id: "s1", fecha_ingreso: "2026-13-45" }).errores.fecha, /no es válida/);
  assert.match(validarDatosEmpleado({ nombre: "Ana", telefono: "3312345678", sede_id: "s1", fecha_ingreso: "01/03/2026" }).errores.fecha, /no es válida/);
});

test("empleado: solo se actualiza lo que cambió", () => {
  const actual = { nombre: "Ana López", telefono: "+523312345678", sede_id: "s1", num_empleado: null, fecha_ingreso: "2026-03-01" };
  const mismo = validarDatosEmpleado({ nombre: "Ana López", telefono: "33 1234 5678", sede_id: "s1", num_empleado: "", fecha_ingreso: "2026-03-01" }).valores;
  assert.deepEqual(diferenciasEmpleado(actual, mismo), {});
  const cambio = validarDatosEmpleado({ nombre: "Ana L. Ruiz", telefono: "33 9999 0000", sede_id: "s2", num_empleado: "45", fecha_ingreso: "" }).valores;
  assert.deepEqual(diferenciasEmpleado(actual, cambio), { nombre: "Ana L. Ruiz", telefono: "+523399990000", sede_id: "s2", num_empleado: "45", fecha_ingreso: null });
});

test("historial: une registros y correcciones (corregido, anulado, pendiente, agregado)", () => {
  const registros = [
    { id: "r1", tipo: "entrada", ocurrido_at: "2026-11-10T14:00:00Z", canal: "whatsapp", senales: [] },
    { id: "r2", tipo: "salida", ocurrido_at: "2026-11-10T23:00:00Z", canal: "whatsapp", senales: ["foto_repetida"] },
    { id: "r3", tipo: "pausa_inicio", ocurrido_at: "2026-11-10T18:00:00Z", canal: "whatsapp", senales: [] },
    { id: "r4", tipo: "entrada", ocurrido_at: "2026-11-11T14:00:00Z", canal: "whatsapp", senales: [] },
  ];
  const correcciones = [
    { id: "c0", registro_id: "r1", tipo: "modificar_hora", nueva_hora: "2026-11-10T14:30:00Z", nuevo_tipo: null, estado: "aprobada", resuelto_at: "2026-11-10T20:00:00Z", creada_at: "2026-11-10T19:00:00Z" },
    { id: "c1", registro_id: "r1", tipo: "modificar_hora", nueva_hora: "2026-11-10T14:10:00Z", nuevo_tipo: null, estado: "aprobada", resuelto_at: "2026-11-11T10:00:00Z", creada_at: "2026-11-11T09:00:00Z" },
    { id: "c2", registro_id: "r2", tipo: "anular", estado: "aprobada", resuelto_at: "2026-11-11T10:00:00Z", creada_at: "2026-11-11T09:00:00Z" },
    { id: "c3", registro_id: "r3", tipo: "modificar_hora", nueva_hora: "2026-11-10T18:30:00Z", nuevo_tipo: "pausa_fin", estado: "pendiente", creada_at: "2026-11-11T09:00:00Z" },
    { id: "c4", registro_id: "r4", tipo: "modificar_hora", nueva_hora: "2026-11-11T13:00:00Z", nuevo_tipo: null, estado: "rechazada", resuelto_at: "2026-11-11T10:00:00Z", creada_at: "2026-11-11T09:00:00Z" },
    { id: "c5", registro_id: null, tipo: "agregar", nuevo_tipo: "salida", nueva_hora: "2026-11-11T23:00:00Z", estado: "aprobada", creada_at: "2026-11-12T09:00:00Z", resuelto_at: "2026-11-12T09:00:00Z" },
    { id: "c6", registro_id: null, tipo: "agregar", nuevo_tipo: "salida", nueva_hora: "2026-11-09T23:00:00Z", estado: "rechazada", creada_at: "2026-11-12T09:00:00Z", resuelto_at: "2026-11-12T09:00:00Z" },
  ];
  const h = armarHistorial(registros, correcciones);
  const por = Object.fromEntries(h.map((x) => [x.id, x]));
  assert.equal(h.length, 5, "los agregados rechazados no aparecen");
  assert.equal(por.r1.estado, "corregido");
  assert.equal(por.r1.hora, "2026-11-10T14:10:00Z", "gana la corrección aprobada más reciente");
  assert.equal(por.r1.horaOriginal, "2026-11-10T14:00:00Z");
  assert.equal(por.r2.estado, "anulado");
  assert.equal(por.r3.estado, "normal");
  assert.equal(por.r3.pendiente.id, "c3");
  assert.equal(por.r3.tipo, "pausa_inicio", "una corrección pendiente aún no cambia nada");
  assert.equal(por.r4.estado, "normal", "una corrección rechazada no cuenta");
  assert.equal(por.c5.estado, "agregado");
  assert.deepEqual(h.map((x) => x.id), ["c5", "r4", "r2", "r3", "r1"], "más reciente primero");
  const aprobadaConTipo = armarHistorial([registros[2]], [{ ...correcciones[3], estado: "aprobada", resuelto_at: "2026-11-12T00:00:00Z" }])[0];
  assert.equal(aprobadaConTipo.tipo, "pausa_fin");
  assert.equal(aprobadaConTipo.tipoOriginal, "pausa_inicio");
});

test("historial: agrupa por día local, el más reciente primero", () => {
  const items = [
    { hora: "2026-11-11T05:30:00Z" }, // 10 nov 23:30 en México
    { hora: "2026-11-11T15:00:00Z" },
    { hora: "2026-11-10T15:00:00Z" },
  ];
  const g = agruparPorDia(items, "America/Mexico_City");
  assert.deepEqual(g.map((x) => [x.fecha, x.items.length]), [["2026-11-11", 1], ["2026-11-10", 2]]);
});

import {
  armarKardex, diasDeRango, validarEventoKardex, resumenKardex, filtrarKardex, rutaArchivoKardex, etiquetaKardex, TIPOS_KARDEX,
} from "./logic.js";

test("kárdex: días de rango incluye ambos extremos", () => {
  assert.equal(diasDeRango("2026-11-10", "2026-11-12"), 3);
  assert.equal(diasDeRango("2026-11-10", null), 1);
  assert.equal(diasDeRango("2026-11-10", "2026-11-09"), 0);
  assert.equal(diasDeRango("", null), 0);
});

test("kárdex: valida el evento", () => {
  const ok = validarEventoKardex({ categoria: "incidencia", tipo: "permiso", fecha_inicio: "2026-11-10", fecha_fin: "2026-11-11", titulo: "  Cita  médica ", con_goce: true }, null, "2026-11-20");
  assert.deepEqual(ok.errores, {});
  assert.equal(ok.valores.titulo, "Cita médica");
  assert.equal(ok.valores.con_goce, true);
  assert.equal(ok.valores.valor_nuevo, null);
  assert.ok(validarEventoKardex({ categoria: "incidencia", tipo: "nada", fecha_inicio: "2026-11-10", titulo: "x" }, null).errores.tipo);
  assert.ok(validarEventoKardex({ categoria: "nota", tipo: "nota", fecha_inicio: "2026-11-10", titulo: "x" }, null).errores.titulo);
  assert.ok(validarEventoKardex({ categoria: "nota", tipo: "nota", fecha_inicio: "2026-11-10", fecha_fin: "2026-11-01", titulo: "Hola" }, null).errores.fecha_fin);
  assert.ok(validarEventoKardex({ categoria: "nota", tipo: "nota", fecha_inicio: "mañana", titulo: "Hola" }, null).errores.fecha);
  assert.ok(validarEventoKardex({ categoria: "nota", tipo: "nota", fecha_inicio: "2030-01-01", titulo: "Hola" }, null, "2026-11-20").errores.fecha, "no muy lejos en el futuro");
  const cambio = validarEventoKardex({ categoria: "laboral", tipo: "cambio_sueldo", fecha_inicio: "2026-11-10", titulo: "Aumento", valor_anterior: " $200 ", valor_nuevo: "$230" }, null);
  assert.equal(cambio.valores.valor_anterior, "$200");
  assert.equal(cambio.valores.valor_nuevo, "$230");
});

test("kárdex: un documento exige archivo válido", () => {
  const base = { categoria: "documento", tipo: "contrato", fecha_inicio: "2026-11-10", titulo: "Contrato indeterminado" };
  assert.ok(validarEventoKardex(base, null).errores.archivo);
  assert.ok(validarEventoKardex(base, { name: "a.exe", type: "application/x-msdownload", size: 10 }).errores.archivo);
  assert.ok(validarEventoKardex(base, { name: "a.pdf", type: "application/pdf", size: 11 * 1024 * 1024 }).errores.archivo);
  assert.deepEqual(validarEventoKardex(base, { name: "a.pdf", type: "application/pdf", size: 5000 }).errores, {});
});

test("kárdex: ruta del archivo", () => {
  assert.equal(rutaArchivoKardex("E", "P", "U", "application/pdf"), "E/P/U.pdf");
  assert.equal(rutaArchivoKardex("E", "P", "U", "image/jpeg"), "E/P/U.jpg");
  assert.equal(etiquetaKardex("nota", "acta_administrativa"), "Acta administrativa");
  assert.ok(Object.keys(TIPOS_KARDEX).length === 4);
});

test("kárdex: línea de tiempo une eventos con ingreso, baja y horarios sin duplicar", () => {
  const empleado = { fecha_ingreso: "2026-10-01", fecha_baja: "2026-11-30" };
  const eventos = [
    { id: "e1", categoria: "laboral", tipo: "alta", fecha_inicio: "2026-10-01", titulo: "Alta", creado_at: "2026-10-01T10:00:00Z" },
    { id: "e2", categoria: "incidencia", tipo: "falta", fecha_inicio: "2026-11-05", titulo: "Falta", creado_at: "2026-11-06T10:00:00Z" },
    { id: "e3", categoria: "nota", tipo: "nota", fecha_inicio: "2026-11-05", titulo: "Nota", creado_at: "2026-11-07T10:00:00Z", anulado: true, motivo_anulacion: "error" },
  ];
  const horarios = [{ id: "h1", horario_id: "H", vigencia: "[2026-10-01,2026-11-01)" }, { id: "h2", horario_id: "H2", vigencia: "[2026-11-01,)" }];
  const k = armarKardex({ empleado, eventos, horarios, nombresHorario: { H: "Matutino", H2: "Vespertino" } });
  assert.deepEqual(k.map((x) => x.id), ["auto-baja", "e3", "e2", "auto-horario-h2", "e1", "auto-horario-h1"], "el alta manual evita el alta automática; el más reciente primero");
  assert.equal(k.find((x) => x.id === "auto-horario-h2").titulo, "Horario: Vespertino");
  assert.equal(k.find((x) => x.id === "auto-baja").origen, "auto");
  assert.equal(filtrarKardex(k, "todas").some((x) => x.anulado), false, "los anulados se ocultan por defecto");
  assert.equal(filtrarKardex(k, "todas", true).some((x) => x.anulado), true);
  assert.deepEqual(filtrarKardex(k, "incidencia").map((x) => x.id), ["e2"]);
});

test("kárdex: resumen anual de incidencias", () => {
  const ev = [
    { categoria: "incidencia", tipo: "vacaciones", fecha_inicio: "2026-07-01", fecha_fin: "2026-07-05" },
    { categoria: "incidencia", tipo: "falta", fecha_inicio: "2026-03-02" },
    { categoria: "incidencia", tipo: "falta", fecha_inicio: "2026-03-09", anulado: true },
    { categoria: "incidencia", tipo: "falta", fecha_inicio: "2025-12-30" },
    { categoria: "nota", tipo: "nota", fecha_inicio: "2026-03-02" },
  ];
  const r = resumenKardex(ev, 2026);
  assert.equal(r.eventos.falta, 1);
  assert.equal(r.dias.vacaciones, 5);
  assert.equal(r.eventos.vacaciones, 1);
});

import { validarRespaldo, lotesDeFilas, nombreArchivoRespaldo, TABLAS_RESPALDO } from "./logic.js";

test("respaldo por archivo: validar el archivo", () => {
  const ok = { formato: "relojchecador-respaldo", version: 1, creado: "2026-12-11T10:00:00Z", empresa: { id: "e1", nombre: "MOBA" }, tablas: { empleados: [{ id: "a" }], registros: [{ id: "r" }, { id: "s" }] } };
  const v = validarRespaldo(ok, "e1");
  assert.equal(v.ok, true);
  assert.equal(v.conteos.registros, 2);
  assert.equal(v.conteos.sedes, 0, "las secciones que faltan cuentan 0");
  assert.match(validarRespaldo({ ...ok, formato: "otro" }, "e1").error, /no es un respaldo/);
  assert.match(validarRespaldo(null, "e1").error, /no es un respaldo/);
  assert.match(validarRespaldo({ ...ok, version: 9 }, "e1").error, /versión/);
  assert.match(validarRespaldo(ok, "e2").error, /otra empresa.*MOBA/);
  assert.match(validarRespaldo({ ...ok, tablas: { registros: "no" } }, "e1").error, /Registros de checada/);
  assert.match(validarRespaldo({ ...ok, tablas: { registros: [1] } }, "e1").error, /dañado/);
  assert.match(validarRespaldo({ ...ok, tablas: null }, "e1").error, /incompleto/);
  assert.deepEqual(TABLAS_RESPALDO.slice(0, 2), ["sedes", "geocercas"]);
  assert.ok(TABLAS_RESPALDO.indexOf("empleados") < TABLAS_RESPALDO.indexOf("registros") && TABLAS_RESPALDO.indexOf("registros") < TABLAS_RESPALDO.indexOf("correcciones"));
});

test("respaldo por archivo: lotes y nombre del archivo", () => {
  assert.deepEqual(lotesDeFilas([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(lotesDeFilas([], 2), []);
  assert.equal(nombreArchivoRespaldo("Muebles & Banquetes «MOBA»", "2026-12-11T10:00:00Z"), "respaldo_muebles-banquetes-moba_2026-12-11.json");
  assert.equal(nombreArchivoRespaldo("Café Ñandú", "2026-12-11"), "respaldo_cafe-nandu_2026-12-11.json");
  assert.equal(nombreArchivoRespaldo("***", "2026-12-11"), "respaldo_empresa_2026-12-11.json");
});

import { armarSalarios, formatearSalario, validarSalario, PERIODICIDADES_SALARIO } from "./logic.js";

test("salarios: formato y validación", () => {
  assert.match(formatearSalario(260, "diario"), /\$260\.00 diarios/);
  assert.match(formatearSalario("12500.5", "mensual"), /\$12,500\.50 mensuales/);
  assert.equal(formatearSalario("x", "diario"), "—");
  assert.deepEqual(Object.keys(PERIODICIDADES_SALARIO), ["diario", "semanal", "quincenal", "mensual"]);
  assert.equal(validarSalario({ monto: "260", periodicidad: "diario", vigente_desde: "2026-06-01" }), null);
  assert.equal(validarSalario({ monto: "$1,250.50", periodicidad: "quincenal", vigente_desde: "2026-06-01" }), null);
  assert.match(validarSalario({ monto: "", periodicidad: "diario", vigente_desde: "2026-06-01" }), /monto/);
  assert.match(validarSalario({ monto: "0", periodicidad: "diario", vigente_desde: "2026-06-01" }), /monto/);
  assert.match(validarSalario({ monto: "abc", periodicidad: "diario", vigente_desde: "2026-06-01" }), /monto/);
  assert.match(validarSalario({ monto: "99999999", periodicidad: "diario", vigente_desde: "2026-06-01" }), /demasiado grande/);
  assert.match(validarSalario({ monto: "10", periodicidad: "anual", vigente_desde: "2026-06-01" }), /cada cuánto/);
  assert.match(validarSalario({ monto: "10", periodicidad: "diario", vigente_desde: "" }), /fecha/);
});

test("salarios: vigente, futuro, anulados y variación", () => {
  const f = (id, monto, desde, extra = {}) => ({ id, monto, periodicidad: "diario", vigente_desde: desde, creado_at: `${desde}T10:00:00Z`, anulado: false, ...extra });
  const filas = [f("a", 200, "2026-01-01"), f("b", 220, "2026-05-01"), f("x", 999, "2026-06-01", { anulado: true }), f("c", 242, "2027-01-01")];
  const r = armarSalarios(filas, "2026-12-23");
  assert.deepEqual(r.map((x) => x.id), ["c", "x", "b", "a"], "más reciente primero");
  assert.equal(r.find((x) => x.id === "b").vigente, true);
  assert.equal(r.filter((x) => x.vigente).length, 1);
  assert.equal(r.find((x) => x.id === "c").futuro, true);
  assert.equal(r.find((x) => x.id === "x").vigente, false, "un anulado nunca es el vigente");
  assert.equal(r.find((x) => x.id === "b").variacion, 10);
  assert.equal(r.find((x) => x.id === "c").variacion, 10, "el anulado no cuenta como salario anterior");
  assert.equal(r.find((x) => x.id === "a").variacion, null);
  const mixto = armarSalarios([f("a", 200, "2026-01-01"), { ...f("b", 6000, "2026-05-01"), periodicidad: "mensual" }], "2026-12-23");
  assert.equal(mixto.find((x) => x.id === "b").variacion, null, "no se compara diario contra mensual");
  assert.equal(armarSalarios([], "2026-12-23").length, 0);
  assert.equal(armarSalarios([f("c", 242, "2027-01-01")], "2026-12-23")[0].vigente, false, "si solo hay futuros, aún no hay vigente");
});

import {
  diasDeVacacionesLFT, aniosDeServicio, diasLaborablesDeRango, saldoVacaciones, validarSolicitudVacaciones,
  estadoExpediente, DOCUMENTOS_REQUERIBLES,
} from "./logic.js";

test("vacaciones: tabla de la LFT (art. 76) y antigüedad", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(diasDeVacacionesLFT), [12, 14, 16, 18, 20]);
  assert.deepEqual([6, 10, 11, 15, 16, 20, 21, 31].map(diasDeVacacionesLFT), [22, 22, 24, 24, 26, 26, 28, 32]);
  assert.equal(diasDeVacacionesLFT(0), 0);
  assert.equal(aniosDeServicio("2020-03-01", "2026-12-23"), 6);
  assert.equal(aniosDeServicio("2020-03-01", "2027-02-28"), 6, "aún no cumple el año");
  assert.equal(aniosDeServicio("2020-03-01", "2027-03-01"), 7, "el día del aniversario ya cuenta");
  assert.equal(aniosDeServicio("2026-06-01", "2026-12-23"), 0);
  assert.equal(aniosDeServicio(null, "2026-12-23"), 0);
  assert.equal(aniosDeServicio("2027-01-01", "2026-12-23"), 0, "ingreso futuro");
});

test("vacaciones: saldo = lo que le toca por años cumplidos menos lo aprobado", () => {
  const s = (estado, dias) => ({ estado, dias });
  const r = saldoVacaciones({ fecha_ingreso: "2020-03-01", hoy: "2026-12-23", solicitudes: [s("aprobada", 10), s("aprobada", 5), s("pendiente", 3), s("rechazada", 9), s("cancelada", 4)] });
  assert.equal(r.anios, 6);
  assert.equal(r.derecho, 12 + 14 + 16 + 18 + 20 + 22);
  assert.equal(r.aprobados, 15);
  assert.equal(r.pendientes, 3);
  assert.equal(r.disponible, 102 - 15);
  assert.equal(r.diasDelProximoAnio, 22);
  assert.equal(r.proximoAniversario, "2027-03-01");
  const nuevo = saldoVacaciones({ fecha_ingreso: "2026-06-01", hoy: "2026-12-23", solicitudes: [] });
  assert.equal(nuevo.derecho, 0); assert.equal(nuevo.disponible, 0); assert.equal(nuevo.diasDelProximoAnio, 12); assert.equal(nuevo.proximoAniversario, "2027-06-01");
  assert.equal(saldoVacaciones({ fecha_ingreso: null, hoy: "2026-12-23" }).sinFecha, true);
});

test("vacaciones: días laborables y validación de la solicitud", () => {
  assert.equal(diasLaborablesDeRango("2027-03-01", "2027-03-07"), 6, "lunes a domingo: sin el domingo");
  assert.equal(diasLaborablesDeRango("2027-03-07", "2027-03-07"), 0, "un domingo solo");
  assert.equal(diasLaborablesDeRango("2027-03-05", "2027-03-01"), 0);
  assert.equal(validarSolicitudVacaciones({ inicio: "2027-03-01", fin: "2027-03-05", dias: "5" }), null);
  assert.match(validarSolicitudVacaciones({ inicio: "", fin: "2027-03-05", dias: 1 }), /empieza/);
  assert.match(validarSolicitudVacaciones({ inicio: "2027-03-05", fin: "2027-03-01", dias: 1 }), /anterior/);
  assert.match(validarSolicitudVacaciones({ inicio: "2027-03-01", fin: "2027-03-05", dias: "0" }), /al menos 1/);
  assert.match(validarSolicitudVacaciones({ inicio: "2027-03-01", fin: "2027-03-05", dias: "6" }), /5 días naturales/);
});

test("expediente: faltantes, vencidos y por vencer", () => {
  const d = (id, tipo, ini, venc = null, extra = {}) => ({ id, categoria: "documento", tipo, titulo: tipo, fecha_inicio: ini, fecha_vencimiento: venc, creado_at: `${ini}T10:00:00Z`, anulado: false, ...extra });
  const hoy = "2026-12-23";
  const r = estadoExpediente({
    requeridos: ["contrato", "curp", "rfc", "nss"], hoy,
    eventos: [d("1", "contrato", "2026-01-10", "2026-12-31"), d("2", "curp", "2026-01-10"), d("3", "nss", "2026-01-10", null, { anulado: true }),
      d("4", "certificado_medico", "2026-01-10", "2026-12-01"), d("5", "identificacion", "2026-01-10", "2027-06-01")],
  });
  assert.deepEqual(r.faltan, ["rfc", "nss"], "un documento anulado no cuenta");
  assert.deepEqual(r.porVencer.map((x) => [x.tipo, x.dias]), [["contrato", 8]]);
  assert.deepEqual(r.vencidos.map((x) => [x.tipo, x.dias]), [["certificado_medico", -22]], "también avisa de los no requeridos");
  assert.equal(r.completo, false);
  // Un documento nuevo reemplaza al viejo vencido.
  const r2 = estadoExpediente({ requeridos: ["contrato"], hoy, eventos: [d("1", "contrato", "2025-01-01", "2025-12-31"), d("2", "contrato", "2026-12-01", "2028-01-01")] });
  assert.deepEqual(r2.vencidos, []); assert.deepEqual(r2.porVencer, []); assert.equal(r2.completo, true);
  assert.equal(estadoExpediente({ requeridos: [], hoy, eventos: [] }).completo, true);
  assert.equal(estadoExpediente({ requeridos: ["contrato"], hoy, eventos: [d("1", "contrato", "2026-01-01", "2027-01-22")], avisoDias: 30 }).porVencer.length, 1, "30 días exactos entra al aviso");
  assert.equal(estadoExpediente({ requeridos: ["contrato"], hoy, eventos: [d("1", "contrato", "2026-01-01", "2026-12-23")] }).porVencer[0].dias, 0, "vence hoy: aún vigente");
  assert.deepEqual(Object.keys(DOCUMENTOS_REQUERIBLES), ["contrato", "identificacion", "curp", "rfc", "nss", "comprobante_domicilio", "certificado_medico"]);
});

test("kárdex: la fecha de vencimiento solo aplica a documentos", () => {
  const archivo = { type: "application/pdf", size: 1000 };
  const base = { categoria: "documento", tipo: "contrato", fecha_inicio: "2026-12-01", titulo: "Contrato", fecha_vencimiento: "2027-06-30" };
  assert.equal(validarEventoKardex(base, archivo, "2026-12-23").valores.fecha_vencimiento, "2027-06-30");
  assert.match(validarEventoKardex({ ...base, fecha_vencimiento: "2026-11-30" }, archivo, "2026-12-23").errores.fecha_vencimiento, /anterior/);
  assert.match(validarEventoKardex({ ...base, fecha_vencimiento: "mañana" }, archivo, "2026-12-23").errores.fecha_vencimiento, /válida/);
  assert.equal(validarEventoKardex({ ...base, fecha_vencimiento: "" }, archivo, "2026-12-23").valores.fecha_vencimiento, null);
  assert.equal(validarEventoKardex({ categoria: "nota", tipo: "nota", fecha_inicio: "2026-12-01", titulo: "Hola", fecha_vencimiento: "2027-01-01" }, null, "2026-12-23").valores.fecha_vencimiento, null, "una nota ignora el vencimiento");
});
