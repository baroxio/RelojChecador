// Interfaz del panel. Todo texto que viene de la base se inserta con textContent (nunca innerHTML),
// y el único innerHTML es el de los iconos, que son constantes de este archivo.
import {
  ETIQUETAS_TIPO, ORDEN_GRUPOS, agruparPorDia, armarHistorial, TIPO_CORTO, TITULO_GRUPO, aUTCdesdeLocal, contarGrupos, enlaceMapa,
  enlaceMensajeEmpleado, etiquetaSenal, fechaLocal, formatearDistancia, formatearDuracion,
  formatearTelefono, horaLocal, iniciales, normalizarTelefonoMx, resumenDelDia,
  DESCRIPCION_ROL, rolesAsignables, puedeGestionarRol,
  PERIODOS, ETIQUETA_ESTADO_DIA, ENCABEZADOS_CSV_RESUMEN, ENCABEZADOS_CSV_DETALLE, aCSV, errorDePeriodo, filasCSVDetalle, filasCSVResumen, formatearHoras, periodoPredefinido, reporteAsistencia, sumarDias, totalesGenerales,
  CATEGORIAS_KARDEX, TIPOS_KARDEX, TIPOS_CON_CAMBIO, armarKardex, diasDeRango, etiquetaKardex, filtrarKardex, resumenKardex, rutaArchivoKardex, validarEventoKardex,
  NOMBRES_DIA, ZONAS_HORARIAS_MX, diferenciasEmpleado, validarDatosEmpleado, errorDeGeocerca, errorDeHorario, parsearCoordenadas, parsearVigencia, planearCambioHorario, resumenHorario,
  ETIQUETA_ESTADO_VACACIONES, DOCUMENTOS_REQUERIBLES, estadoExpediente, saldoVacaciones, diasLaborablesDeRango, validarSolicitudVacaciones,
  PERIODICIDADES_SALARIO, armarSalarios, formatearSalario, validarSalario,
  FORMATO_RESPALDO, VERSION_RESPALDO, TABLAS_RESPALDO, ETIQUETA_TABLA_RESPALDO, lotesDeFilas, nombreArchivoRespaldo, validarRespaldo,
} from "./logic.js";
import { crearXlsx } from "./xlsx.js";

const SVG = (d, relleno = false) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="${relleno ? "currentColor" : "none"}" stroke="${relleno ? "none" : "currentColor"}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;

const ICONOS = {
  hoy: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  equipo: SVG('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.6c2.4.2 4 1.9 4 4.4"/>'),
  historial: SVG('<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>'),
  correcciones: SVG('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/><path d="M14 7l3 3"/>'),
  reportes: SVG('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
  mas: SVG('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>', true),
  agregar: SVG('<path d="M12 5v14M5 12h14"/>'),
  copiar: SVG('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>'),
  enviar: SVG('<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>'),
  camara: SVG('<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  mapa: SVG('<path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  flecha: SVG('<path d="M6 9l6 6 6-6"/>'),
  refrescar: SVG('<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>'),
  administrar: SVG('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  usuario: SVG('<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>'),
  salir: SVG('<path d="M10 4H5v16h5"/><path d="M15 8l4 4-4 4M19 12H9"/>'),
};

function icono(nombre) {
  const t = document.createElement("template");
  t.innerHTML = ICONOS[nombre];
  return t.content.firstChild;
}

function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const c of hijos.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

const CANALES = { whatsapp: "WhatsApp", web: "Web", app: "App", kiosco: "Kiosco", manual: "Registro manual" };
const ROLES = { dueno: "Dueño", admin: "Administrador", supervisor: "Supervisor", consulta: "Consulta" };
const ETIQUETA_ESTADO = { invitado: "Invitado", activo: "Activo", baja: "Baja" };

export function iniciarApp({ sb, url, key, raiz, avisos }) {
  const estado = { sesion: null, miembro: null, empresa: null, membresias: [], plataforma: false, sedes: [], sedeFiltro: "todas", ruta: 0, pendientes: 0 };
  let temporizador = null;

  // ---------- Utilidades ----------
  const q = async (promesa) => {
    const { data, error } = await promesa;
    if (error) throw error;
    return data;
  };
  const tzPorSede = () => Object.fromEntries(estado.sedes.map((s) => [s.id, s.zona_horaria]));
  const nombreSede = (id) => estado.sedes.find((s) => s.id === id)?.nombre ?? "";
  const puedeAdministrar = () => ["dueno", "admin"].includes(estado.miembro?.rol);
  const eid = () => estado.miembro.empresa_id;
  const puedeResolver = () => ["dueno", "admin", "supervisor"].includes(estado.miembro?.rol);

  function nombreUsuario() {
    const m = estado.sesion?.user?.user_metadata ?? {};
    const dado = m.nombre || m.full_name || m.name;
    if (dado) return String(dado).trim();
    // Sin nombre guardado: se arma uno legible con la parte del correo antes de la @.
    const base = (estado.sesion?.user?.email ?? "").split("@")[0] || "Usuario";
    return base.replace(/[._-]+/g, " ").replace(/(^|\s)(\p{L})/gu, (_, e, c) => e + c.toUpperCase());
  }
  const esErrorDeRed = (err) => !navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(String(err?.message ?? err ?? ""));
  function guardarCache(clave, datos) {
    try { localStorage.setItem(clave, JSON.stringify({ guardado: Date.now(), datos })); } catch { /* sin almacenamiento: no pasa nada */ }
  }
  function leerCache(clave) {
    try { return JSON.parse(localStorage.getItem(clave) ?? "null"); } catch { return null; }
  }
  function borrarCaches() {
    try { Object.keys(localStorage).filter((k) => k.startsWith("rc:")).forEach((k) => localStorage.removeItem(k)); } catch { /* nada */ }
  }

  function avisar(texto, tipo = "ok") {
    if (!avisos) return;
    const el = h("div", { class: `aviso-flotante${tipo === "error" ? " aviso-flotante--error" : ""}` }, texto);
    avisos.append(el);
    setTimeout(() => el.remove(), 4500);
  }

  function mensajeDeError(err) {
    const m = String(err?.message ?? err ?? "");
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sin conexión. Revisa tu internet e intenta de nuevo.";
    if (err?.code === "23505") return "Ya existe un registro igual (por ejemplo, ese teléfono en tu empresa).";
    if (err?.code === "42501" || /row-level security|permission denied/i.test(m)) return "No tienes permiso para hacer esto.";
    return m || "Algo salió mal. Intenta de nuevo.";
  }

  function esqueletos(n = 4) {
    return h("ul", { class: "lista", "aria-hidden": "true" }, Array.from({ length: n }, () => h("li", { class: "esqueleto" })));
  }

  function bloqueError(err, reintentar) {
    return h("div", { class: "vacio" },
      h("div", { class: "aviso-bloque aviso-bloque--error" }, mensajeDeError(err)),
      reintentar && h("button", { class: "boton boton--secundario", type: "button", onclick: reintentar }, "Reintentar"));
  }

  const fechaLarga = (fecha, tz) =>
    new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(fecha);
  const fechaCorta = (fecha, tz) =>
    new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(fecha).replace(".", "");

  function sello(tipo, hora, { retardo = false, corregido = false, vacio = false } = {}) {
    return h("span", { class: `sello sello--${tipo}${retardo ? " sello--retardo" : ""}${corregido ? " sello--corregido" : ""}${vacio ? " sello--vacio" : ""}`, "aria-label": vacio ? "Sin registro" : null },
      h("span", { class: "sello__tipo" }, TIPO_CORTO[tipo] ?? tipo),
      h("span", { class: "sello__hora" }, hora));
  }

  // ---------- Pantallas de acceso ----------
  function pantallaSinConfigurar() {
    raiz.replaceChildren(h("div", { class: "acceso" }, h("div", { class: "acceso__caja" },
      h("h1", {}, "Falta configurar el panel"),
      h("p", {}, "Pega la clave publicable de Supabase en docs/panel/config.js y vuelve a publicar. Es la clave pública (no la secreta)."))));
  }

  function pantallaAcceso(mensaje) {
    const correo = h("input", { class: "entrada", id: "correo", type: "email", autocomplete: "username", required: true, inputmode: "email" });
    const clave = h("input", { class: "entrada", id: "clave", type: "password", autocomplete: "current-password", required: true });
    const error = h("div", { class: "aviso-bloque aviso-bloque--error", role: "alert", hidden: !mensaje }, mensaje ?? "");
    const boton = h("button", { class: "boton boton--primario boton--ancho", type: "submit" }, "Entrar");
    const form = h("form", { class: "acceso__caja", novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        error.hidden = true;
        if (!correo.value.trim() || !clave.value) { error.textContent = "Escribe tu correo y tu contraseña."; error.hidden = false; return; }
        boton.setAttribute("aria-busy", "true"); boton.disabled = true;
        const { error: err } = await sb.auth.signInWithPassword({ email: correo.value.trim(), password: clave.value });
        boton.removeAttribute("aria-busy"); boton.disabled = false;
        if (err) { error.textContent = "Correo o contraseña incorrectos."; error.hidden = false; clave.value = ""; clave.focus(); return; }
        await arrancarConSesion();
      } },
      h("div", { class: "marca" }, icono("hoy"), "RelojChecador"),
      h("div", {}, h("h1", {}, "Entrar al panel"), h("p", {}, "Usa el correo con el que te dieron acceso.")),
      error,
      h("div", { class: "campo" }, h("label", { for: "correo" }, "Correo"), correo),
      h("div", { class: "campo" }, h("label", { for: "clave" }, "Contraseña"), clave),
      boton);
    raiz.replaceChildren(h("div", { class: "acceso" }, form));
    correo.focus();
  }

  function pantallaSinAcceso(correoUsuario) {
    raiz.replaceChildren(h("div", { class: "acceso" }, h("div", { class: "acceso__caja" },
      h("h1", {}, "Tu usuario no tiene empresa asignada"),
      h("p", {}, `Entraste como ${correoUsuario}, pero todavía no te agregan a ninguna empresa. Pide al dueño que te dé acceso.`),
      h("button", { class: "boton boton--secundario", type: "button", onclick: cerrarSesion }, "Cerrar sesión"))));
  }

  function formularioClave({ alListo, boton = "Guardar contraseña" }) {
    const nueva = h("input", { class: "entrada", id: "cl-nueva", type: "password", autocomplete: "new-password", required: true });
    const repetir = h("input", { class: "entrada", id: "cl-rep", type: "password", autocomplete: "new-password", required: true });
    const error = h("div", { class: "error-campo", role: "alert", hidden: true });
    const guardar = h("button", { class: "boton boton--primario", type: "submit" }, boton);
    return h("form", { class: "formulario", novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault(); error.hidden = true;
        const falla = (t) => { error.textContent = t; error.hidden = false; };
        if (nueva.value.length < 8) return falla("Usa al menos 8 caracteres.");
        if (nueva.value !== repetir.value) return falla("Las contraseñas no coinciden.");
        guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
        try {
          const { error: err } = await sb.auth.updateUser({ password: nueva.value, data: { debe_cambiar_clave: false } });
          if (err) return falla(/different/i.test(err.message) ? "Elige una contraseña distinta a la actual." : /weak|short|least/i.test(err.message) ? "Esa contraseña es muy débil. Prueba con otra más larga." : mensajeDeError(err));
          nueva.value = repetir.value = "";
          await alListo();
        } finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
      } },
      h("div", { class: "campo" }, h("label", { for: "cl-nueva" }, "Contraseña nueva"), nueva, h("small", {}, "Al menos 8 caracteres.")),
      h("div", { class: "campo" }, h("label", { for: "cl-rep" }, "Repite la contraseña"), repetir),
      error, guardar);
  }

  function pantallaCambiarClave() {
    raiz.replaceChildren(h("div", { class: "acceso" }, h("div", { class: "acceso__caja" },
      h("div", { class: "marca" }, icono("hoy"), "RelojChecador"),
      h("div", {}, h("h1", {}, "Elige tu contraseña"), h("p", {}, "Entraste con una contraseña temporal. Crea una propia para continuar.")),
      formularioClave({ alListo: async () => { await sb.auth.refreshSession?.(); await arrancarConSesion(); } }),
      h("button", { class: "boton boton--secundario", type: "button", onclick: cerrarSesion }, "Cerrar sesión"))));
  }

  async function cerrarSesion() {
    clearInterval(temporizador);
    borrarCaches();
    await sb.auth.signOut();
    estado.sesion = null; estado.miembro = null;
    pantallaAcceso();
  }

  // ---------- Carga del perfil y estructura ----------
  async function arrancarConSesion() {
    const { data } = await sb.auth.getSession();
    estado.sesion = data?.session ?? null;
    if (!estado.sesion) return pantallaAcceso();
    raiz.replaceChildren(h("div", { class: "acceso" }, h("div", { class: "acceso__caja" }, h("p", {}, "Cargando tu empresa…"))));
    try {
      const uid = estado.sesion.user.id;
      const [miembros, plat] = await Promise.all([
        q(sb.from("miembros").select("id,empresa_id,rol").eq("user_id", uid).eq("activo", true)),
        q(sb.from("plataforma_admins").select("user_id").eq("user_id", uid)),
      ]);
      estado.plataforma = plat.length > 0;
      if (!miembros.length && !estado.plataforma) return pantallaSinAcceso(estado.sesion.user.email);
      const empresas = miembros.length ? await q(sb.from("empresas").select("id,nombre").in("id", miembros.map((m) => m.empresa_id))) : [];
      estado.membresias = miembros.map((m) => ({ ...m, empresa: empresas.find((e) => e.id === m.empresa_id)?.nombre ?? "Empresa" }));
      let guardada = null;
      try { guardada = localStorage.getItem("rc:empresa"); } catch { /* sin almacenamiento */ }
      estado.miembro = estado.membresias.find((m) => m.empresa_id === guardada) ?? estado.membresias[0] ?? null;
      estado.empresa = estado.miembro ? { id: estado.miembro.empresa_id, nombre: estado.miembro.empresa } : null;
      estado.sedes = estado.miembro
        ? (await q(sb.from("sedes").select("id,nombre,zona_horaria,activa").eq("empresa_id", estado.miembro.empresa_id).order("nombre"))).filter((x) => x.activa)
        : [];
      estado.sedeFiltro = "todas";
    } catch (err) {
      raiz.replaceChildren(h("div", { class: "acceso" }, h("div", { class: "acceso__caja" }, bloqueError(err, arrancarConSesion))));
      return;
    }
    if (estado.sesion.user.user_metadata?.debe_cambiar_clave) return pantallaCambiarClave();
    construirEstructura();
    await actualizarPendientes();
    rutear();
  }

  function construirEstructura() {
    const enlaces = [];
    if (estado.miembro) enlaces.push(["hoy", "Hoy", "#/hoy"], ["equipo", "Equipo", "#/equipo"], ["historial", "Historial", "#/historial"], ["correcciones", "Correcciones", "#/correcciones"], ["reportes", "Reportes", "#/reportes"]);
    if (puedeAdministrar() || estado.plataforma) enlaces.push(["administrar", "Administrar", "#/administrar"]);
    enlaces.push(["usuario", "Cuenta", "#/cuenta"]);
    const nav = h("nav", { class: "nav", "aria-label": "Principal" }, enlaces.map(([id, texto, href]) =>
      h("a", { href, "data-ruta": id === "usuario" ? "cuenta" : id }, icono(id), h("span", {}, texto),
        id === "correcciones" && h("span", { class: "nav__aviso", id: "aviso-correcciones", hidden: true }))));
    const nombre = nombreUsuario();
    raiz.replaceChildren(h("div", { class: "app" },
      h("header", { class: "barra" },
        h("div", { class: "marca" }, icono("hoy"), "RelojChecador"),
        h("div", { class: "barra__usuario" },
          h("span", { class: "avatar avatar--barra", "aria-hidden": "true" }, iniciales(nombre)),
          h("div", { class: "barra__textos" },
            h("div", { class: "barra__nombre" }, nombre),
            h("div", { class: "barra__empresa" }, estado.miembro ? `${estado.empresa?.nombre ?? ""} · ${ROLES[estado.miembro.rol] ?? ""}` : "Administrador de la plataforma")))),
      nav,
      h("div", { class: "franja", id: "franja", role: "status", hidden: true }),
      h("main", { class: "contenido", id: "contenido", tabindex: "-1" })));
    pintarFranja();
  }

  // Aviso fijo sobre el menú: sin conexión, o hay una versión nueva de la aplicación.
  function pintarFranja() {
    const franja = document.getElementById("franja");
    if (!franja) return;
    const RC = window.RC;
    const partes = [];
    if (!navigator.onLine) partes.push(h("span", {}, "Sin conexión. Verás lo último que cargaste; los cambios no se pueden guardar."));
    if (RC?.hayActualizacion) {
      partes.push(h("span", {}, "Hay una versión nueva de la aplicación."),
        h("button", { class: "boton boton--chico boton--secundario", type: "button", onclick: () => RC.aplicarActualizacion() }, "Actualizar ahora"));
    }
    franja.replaceChildren(...partes);
    franja.hidden = partes.length === 0;
  }
  window.addEventListener("online", pintarFranja);
  window.addEventListener("offline", pintarFranja);
  window.addEventListener("rc:estado", pintarFranja);

  async function actualizarPendientes() {
    if (!estado.miembro || !puedeResolver()) return;
    try {
      const { count } = await sb.from("correcciones").select("id", { count: "exact", head: true }).eq("empresa_id", eid()).eq("estado", "pendiente");
      estado.pendientes = count ?? 0;
    } catch { estado.pendientes = 0; }
    const el = document.getElementById("aviso-correcciones");
    if (el) { el.hidden = !estado.pendientes; el.textContent = String(estado.pendientes); }
  }

  // ---------- Rutas ----------
  const RUTAS = { hoy: vistaHoy, equipo: vistaEquipo, historial: vistaHistorial, kardex: vistaKardex, sueldo: vistaSueldo, vacaciones: vistaVacaciones, expedientes: vistaExpedientes, correcciones: vistaCorrecciones, reportes: vistaReportes, administrar: vistaAdministrar, cuenta: vistaCuenta, mas: vistaCuenta };

  function rutear() {
    clearInterval(temporizador);
    if (!estado.sesion || !estado.miembro) return;
    const [camino, consulta] = (location.hash || "#/hoy").replace(/^#\//, "").split("?");
    let nombre = RUTAS[camino] ? (camino === "mas" ? "cuenta" : camino) : "hoy";
    if (!estado.miembro && !["administrar", "cuenta"].includes(nombre)) nombre = "administrar";
    if (nombre === "sueldo" && !puedeAdministrar()) nombre = "hoy";
    if (["vacaciones", "expedientes"].includes(nombre) && !puedeResolver()) nombre = "hoy";
    if (nombre === "administrar" && !(puedeAdministrar() || estado.plataforma)) nombre = estado.miembro ? "hoy" : "cuenta";
    const parametros = new URLSearchParams(consulta ?? "");
    estado.ruta += 1;
    const miRuta = estado.ruta;
    document.querySelectorAll(".nav a").forEach((a) => {
      if (a.dataset.ruta === (["kardex", "sueldo", "vacaciones", "expedientes"].includes(nombre) ? "historial" : nombre)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const cont = document.getElementById("contenido");
    if (!cont) return; // la pantalla actual no tiene contenido (por ejemplo, el cambio de contraseña)
    document.title = `${nombre[0].toUpperCase()}${nombre.slice(1)} | RelojChecador`;
    RUTAS[nombre](cont, { vigente: () => estado.ruta === miRuta, parametros });
    window.scrollTo?.(0, 0);
  }

  // ---------- Reportes ----------
  async function todasLasFilas(construir) {
    // Supabase entrega como máximo 1000 filas por consulta: se pide por páginas.
    const TAM = 1000;
    const filas = [];
    for (let i = 0; ; i += TAM) {
      const pagina = await q(construir().range(i, i + TAM - 1));
      filas.push(...pagina);
      if (pagina.length < TAM) return filas;
    }
  }

  function descargarArchivo(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = h("a", { href: url, download: nombre });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const fechaDeReporte = (fecha) =>
    new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`)).replace(".", "");

  const CHIP_ESTADO = { asistio: "chip--ok", retardo: "chip--aviso", falta: "chip--rojo", incompleto: "chip--aviso", descanso_trabajado: "chip--ok" };

  async function vistaReportes(cont, ctx) {
    const tzBase = estado.sedes[0]?.zona_horaria ?? "America/Mexico_City";
    const hoy = fechaLocal(new Date(), tzBase);
    estado.reporte ??= { periodo: "semana", ...periodoPredefinido("semana", hoy) };
    const sel = estado.reporte;

    const periodo = h("select", { class: "entrada", id: "rep-periodo", onchange: (e) => {
      sel.periodo = e.target.value;
      const p = periodoPredefinido(sel.periodo, hoy);
      if (p) { sel.desde = p.desde; sel.hasta = p.hasta; }
      pintarControles();
      cargar();
    } }, PERIODOS.map(([v, t]) => h("option", { value: v, selected: sel.periodo === v }, t)));
    const desde = h("input", { class: "entrada", type: "date", id: "rep-desde", max: hoy, onchange: (e) => { sel.desde = e.target.value; cargar(); } });
    const hasta = h("input", { class: "entrada", type: "date", id: "rep-hasta", max: hoy, onchange: (e) => { sel.hasta = e.target.value; cargar(); } });
    const fechas = h("div", { class: "cuadricula cuadricula--dos", hidden: true },
      h("div", { class: "campo" }, h("label", { for: "rep-desde" }, "Desde"), desde),
      h("div", { class: "campo" }, h("label", { for: "rep-hasta" }, "Hasta"), hasta));
    const sede = estado.sedes.length > 1
      ? h("select", { class: "entrada", "aria-label": "Sede", onchange: (e) => { estado.sedeFiltro = e.target.value; cargar(); } },
          h("option", { value: "todas" }, "Todas las sedes"),
          estado.sedes.map((s) => h("option", { value: s.id, selected: estado.sedeFiltro === s.id }, s.nombre)))
      : null;
    const zona = h("div", {});
    function pintarControles() {
      fechas.hidden = sel.periodo !== "personalizado";
      desde.value = sel.desde ?? ""; hasta.value = sel.hasta ?? "";
    }
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Reportes"), h("p", {}, "Asistencia, retardos, faltas y horas por periodo"))),
      h("div", { class: "formulario filtros" },
        h("div", { class: "campo" }, h("label", { for: "rep-periodo" }, "Periodo"), periodo),
        fechas, sede),
      zona);
    pintarControles();

    let reporte = null;
    async function cargar() {
      const problema = errorDePeriodo(sel.desde, sel.hasta);
      if (problema) { zona.replaceChildren(h("div", { class: "aviso-bloque aviso-bloque--error", role: "alert" }, problema)); return; }
      zona.replaceChildren(esqueletos(5));
      try {
        // Margen de un día por lado: una jornada nocturna o la diferencia de zona horaria puede cruzar la medianoche.
        const desdeUTC = aUTCdesdeLocal(sumarDias(sel.desde, -1), "00:00", tzBase).toISOString();
        const hastaUTC = aUTCdesdeLocal(sumarDias(sel.hasta, 2), "00:00", tzBase).toISOString();
        const [empleados, registros, horarios, horarioDias, empleadoHorarios] = await Promise.all([
          q(sb.from("empleados").select("id,nombre,estado,sede_id,num_empleado,fecha_ingreso,fecha_baja,creado_at").eq("empresa_id", eid()).order("nombre")),
          todasLasFilas(() => sb.from("registros_efectivos")
            .select("origen,fuente_id,empleado_id,sede_id,tipo,hora_efectiva,senales,corregido")
            .eq("empresa_id", eid()).gte("hora_efectiva", desdeUTC).lt("hora_efectiva", hastaUTC)
            .order("hora_efectiva").order("fuente_id")),
          q(sb.from("horarios").select("id,tolerancia_retardo_min").eq("empresa_id", eid())),
          q(sb.from("horario_dias").select("horario_id,dia_semana,hora_entrada")),
          q(sb.from("empleado_horarios").select("empleado_id,horario_id,vigencia").eq("empresa_id", eid())),
        ]);
        if (!ctx.vigente()) return;
        const filtrados = empleados.filter((e) => estado.sedeFiltro === "todas" || e.sede_id === estado.sedeFiltro);
        reporte = reporteAsistencia({
          empleados: filtrados, registros, desde: sel.desde, hasta: sel.hasta, ahora: new Date(),
          tzPorSede: tzPorSede(), datos: { horarios, horarioDias, empleadoHorarios },
        });
        mostrar();
      } catch (err) {
        if (ctx.vigente()) zona.replaceChildren(bloqueError(err, cargar));
      }
    }

    function exportar(cual) {
      const sufijo = `${sel.desde}_a_${sel.hasta}`;
      const empresa = (estado.empresa?.nombre ?? "empresa").normalize("NFD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
      if (cual === "resumen") descargarArchivo(`asistencia_${empresa}_${sufijo}.csv`, aCSV(ENCABEZADOS_CSV_RESUMEN, filasCSVResumen(reporte, nombreSede)), "text/csv;charset=utf-8");
      else descargarArchivo(`asistencia_detalle_${empresa}_${sufijo}.csv`, aCSV(ENCABEZADOS_CSV_DETALLE, filasCSVDetalle(reporte, nombreSede)), "text/csv;charset=utf-8");
    }

    // Las mismas filas del CSV sirven para Excel y PDF: una sola fuente de cifras.
    function tablasDelReporte() {
      const aTabla = (nombre, encabezados, filas, numericas, anchos) => ({
        nombre,
        columnas: encabezados.map((t, i) => [t, numericas.includes(i) ? "numero" : "texto", anchos[i]]),
        filas: filas.map((fila) => fila.map((v, i) => (numericas.includes(i) && /^\d+(\.\d+)?$/.test(String(v)) ? Number(v) : v))),
      });
      return {
        resumen: aTabla("Resumen", ENCABEZADOS_CSV_RESUMEN, filasCSVResumen(reporte, nombreSede), [3, 4, 5, 6, 7, 8, 9], [12, 28, 20, 12, 8, 10, 12, 12, 12, 12]),
        detalle: aTabla("Detalle", ENCABEZADOS_CSV_DETALLE, filasCSVDetalle(reporte, nombreSede), [7, 8], [12, 12, 28, 20, 18, 9, 9, 12, 12, 12, 40]),
      };
    }

    function nombreBase() {
      const empresa = (estado.empresa?.nombre ?? "empresa").normalize("NFD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
      return `asistencia_${empresa}_${sel.desde}_a_${sel.hasta}`;
    }

    function exportarExcel() {
      const t = tablasDelReporte();
      descargarArchivo(`${nombreBase()}.xlsx`, crearXlsx([t.resumen, t.detalle]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }

    // PDF: se arma una hoja solo para imprimir y se abre el diálogo del dispositivo ("Guardar como PDF").
    function guardarPdf() {
      const t = tablasDelReporte();
      const tabla = (x) => h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, x.columnas.map(([titulo]) => h("th", { scope: "col" }, titulo)))),
        h("tbody", {}, x.filas.map((fila) => h("tr", {}, fila.map((v) => h("td", {}, v ?? ""))))));
      document.getElementById("impresion")?.remove();
      const hoja = h("section", { id: "impresion" },
        h("h1", {}, "Reporte de asistencia"),
        h("p", {}, `${estado.empresa?.nombre ?? ""} · ${estado.sedeFiltro === "todas" ? "Todas las sedes" : nombreSede(estado.sedeFiltro)}`),
        h("p", {}, `Periodo: ${sel.desde.split("-").reverse().join("/")} al ${sel.hasta.split("-").reverse().join("/")}`),
        h("h2", {}, "Resumen por empleado"), tabla(t.resumen),
        h("h2", {}, "Detalle por día"), tabla(t.detalle));
      document.body.append(hoja);
      const tituloAnterior = document.title;
      document.title = nombreBase();
      window.addEventListener("afterprint", () => { hoja.remove(); document.title = tituloAnterior; }, { once: true });
      window.print();
    }

    function metrica(valor, texto, alerta = false) {
      return h("div", { class: `metrica${alerta && valor ? " metrica--alerta" : ""}` }, h("div", { class: "metrica__valor" }, String(valor)), h("div", { class: "metrica__texto" }, texto));
    }

    function mostrar() {
      if (!reporte.filas.length) {
        zona.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "No hay empleados para este periodo"),
          h("p", {}, "Cuando haya empleados activos o registros en estas fechas, el reporte aparece aquí.")));
        return;
      }
      const t = totalesGenerales(reporte.filas);
      const incompletoHoy = reporte.fechas.includes(hoy) || sel.hasta >= hoy;
      // replaceChildren convierte lo que no es un nodo en texto ("false"): solo se pasan nodos.
      zona.replaceChildren(...[
        h("div", { class: "metricas" },
          metrica(t.empleados, "Empleados"), metrica(t.faltas, "Faltas", true), metrica(t.retardos, "Retardos", true),
          metrica(formatearHoras(t.minutos), "Horas trabajadas")),
        t.sinSalida > 0 && h("div", { class: "aviso-bloque", style: "margin-bottom:.75rem" },
          `${t.sinSalida} ${t.sinSalida === 1 ? "día quedó" : "días quedaron"} sin salida registrada: sus horas no se suman hasta que se corrija.`),
        h("div", { class: "cabecera__acciones", style: "margin-bottom:.75rem; flex-wrap:wrap" },
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => exportar("resumen") }, "Descargar resumen (CSV)"),
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => exportar("detalle") }, "Descargar detalle por día (CSV)"),
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: exportarExcel }, "Descargar Excel"),
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: guardarPdf }, "Guardar PDF")),
        h("ul", { class: "lista" }, reporte.filas.map(filaReporte)),
        h("p", { class: "nota", style: "margin-top:.75rem" },
          `Del ${fechaDeReporte(sel.desde)} al ${fechaDeReporte(sel.hasta)}. Las horas descuentan las pausas y usan las correcciones aprobadas. ` +
          (incompletoHoy ? "El día de hoy cuenta como falta una hora después de la entrada esperada. " : "") +
          "Sin horario asignado no se pueden calcular faltas ni retardos."),
      ].filter(Boolean));
    }

    function filaReporte(f) {
      const detalle = h("div", { class: "detalle", hidden: true });
      const id = `rep-${f.empleado.id}`;
      detalle.id = id;
      let pintado = false;
      const boton = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": id, onclick: () => {
        const abierto = boton.getAttribute("aria-expanded") === "true";
        boton.setAttribute("aria-expanded", String(!abierto));
        detalle.hidden = abierto;
        if (!abierto && !pintado) { pintado = true; detalle.replaceChildren(tablaDias(f)); }
      } },
        h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(f.empleado.nombre)),
        h("span", { style: "min-width:0" },
          h("div", { class: "fila__nombre" }, f.empleado.nombre),
          h("div", { class: "fila__sub" }, [nombreSede(f.empleado.sede_id), `${f.totales.asistencias} ${f.totales.asistencias === 1 ? "asistencia" : "asistencias"}`, formatearHoras(f.totales.minutos)].filter(Boolean).join(" · "))),
        h("span", { class: "fila__fin" },
          f.totales.faltas > 0 && h("span", { class: "chip chip--rojo" }, `${f.totales.faltas} ${f.totales.faltas === 1 ? "falta" : "faltas"}`),
          f.totales.retardos > 0 && h("span", { class: "chip chip--aviso" }, `${f.totales.retardos} ${f.totales.retardos === 1 ? "retardo" : "retardos"}`),
          f.totales.sinSalida > 0 && h("span", { class: "chip chip--aviso" }, "Sin salida")),
        h("span", { class: "fila__flecha" }, icono("flecha")));
      return h("li", {}, boton, detalle);
    }

    function tablaDias(f) {
      const visibles = f.dias.filter((d) => d.estado !== "pendiente");
      return h("div", { class: "tabla-envoltura" }, h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, ["Día", "Estado", "Entrada", "Salida", "Horas"].map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", {}, visibles.map((d) => h("tr", {},
          h("th", { scope: "row" }, fechaDeReporte(d.fecha)),
          h("td", {}, h("span", { class: `chip ${CHIP_ESTADO[d.estado] ?? "chip--baja"}` }, ETIQUETA_ESTADO_DIA[d.estado] ?? d.estado),
            d.retardoMin > 0 && h("span", { class: "retardo" }, ` ${formatearDuracion(d.retardoMin)}`),
            d.corregido && h("span", { class: "nota" }, " · corregido"),
            d.senales.length > 0 && h("span", { class: "nota" }, ` · ${d.senales.length} ${d.senales.length === 1 ? "señal" : "señales"}`)),
          h("td", {}, d.entrada ?? "—"), h("td", {}, d.salida ?? "—"),
          h("td", {}, d.minutos ? formatearHoras(d.minutos) : "—"))))));
    }

    await cargar();
  }

  // ---------- Hoy ----------
  async function vistaHoy(cont, ctx) {
    const selector = estado.sedes.length > 1
      ? h("select", { class: "entrada", "aria-label": "Sede", style: "width:auto", onchange: (e) => { estado.sedeFiltro = e.target.value; cargar(); } },
          h("option", { value: "todas" }, "Todas las sedes"),
          estado.sedes.map((s) => h("option", { value: s.id, selected: estado.sedeFiltro === s.id }, s.nombre)))
      : null;
    const tzBase = estado.sedes[0]?.zona_horaria ?? "America/Mexico_City";
    const botonActualizar = h("button", { class: "boton boton--secundario boton--icono", type: "button", "aria-label": "Actualizar", title: "Actualizar", onclick: () => cargar() }, icono("refrescar"));
    const zona = h("div", {});
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Hoy"), h("p", {}, fechaLarga(new Date(), tzBase))),
        h("div", { class: "cabecera__acciones" }, selector, botonActualizar)),
      zona);

    const claveHoy = `rc:hoy:${estado.sesion.user.id}`;
    function mostrar(datos, deCache) {
      const filtrados = datos.empleados.filter((e) => estado.sedeFiltro === "todas" || e.sede_id === estado.sedeFiltro);
      const ahoraVista = deCache ? new Date(deCache.guardado) : new Date();
      const filas = resumenDelDia(filtrados, datos.registros, ahoraVista, tzPorSede(),
        { horarios: datos.horarios, horarioDias: datos.horarioDias, empleadoHorarios: datos.empleadoHorarios });
      const hora = deCache ? new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }).format(new Date(deCache.guardado)) : null;
      // replaceChildren convierte lo que no es un nodo en texto ("null"): solo se pasan nodos.
      zona.replaceChildren(...[
        deCache && h("div", { class: "aviso-bloque", style: "margin-bottom:.75rem" }, `Sin conexión. Esto es lo último que cargaste (${hora}); puede estar desactualizado.`),
        pintarHoy(filas),
      ].filter(Boolean));
    }

    async function cargar(silencioso = false) {
      if (!silencioso) zona.replaceChildren(esqueletos(5));
      try {
        const desde = new Date(Date.now() - 36 * 3600_000).toISOString();
        const [empleados, registros, horarios, horarioDias, empleadoHorarios] = await Promise.all([
          q(sb.from("empleados").select("id,nombre,telefono,estado,sede_id").eq("empresa_id", eid()).eq("estado", "activo")),
          q(sb.from("registros_efectivos").select("origen,fuente_id,empleado_id,sede_id,tipo,hora_efectiva,hora_original,canal,senales,medio_id,corregido").eq("empresa_id", eid()).gte("hora_efectiva", desde)),
          q(sb.from("horarios").select("id,tolerancia_retardo_min").eq("empresa_id", eid())),
          q(sb.from("horario_dias").select("horario_id,dia_semana,hora_entrada")),
          q(sb.from("empleado_horarios").select("empleado_id,horario_id,vigencia").eq("empresa_id", eid())),
        ]);
        if (!ctx.vigente()) return;
        const datos = { empleados, registros, horarios, horarioDias, empleadoHorarios };
        guardarCache(claveHoy, datos);
        mostrar(datos, null);
      } catch (err) {
        if (!ctx.vigente()) return;
        const copia = esErrorDeRed(err) ? leerCache(claveHoy) : null;
        if (copia) mostrar(copia.datos, copia);
        else zona.replaceChildren(bloqueError(err, () => cargar()));
      }
    }
    await cargar();
    temporizador = setInterval(() => { if (ctx.vigente()) cargar(true); }, 60_000);
  }

  function subtituloFila(f) {
    const sede = estado.sedes.length > 1 ? `${nombreSede(f.empleado.sede_id)} · ` : "";
    const primeraEntrada = f.registros.find((r) => r.tipo === "entrada");
    switch (f.grupo) {
      case "faltan": return sede + (f.horario?.entradas?.length ? `Sin registro · entrada esperada ${f.horario.entradas[0]}` : "Sin registro hoy");
      case "por_llegar": return sede + `Entrada esperada ${f.horario.entradas[0]}`;
      case "en_turno": return sede + (f.desdeAyer ? "Turno abierto desde ayer" : `Entró ${primeraEntrada ? horaLocal(primeraEntrada.instante, f.tz) : ""}`);
      case "en_pausa": return sede + `En pausa desde ${horaLocal(f.ultimo.instante, f.tz)}`;
      case "salieron": {
        if (!primeraEntrada) return sede + "Salió";
        const min = Math.round((f.ultimo.instante - primeraEntrada.instante) / 60000);
        return sede + `Jornada de ${formatearDuracion(Math.max(min, 0))}`;
      }
      default: return sede + "Día de descanso";
    }
  }

  function pintarHoy(filas) {
    if (!filas.length) {
      return h("div", { class: "vacio" },
        h("h2", {}, "Todavía no hay empleados activos"),
        h("p", {}, "Cuando invites a tu primer empleado y acepte el aviso de privacidad por WhatsApp, aparecerá aquí."),
        h("a", { class: "boton boton--primario", href: "#/equipo" }, "Ir a Equipo"));
    }
    const cuentas = contarGrupos(filas);
    const grupos = ORDEN_GRUPOS.filter((g) => cuentas[g]).map((g) => {
      const delGrupo = filas.filter((f) => f.grupo === g).sort((a, b) => a.empleado.nombre.localeCompare(b.empleado.nombre, "es"));
      return h("section", { class: `grupo${g === "faltan" ? " grupo--alerta" : ""}`, "aria-labelledby": `g-${g}` },
        h("div", { class: "grupo__titulo" }, h("h2", { id: `g-${g}` }, TITULO_GRUPO[g]), h("span", { class: "grupo__cuenta" }, String(delGrupo.length))),
        h("ul", { class: "lista" }, delGrupo.map(filaEmpleadoHoy)));
    });
    return h("div", {}, grupos);
  }

  function filaEmpleadoHoy(f) {
    const detalle = h("div", { class: "detalle", hidden: true });
    const idDetalle = `d-${f.empleado.id}`;
    detalle.id = idDetalle;
    let cargado = false;
    const primeraEntrada = f.registros.find((r) => r.tipo === "entrada");
    const boton = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": idDetalle,
      onclick: () => {
        const abierto = boton.getAttribute("aria-expanded") === "true";
        boton.setAttribute("aria-expanded", String(!abierto));
        detalle.hidden = abierto;
        if (!abierto && !cargado) { cargado = true; pintarDetalleHoy(f, detalle); }
      } },
      h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(f.empleado.nombre)),
      h("span", { style: "min-width:0" },
        h("div", { class: "fila__nombre" }, f.empleado.nombre),
        h("div", { class: "fila__sub" }, subtituloFila(f),
          f.retardo > 0 && f.ultimo !== primeraEntrada && h("span", { class: "retardo" }, ` · Entró con ${formatearDuracion(f.retardo)} de retardo`))),
      h("span", { class: "fila__fin" },
        f.senales.length > 0 && h("span", { class: "chip chip--aviso" }, `${f.senales.length} ${f.senales.length === 1 ? "señal" : "señales"}`),
        f.ultimo
          ? sello(f.ultimo.tipo, horaLocal(f.ultimo.instante, f.tz), { retardo: f.retardo > 0 && f.ultimo === primeraEntrada, corregido: f.ultimo.corregido })
          : (f.grupo === "faltan" ? sello("entrada", "--:--", { vacio: true }) : null),
        f.retardo > 0 && f.ultimo === primeraEntrada && h("span", { class: "retardo" }, `Retardo ${formatearDuracion(f.retardo)}`)),
      h("span", { class: "fila__flecha" }, icono("flecha")));
    return h("li", {}, boton, detalle);
  }

  async function pintarDetalleHoy(f, cuerpo) {
    cuerpo.replaceChildren(esqueletos(2));
    try {
      const ids = f.registros.filter((r) => r.origen === "registro").map((r) => r.fuente_id);
      const reales = ids.length
        ? await q(sb.from("registros").select("id,lat,lng,distancia_m,dentro_geocerca,medio_id").in("id", ids))
        : [];
      const porId = Object.fromEntries(reales.map((r) => [r.id, r]));
      const contenido = [];
      if (!f.registros.length) {
        contenido.push(h("p", { style: "margin-top:.75rem" }, `Todavía no hay registros hoy. Teléfono: ${formatearTelefono(f.empleado.telefono)}.`));
      } else {
        contenido.push(h("ul", { class: "cronologia" }, f.registros.map((r) => {
          const extra = porId[r.fuente_id];
          const esPrimera = r === f.registros.find((x) => x.tipo === "entrada");
          const unico = f.registros.length === 1;
          return h("li", {},
            !unico && sello(r.tipo, horaLocal(r.instante, f.tz), { retardo: esPrimera && f.retardo > 0, corregido: r.corregido }),
            h("span", { class: "meta" }, [
              unico ? horaLocal(r.instante, f.tz) : null,
              ETIQUETAS_TIPO[r.tipo], CANALES[r.canal] ?? r.canal,
              extra?.distancia_m != null ? `a ${formatearDistancia(extra.distancia_m)} de la sede` : null,
              r.corregido ? `corregido (original ${horaLocal(new Date(r.hora_original ?? r.hora_efectiva), f.tz)})` : null,
            ].filter(Boolean).join(" · ")));
        })));
        if (f.senales.length) {
          contenido.push(h("div", {}, h("h3", { style: "margin-bottom:.4rem" }, "Señales para revisar"),
            h("ul", { class: "senales" }, f.senales.map((s) => h("li", {}, etiquetaSenal(s)))),
            h("p", { class: "fila__sub", style: "margin-top:.4rem" }, "Una señal no prueba nada: solo avisa que conviene mirar el registro.")));
        }
      }
      const ultimoConFoto = [...f.registros].reverse().find((r) => porId[r.fuente_id]?.medio_id);
      const ultimoConMapa = [...f.registros].reverse().find((r) => porId[r.fuente_id]?.lat != null);
      const visor = h("div", {});
      const botonSelfie = ultimoConFoto && h("button", { class: "boton boton--secundario boton--chico", type: "button",
        onclick: (e) => verSelfie(e.currentTarget, visor, porId[ultimoConFoto.fuente_id].medio_id, f, ultimoConFoto) }, icono("camara"), "Ver selfie");
      const acciones = h("div", { class: "formulario__acciones" },
        ultimoConMapa && h("a", { class: "boton boton--secundario boton--chico", target: "_blank", rel: "noopener noreferrer",
          href: enlaceMapa(porId[ultimoConMapa.fuente_id].lat, porId[ultimoConMapa.fuente_id].lng) }, icono("mapa"), "Ver ubicación"),
        h("a", { class: "boton boton--secundario boton--chico", href: `#/historial?empleado=${encodeURIComponent(f.empleado.id)}` }, icono("historial"), puedeResolver() ? "Historial y correcciones" : "Ver historial"));
      contenido.push(acciones);
      cuerpo.replaceChildren(h("div", { class: "detalle__grid" },
        h("div", { class: "detalle__selfie" }, botonSelfie, visor),
        h("div", { class: "detalle__datos" }, contenido)));
    } catch (err) {
      cuerpo.replaceChildren(bloqueError(err, () => pintarDetalleHoy(f, cuerpo)));
    }
  }

  async function verSelfie(boton, visor, medioId, f, registro) {
    boton.setAttribute("aria-busy", "true"); boton.disabled = true;
    try {
      const medios = await q(sb.from("medios").select("ruta_storage").eq("id", medioId));
      if (!medios.length) throw new Error("No se encontró la selfie.");
      const { data, error } = await sb.storage.from("selfies").createSignedUrl(medios[0].ruta_storage, 300);
      if (error) throw error;
      visor.replaceChildren(h("img", { class: "selfie", src: data.signedUrl, alt: `Selfie de ${f.empleado.nombre} a las ${horaLocal(registro.instante, f.tz)}` }));
      boton.hidden = true;
    } catch (err) {
      avisar(mensajeDeError(err), "error");
    } finally {
      boton.removeAttribute("aria-busy"); boton.disabled = false;
    }
  }

  // ---------- Equipo ----------
  async function vistaEquipo(cont, ctx) {
    const lista = h("div", {});
    const buscador = h("input", { class: "entrada", type: "search", placeholder: "Buscar por nombre o teléfono", "aria-label": "Buscar empleado", style: "margin-bottom:.75rem" });
    const espacioForm = h("div", {});
    const botonAgregar = puedeAdministrar()
      ? h("button", { class: "boton boton--primario", type: "button", onclick: () => mostrarFormulario() }, icono("agregar"), "Agregar")
      : null;
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Equipo"), h("p", {}, "Tus empleados y su acceso por WhatsApp")),
        h("div", { class: "cabecera__acciones" }, botonAgregar)),
      espacioForm, buscador, lista);

    let empleados = [];
    async function cargar() {
      lista.replaceChildren(esqueletos(4));
      try {
        empleados = await q(sb.from("empleados").select("id,nombre,telefono,estado,sede_id,num_empleado,fecha_ingreso").eq("empresa_id", eid()).order("nombre"));
        if (ctx.vigente()) pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      const t = buscador.value.trim().toLowerCase();
      const visibles = empleados.filter((e) => !t || e.nombre.toLowerCase().includes(t) || (e.telefono ?? "").includes(t.replace(/\D/g, "") || "§"));
      if (!empleados.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Aún no hay empleados"),
          h("p", {}, "Agrega a tu primer empleado con su nombre y teléfono; después le mandas la invitación por WhatsApp."),
          puedeAdministrar() && h("button", { class: "boton boton--primario", type: "button", onclick: () => mostrarFormulario() }, icono("agregar"), "Agregar empleado")));
        return;
      }
      if (!visibles.length) { lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Nadie coincide con esa búsqueda."))); return; }
      const orden = { invitado: 0, activo: 1, baja: 2 };
      visibles.sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre, "es"));
      lista.replaceChildren(h("ul", { class: "lista" }, visibles.map(filaEquipo)));
    }

    function filaEquipo(e) {
      const detalle = h("div", { class: "detalle", hidden: true });
      const id = `eq-${e.id}`;
      detalle.id = id;
      const boton = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": id,
        onclick: () => {
          const abierto = boton.getAttribute("aria-expanded") === "true";
          boton.setAttribute("aria-expanded", String(!abierto));
          detalle.hidden = abierto;
          if (!abierto) pintarAcciones(e, detalle);
        } },
        h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(e.nombre)),
        h("span", { style: "min-width:0" },
          h("div", { class: "fila__nombre" }, e.nombre),
          h("div", { class: "fila__sub" }, [formatearTelefono(e.telefono), estado.sedes.length > 1 ? nombreSede(e.sede_id) : null].filter(Boolean).join(" · "))),
        h("span", { class: "fila__fin" },
          h("span", { class: `chip${e.estado === "invitado" ? " chip--aviso" : e.estado === "baja" ? " chip--baja" : ""}` }, ETIQUETA_ESTADO[e.estado] ?? e.estado)),
        h("span", { class: "fila__flecha" }, icono("flecha")));
      return h("li", {}, boton, detalle);
    }

    function pintarAcciones(e, cuerpo) {
      const verHistorial = h("a", { class: "boton boton--secundario boton--chico", href: `#/historial?empleado=${encodeURIComponent(e.id)}` }, icono("historial"), "Historial");
      const verKardex = h("a", { class: "boton boton--secundario boton--chico", href: `#/kardex?empleado=${encodeURIComponent(e.id)}` }, icono("historial"), "Kárdex");
      const zonaInvitacion = h("div", {});
      const acciones = h("div", { class: "formulario__acciones", style: "margin-top:.75rem" });
      if (e.estado === "baja") {
        cuerpo.replaceChildren(h("p", { style: "margin-top:.75rem" }, "Este empleado está dado de baja. Su historial se conserva."), h("div", { class: "formulario__acciones" }, verHistorial, verKardex));
        return;
      }
      if (!puedeAdministrar()) {
        cuerpo.replaceChildren(h("p", { style: "margin-top:.75rem" }, "Solo el dueño o un administrador pueden invitar o dar de baja."), h("div", { class: "formulario__acciones" }, verHistorial, verKardex));
        return;
      }
      const invitar = h("button", { class: "boton boton--primario boton--chico", type: "button",
        onclick: async () => {
          invitar.setAttribute("aria-busy", "true"); invitar.disabled = true;
          try { pintarInvitacion(zonaInvitacion, e, await crearInvitacion(e.id)); }
          catch (err) { avisar(mensajeDeError(err), "error"); }
          finally { invitar.removeAttribute("aria-busy"); invitar.disabled = false; }
        } }, icono("enviar"), e.estado === "invitado" ? "Invitar por WhatsApp" : "Volver a invitar");
      let confirmando = false;
      const baja = h("button", { class: "boton boton--peligro boton--chico", type: "button",
        onclick: async () => {
          if (!confirmando) { confirmando = true; baja.textContent = "Confirmar baja"; setTimeout(() => { confirmando = false; baja.textContent = "Dar de baja"; }, 5000); return; }
          baja.disabled = true;
          try {
            await q(sb.from("empleados").update({ estado: "baja", fecha_baja: fechaLocal(new Date(), "America/Mexico_City") }).eq("id", e.id));
            avisar(`${e.nombre} quedó dado de baja.`);
            await cargar();
          } catch (err) { avisar(mensajeDeError(err), "error"); baja.disabled = false; }
        } }, "Dar de baja");
      const zonaEdicion = h("div", {});
      const editar = h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => mostrarEdicion(e, zonaEdicion) }, "Editar datos");
      acciones.append(invitar, editar, verHistorial, verKardex, baja);
      const zonaHorario = h("div", { style: "margin-top:.75rem" }, h("p", { class: "nota" }, "Cargando horario…"));
      cuerpo.replaceChildren(zonaHorario, acciones, zonaEdicion, zonaInvitacion);
      pintarHorarioEmpleado(e, zonaHorario);
    }

    // Edición de los datos de un empleado. Solo dueño y administrador (lo exige también la base por RLS).
    function mostrarEdicion(e, zona) {
      if (zona.firstChild) { zona.replaceChildren(); return; }
      const id = `ed-${e.id}`;
      const nombre = h("input", { class: "entrada", id: `${id}-nombre`, autocomplete: "off", value: e.nombre });
      const telefono = h("input", { class: "entrada", id: `${id}-tel`, type: "tel", inputmode: "tel", autocomplete: "off", value: formatearTelefono(e.telefono).replace(/^\+52 /, "") });
      const sede = h("select", { class: "entrada", id: `${id}-sede` }, estado.sedes.map((x) => h("option", { value: x.id, selected: x.id === e.sede_id }, x.nombre)));
      const numero = h("input", { class: "entrada", id: `${id}-num`, autocomplete: "off", value: e.num_empleado ?? "" });
      const ingreso = h("input", { class: "entrada", id: `${id}-ing`, type: "date", value: e.fecha_ingreso ?? "" });
      const err = { nombre: h("div", { class: "error-campo", hidden: true }), telefono: h("div", { class: "error-campo", hidden: true }),
        sede: h("div", { class: "error-campo", hidden: true }), fecha: h("div", { class: "error-campo", hidden: true }) };
      const campos = { nombre, telefono, sede, fecha: ingreso };
      const guardar = h("button", { class: "boton boton--primario boton--chico", type: "submit" }, "Guardar cambios");
      const notaTelefono = e.estado === "activo"
        ? h("small", {}, "Si lo cambias, el WhatsApp anterior deja de servir al instante. Mándale una invitación nueva para que registre desde el número nuevo.")
        : null;
      const notaSede = estado.sedes.length > 1
        ? h("small", {}, "Cambia la geocerca con la que se valida su ubicación. Sus registros anteriores se quedan en la sede de entonces.")
        : null;
      const form = h("form", { class: "formulario", style: "margin-top:.75rem", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault();
          for (const [k, el] of Object.entries(err)) { el.hidden = true; campos[k].removeAttribute("aria-invalid"); }
          const { errores, valores } = validarDatosEmpleado({ nombre: nombre.value, telefono: telefono.value, sede_id: sede.value, num_empleado: numero.value, fecha_ingreso: ingreso.value });
          const claves = Object.keys(errores);
          for (const k of claves) { err[k].textContent = errores[k]; err[k].hidden = false; campos[k].setAttribute("aria-invalid", "true"); }
          if (claves.length) return;
          const cambios = diferenciasEmpleado(e, valores);
          if (!Object.keys(cambios).length) { avisar("No hay cambios que guardar."); return; }
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            await q(sb.from("empleados").update(cambios).eq("id", e.id));
            avisar(cambios.telefono && e.estado === "activo"
              ? `Datos de ${valores.nombre} guardados. Su WhatsApp anterior ya no sirve: invítalo de nuevo desde el número nuevo.`
              : `Datos de ${valores.nombre} guardados.`);
            await cargar();
          } catch (error) {
            if (error?.code === "23505") { err.telefono.textContent = "Ese teléfono o número de empleado ya existe en tu empresa."; err.telefono.hidden = false; }
            else if (error?.code === "23514") { err.fecha.textContent = "La fecha de ingreso no puede ser posterior a la fecha de baja."; err.fecha.hidden = false; }
            else avisar(mensajeDeError(error), "error");
            guardar.removeAttribute("aria-busy"); guardar.disabled = false;
          }
        } },
        h("h3", {}, "Editar datos"),
        h("div", { class: "campo" }, h("label", { for: `${id}-nombre` }, "Nombre completo"), nombre, err.nombre),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: `${id}-tel` }, "Celular (WhatsApp)"), telefono, err.telefono, notaTelefono),
          h("div", { class: "campo" }, h("label", { for: `${id}-sede` }, "Sede"), sede, err.sede, notaSede)),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: `${id}-num` }, "Número de empleado (opcional)"), numero),
          h("div", { class: "campo" }, h("label", { for: `${id}-ing` }, "Fecha de ingreso (opcional)"), ingreso, err.fecha,
            h("small", {}, "Los reportes no cuentan faltas antes de esta fecha."))),
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => zona.replaceChildren() }, "Cancelar")));
      zona.replaceChildren(form);
      nombre.focus();
    }

    async function pintarHorarioEmpleado(e, zonaH) {
      try {
        const hoy = fechaLocal(new Date(), tzPorSede()[e.sede_id] ?? "America/Mexico_City");
        const [horarios, dias, asignaciones] = await Promise.all([
          q(sb.from("horarios").select("id,nombre").eq("empresa_id", eid()).order("nombre")),
          q(sb.from("horario_dias").select("horario_id,dia_semana,hora_entrada,hora_salida")),
          q(sb.from("empleado_horarios").select("id,horario_id,vigencia").eq("empleado_id", e.id)),
        ]);
        const vigente = asignaciones.find((a) => { const v = parsearVigencia(a.vigencia); return v && (!v.desde || v.desde <= hoy) && (!v.hasta || v.hasta > hoy); });
        if (!horarios.length) { zonaH.replaceChildren(h("p", { class: "nota" }, "Aún no hay horarios. Créalos en Administrar > Horarios.")); return; }
        const sel = h("select", { class: "entrada", id: `eh-${e.id}` },
          h("option", { value: "" }, "Sin horario"),
          horarios.map((x) => h("option", { value: x.id, selected: x.id === vigente?.horario_id }, `${x.nombre} · ${resumenHorario(dias.filter((d) => d.horario_id === x.id))}`)));
        const guardar = h("button", { class: "boton boton--secundario boton--chico", type: "button",
          onclick: async () => {
            if ((sel.value || null) === (vigente?.horario_id ?? null)) { avisar("Ya tiene ese horario."); return; }
            guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
            try {
              const plan = planearCambioHorario(asignaciones, hoy);
              for (const id of plan.borrar) await q(sb.from("empleado_horarios").delete().eq("id", id));
              for (const c of plan.cerrar) await q(sb.from("empleado_horarios").update({ vigencia: `[${c.desde},${hoy})` }).eq("id", c.id));
              if (sel.value) await q(sb.from("empleado_horarios").insert({ empresa_id: eid(), empleado_id: e.id, horario_id: sel.value, vigencia: `[${hoy},)` }));
              avisar(sel.value ? "Horario asignado desde hoy." : "Se quitó el horario desde hoy.");
              await pintarHorarioEmpleado(e, zonaH);
            } catch (err) { avisar(mensajeDeError(err), "error"); guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
          } }, "Cambiar horario");
        zonaH.replaceChildren(h("div", { class: "campo", style: "max-width:30rem" }, h("label", { for: `eh-${e.id}` }, "Horario"), sel,
          h("small", {}, "El cambio rige desde hoy; lo anterior se conserva en el historial.")), h("div", { style: "margin-top:.5rem" }, guardar));
      } catch (err) { zonaH.replaceChildren(bloqueError(err, () => pintarHorarioEmpleado(e, zonaH))); }
    }

    function pintarInvitacion(zona, e, inv) {
      const caduca = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(inv.expira_at));
      zona.replaceChildren(h("div", { class: "invitacion", style: "margin-top:.75rem" },
        h("p", {}, `Código de ${e.nombre}: `, h("code", {}, inv.codigo)),
        inv.aviso === "enviado" && h("p", { class: "chip chip--ok" }, `Ya le avisamos por WhatsApp a ${e.nombre}.`),
        inv.aviso === "fallo" && h("p", { class: "nota" }, "No se pudo enviar el aviso por WhatsApp. Mándaselo con el botón de abajo."),
        h("p", { class: "nota" }, `Sirve una sola vez y solo desde el teléfono ${formatearTelefono(e.telefono)}. Si generas otra invitación, esta deja de servir. Vence el ${caduca}`),
        h("div", { class: "invitacion__acciones" },
          h("a", { class: "boton boton--primario", target: "_blank", rel: "noopener noreferrer", href: enlaceMensajeEmpleado(e.telefono, e.nombre, inv.enlace) }, icono("enviar"), "Enviar por WhatsApp"),
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => copiar(inv.enlace) }, icono("copiar"), "Copiar enlace"),
          h("button", { class: "boton boton--secundario", type: "button", "aria-expanded": "false",
            onclick: (ev) => alternarQR(ev.currentTarget, zona.querySelector(".invitacion__qr"), inv.enlace) }, "Mostrar QR")),
        h("div", { class: "invitacion__qr", hidden: true })));
    }

    // Código QR del enlace de invitación: el empleado lo escanea con su teléfono y WhatsApp abre el mensaje listo.
    function alternarQR(boton, caja, enlace) {
      if (!caja) return;
      if (!caja.hidden) { caja.hidden = true; boton.textContent = "Mostrar QR"; boton.setAttribute("aria-expanded", "false"); return; }
      if (!caja.firstChild) {
        if (typeof globalThis.qrcode !== "function") { avisar("No se pudo generar el QR.", "error"); return; }
        const qr = globalThis.qrcode(0, "M"); qr.addData(enlace); qr.make();
        caja.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
        const svg = caja.querySelector("svg");
        svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Código QR de la invitación");
        caja.append(h("p", { class: "nota" }, "Pídele que lo escanee con la cámara de su teléfono."));
      }
      caja.hidden = false; boton.textContent = "Ocultar QR"; boton.setAttribute("aria-expanded", "true");
    }

    function mostrarFormulario() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      const nombre = h("input", { class: "entrada", id: "n-nombre", autocomplete: "off", required: true });
      const telefono = h("input", { class: "entrada", id: "n-tel", type: "tel", inputmode: "tel", autocomplete: "off", placeholder: "33 1234 5678", required: true });
      const sede = h("select", { class: "entrada", id: "n-sede" }, estado.sedes.map((s) => h("option", { value: s.id }, s.nombre)));
      const numero = h("input", { class: "entrada", id: "n-num", autocomplete: "off" });
      const errNombre = h("div", { class: "error-campo", hidden: true }); const errTel = h("div", { class: "error-campo", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Guardar empleado");
      const form = h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault();
          errNombre.hidden = errTel.hidden = true; nombre.removeAttribute("aria-invalid"); telefono.removeAttribute("aria-invalid");
          const tel = normalizarTelefonoMx(telefono.value);
          let mal = false;
          if (nombre.value.trim().length < 2) { errNombre.textContent = "Escribe el nombre del empleado."; errNombre.hidden = false; nombre.setAttribute("aria-invalid", "true"); mal = true; }
          if (!tel) { errTel.textContent = "Escribe un celular de 10 dígitos, por ejemplo 33 1234 5678."; errTel.hidden = false; telefono.setAttribute("aria-invalid", "true"); mal = true; }
          if (!estado.sedes.length) { avisar("Primero hace falta una sede. Pídele al dueño que la cree.", "error"); mal = true; }
          if (mal) return;
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            await q(sb.from("empleados").insert({
              empresa_id: estado.miembro.empresa_id, sede_id: sede.value, nombre: nombre.value.trim(),
              telefono: tel, num_empleado: numero.value.trim() || null,
            }));
            avisar(`${nombre.value.trim()} se agregó. Ahora invítalo por WhatsApp.`);
            espacioForm.replaceChildren();
            await cargar();
          } catch (err) {
            if (err?.code === "23505") { errTel.textContent = "Ese teléfono o número de empleado ya existe en tu empresa."; errTel.hidden = false; }
            else avisar(mensajeDeError(err), "error");
          } finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h2", {}, "Nuevo empleado"),
        h("div", { class: "campo" }, h("label", { for: "n-nombre" }, "Nombre completo"), nombre, errNombre),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "n-tel" }, "Celular (WhatsApp)"), telefono, errTel),
          h("div", { class: "campo" }, h("label", { for: "n-sede" }, "Sede"), sede)),
        h("div", { class: "campo" }, h("label", { for: "n-num" }, "Número de empleado (opcional)"), numero),
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar")));
      espacioForm.replaceChildren(form);
      nombre.focus();
    }

    buscador.addEventListener("input", pintar);
    await cargar();
  }

  async function crearInvitacion(empleadoId) {
    const { data } = await sb.auth.getSession();
    const r = await fetch(`${url}/functions/v1/crear-invitacion`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}`, apikey: key },
      body: JSON.stringify({ empleado_id: empleadoId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || j.message || "No se pudo crear la invitación.");
    return j;
  }

  async function copiar(texto, que = "Enlace") {
    try { await navigator.clipboard.writeText(texto); avisar(`${que} copiado.`); }
    catch { avisar("No se pudo copiar. Mantén presionado el texto para copiarlo.", "error"); }
  }

  // ---------- Correcciones ----------
  async function vistaCorrecciones(cont, ctx) {
    const lista = h("div", {});
    const espacioForm = h("div", {});
    let pestana = "pendientes";
    const botones = {
      pendientes: h("button", { class: "boton boton--secundario boton--chico", type: "button", "aria-pressed": "true", onclick: () => cambiar("pendientes") }, "Pendientes"),
      historial: h("button", { class: "boton boton--secundario boton--chico", type: "button", "aria-pressed": "false", onclick: () => cambiar("historial") }, "Historial"),
    };
    function cambiar(p) { pestana = p; for (const [k, b] of Object.entries(botones)) b.setAttribute("aria-pressed", String(k === p)); cargar(); }
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Correcciones"), h("p", {}, "Los registros no se editan: se corrigen aquí y queda constancia")),
        h("div", { class: "cabecera__acciones" }, puedeResolver() && h("button", { class: "boton boton--primario", type: "button", onclick: () => mostrarFormulario() }, icono("agregar"), "Nueva"))),
      espacioForm,
      h("div", { class: "resumen" }, botones.pendientes, botones.historial),
      lista);

    let nombres = {}; let empleados = [];
    async function cargar() {
      lista.replaceChildren(esqueletos(3));
      try {
        empleados = await q(sb.from("empleados").select("id,nombre,sede_id,estado").eq("empresa_id", eid()).order("nombre"));
        nombres = Object.fromEntries(empleados.map((e) => [e.id, e]));
        const consulta = sb.from("correcciones").select("id,empleado_id,registro_id,tipo,nuevo_tipo,nueva_hora,motivo,origen,estado,creada_at,resuelto_at,comentario_resolucion").eq("empresa_id", eid());
        const filas = pestana === "pendientes"
          ? await q(consulta.eq("estado", "pendiente").order("creada_at", { ascending: false }))
          : await q(consulta.neq("estado", "pendiente").order("creada_at", { ascending: false }).limit(30));
        const ids = [...new Set(filas.map((f) => f.registro_id).filter(Boolean))];
        const originales = ids.length ? await q(sb.from("registros").select("id,tipo,ocurrido_at").in("id", ids)) : [];
        const porRegistro = Object.fromEntries(originales.map((r) => [r.id, r]));
        if (!ctx.vigente()) return;
        pintar(filas, porRegistro);
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function descripcion(c, porRegistro) {
      const emp = nombres[c.empleado_id];
      const tz = tzPorSede()[emp?.sede_id] ?? "America/Mexico_City";
      const orig = porRegistro[c.registro_id];
      const cuando = (iso) => {
        const d = new Date(iso);
        return Number.isNaN(+d) ? "una fecha desconocida" : `${fechaCorta(d, tz)} ${horaLocal(d, tz)}`;
      };
      if (c.tipo === "agregar") return `Agregar ${ETIQUETAS_TIPO[c.nuevo_tipo]?.toLowerCase() ?? "registro"} el ${cuando(c.nueva_hora)}`;
      if (c.tipo === "modificar_hora") return `Cambiar ${ETIQUETAS_TIPO[orig?.tipo]?.toLowerCase() ?? "registro"} de ${orig ? cuando(orig.ocurrido_at) : "?"} a ${cuando(c.nueva_hora)}`;
      return `Anular ${ETIQUETAS_TIPO[orig?.tipo]?.toLowerCase() ?? "registro"} de ${orig ? cuando(orig.ocurrido_at) : "?"}`;
    }

    function pintar(filas, porRegistro) {
      if (!filas.length) {
        lista.replaceChildren(h("div", { class: "vacio" },
          h("h2", {}, pestana === "pendientes" ? "No hay correcciones pendientes" : "Todavía no hay historial"),
          h("p", {}, pestana === "pendientes" ? "Cuando alguien pida cambiar, agregar o anular un registro, lo verás aquí para aprobarlo o rechazarlo." : "Aquí quedan las correcciones ya resueltas.")));
        return;
      }
      lista.replaceChildren(h("ul", { class: "lista" }, filas.map((c) => {
        const comentario = h("input", { class: "entrada", "aria-label": "Comentario (opcional)", placeholder: "Comentario (opcional)", maxlength: "200", hidden: true });
        const verComentario = h("button", { class: "boton boton--texto boton--chico", type: "button",
          onclick: () => { comentario.hidden = false; verComentario.hidden = true; comentario.focus(); } }, "Agregar comentario");
        const aprobar = h("button", { class: "boton boton--primario boton--chico", type: "button", onclick: () => resolver(c, true) }, "Aprobar");
        const rechazar = h("button", { class: "boton boton--peligro boton--chico", type: "button", onclick: () => resolver(c, false) }, "Rechazar");
        async function resolver(corr, aprobada) {
          aprobar.disabled = rechazar.disabled = true;
          try {
            await q(sb.rpc("resolver_correccion", { p_id: corr.id, p_aprobar: aprobada, p_comentario: comentario.value.trim() || null }));
            avisar(aprobada ? "Corrección aprobada." : "Corrección rechazada.");
            await actualizarPendientes();
            await cargar();
          } catch (err) { avisar(mensajeDeError(err), "error"); aprobar.disabled = rechazar.disabled = false; }
        }
        return h("li", { style: "padding:.8rem .9rem; display:grid; gap:.5rem" },
          h("div", { style: "display:flex; gap:.5rem; align-items:baseline; flex-wrap:wrap" },
            h("strong", {}, nombres[c.empleado_id]?.nombre ?? "Empleado"),
            h("span", { class: `chip${c.estado === "aprobada" ? " chip--ok" : c.estado === "rechazada" ? " chip--rojo" : " chip--aviso"}` },
              c.estado === "pendiente" ? "Pendiente" : c.estado === "aprobada" ? "Aprobada" : "Rechazada"),
            c.origen === "empleado" && h("span", { class: "chip" }, "Pedida por el empleado")),
          h("div", {}, descripcion(c, porRegistro)),
          h("div", { class: "fila__sub", style: "white-space:normal" }, `Motivo: ${c.motivo}`),
          c.comentario_resolucion && h("div", { class: "fila__sub", style: "white-space:normal" }, `Comentario: ${c.comentario_resolucion}`),
          c.estado === "pendiente" && puedeResolver() && h("div", { style: "display:grid; gap:.6rem" },
            h("div", { class: "formulario__acciones" }, aprobar, rechazar, verComentario), comentario));
      })));
    }

    function mostrarFormulario(preseleccion) {
      if (espacioForm.firstChild && !preseleccion) { espacioForm.replaceChildren(); return; }
      const activos = empleados.filter((e) => e.estado !== "baja");
      const empleado = h("select", { class: "entrada", id: "c-emp" }, h("option", { value: "" }, "Elige un empleado"), activos.map((e) => h("option", { value: e.id, selected: e.id === preseleccion }, e.nombre)));
      const tipo = h("select", { class: "entrada", id: "c-tipo" },
        h("option", { value: "agregar" }, "Agregar un registro olvidado"),
        h("option", { value: "modificar_hora" }, "Cambiar la hora de un registro"),
        h("option", { value: "anular" }, "Anular un registro"));
      const registro = h("select", { class: "entrada", id: "c-reg" });
      const nuevoTipo = h("select", { class: "entrada", id: "c-nt" }, Object.entries(ETIQUETAS_TIPO).map(([v, t]) => h("option", { value: v }, t)));
      const fecha = h("input", { class: "entrada", id: "c-fecha", type: "date" });
      const hora = h("input", { class: "entrada", id: "c-hora", type: "time" });
      const motivo = h("textarea", { class: "entrada", id: "c-motivo", maxlength: "300", placeholder: "Por ejemplo: se le acabó la batería y no pudo checar" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const cRegistro = h("div", { class: "campo" }, h("label", { for: "c-reg" }, "Registro a corregir"), registro);
      const cNuevoTipo = h("div", { class: "campo" }, h("label", { for: "c-nt" }, "Tipo de registro"), nuevoTipo);
      const cFecha = h("div", { class: "campo" }, h("label", { for: "c-fecha" }, "Fecha"), fecha);
      const cHora = h("div", { class: "campo" }, h("label", { for: "c-hora" }, "Hora correcta"), hora);
      let registrosEmp = [];

      const tzDe = () => tzPorSede()[nombres[empleado.value]?.sede_id] ?? "America/Mexico_City";
      function ajustar() {
        const t = tipo.value;
        cRegistro.hidden = t === "agregar"; cNuevoTipo.hidden = t !== "agregar";
        cFecha.hidden = cHora.hidden = t === "anular";
      }
      async function cargarRegistros() {
        registro.replaceChildren(h("option", { value: "" }, empleado.value ? "Cargando…" : "Elige primero un empleado"));
        registrosEmp = [];
        if (!empleado.value) return;
        try {
          registrosEmp = await q(sb.from("registros").select("id,tipo,ocurrido_at").eq("empleado_id", empleado.value)
            .gte("ocurrido_at", new Date(Date.now() - 7 * 86400_000).toISOString()).order("ocurrido_at", { ascending: false }).limit(30));
          const tz = tzDe();
          registro.replaceChildren(h("option", { value: "" }, registrosEmp.length ? "Elige un registro" : "No hay registros en los últimos 7 días"),
            registrosEmp.map((r) => h("option", { value: r.id }, `${ETIQUETAS_TIPO[r.tipo]} · ${fechaCorta(new Date(r.ocurrido_at), tz)} ${horaLocal(new Date(r.ocurrido_at), tz)}`)));
        } catch (err) { avisar(mensajeDeError(err), "error"); }
      }
      registro.addEventListener("change", () => {
        const r = registrosEmp.find((x) => x.id === registro.value);
        if (r && tipo.value === "modificar_hora") { const tz = tzDe(); fecha.value = fechaLocal(new Date(r.ocurrido_at), tz); hora.value = horaLocal(new Date(r.ocurrido_at), tz); }
      });
      empleado.addEventListener("change", () => { fecha.value = fecha.value || fechaLocal(new Date(), tzDe()); cargarRegistros(); });
      tipo.addEventListener("change", ajustar);
      ajustar();

      const enviar = h("button", { class: "boton boton--primario", type: "submit" }, "Pedir corrección");
      const form = h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const falla = (t) => { error.textContent = t; error.hidden = false; };
          if (!empleado.value) return falla("Elige un empleado.");
          if (motivo.value.trim().length < 5) return falla("Escribe el motivo (al menos unas palabras).");
          const t = tipo.value;
          if (t !== "agregar" && !registro.value) return falla("Elige el registro que quieres corregir.");
          if (t !== "anular" && (!fecha.value || !hora.value)) return falla("Escribe la fecha y la hora correctas.");
          const carga = {
            empresa_id: estado.miembro.empresa_id, empleado_id: empleado.value, tipo: t, motivo: motivo.value.trim(),
            origen: estado.miembro.rol === "supervisor" ? "supervisor" : "admin", estado: "pendiente", solicitada_por: estado.sesion.user.id,
            registro_id: t === "agregar" ? null : registro.value,
            nuevo_tipo: t === "agregar" ? nuevoTipo.value : null,
            nueva_hora: t === "anular" ? null : aUTCdesdeLocal(fecha.value, hora.value, tzDe()).toISOString(),
          };
          enviar.setAttribute("aria-busy", "true"); enviar.disabled = true;
          try {
            await q(sb.from("correcciones").insert(carga));
            avisar("Corrección enviada. Queda pendiente de aprobar.");
            espacioForm.replaceChildren();
            await actualizarPendientes();
            if (pestana === "pendientes") await cargar();
          } catch (err) { falla(mensajeDeError(err)); }
          finally { enviar.removeAttribute("aria-busy"); enviar.disabled = false; }
        } },
        h("h2", {}, "Pedir una corrección"),
        h("div", { class: "campo" }, h("label", { for: "c-emp" }, "Empleado"), empleado),
        h("div", { class: "campo" }, h("label", { for: "c-tipo" }, "¿Qué hay que corregir?"), tipo),
        cRegistro, cNuevoTipo,
        h("div", { class: "cuadricula cuadricula--2" }, cFecha, cHora),
        h("div", { class: "campo" }, h("label", { for: "c-motivo" }, "Motivo"), motivo, h("small", {}, "Queda guardado junto a la corrección.")),
        error,
        h("div", { class: "formulario__acciones" }, enviar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar")));
      espacioForm.replaceChildren(form);
      if (preseleccion) { fecha.value = fechaLocal(new Date(), tzDe()); cargarRegistros(); }
      (preseleccion ? motivo : empleado).focus();
    }

    await cargar();
    const pre = ctx.parametros?.get("empleado");
    if (pre && puedeResolver()) mostrarFormulario(pre);
  }

  // ---------- Historial de un trabajador ----------
  // Muestra todos los registros de un empleado y permite corregirlos (cambiar hora o tipo, anular o agregar
  // uno olvidado). Los registros originales nunca se tocan: cada cambio es una corrección con motivo que se
  // aprueba al momento, y el original y la traza quedan guardados.
  async function vistaHistorial(cont, ctx) {
    const puedeCorregir = puedeResolver();
    let empleados = [];
    let empleadoId = ctx.parametros?.get("empleado") ?? "";
    const selEmp = h("select", { class: "entrada", id: "h-emp", "aria-label": "Trabajador" });
    const desdeIn = h("input", { class: "entrada", type: "date", id: "h-desde", "aria-label": "Desde" });
    const hastaIn = h("input", { class: "entrada", type: "date", id: "h-hasta", "aria-label": "Hasta" });
    const lista = h("div", {});
    const espacioForm = h("div", {});
    const agregarBoton = puedeCorregir
      ? h("button", { class: "boton boton--primario", type: "button", onclick: () => formularioAgregar() }, icono("agregar"), "Agregar registro")
      : null;
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Historial"), h("p", {}, "Todos los registros de un trabajador, con sus correcciones")),
        h("div", { class: "cabecera__acciones" }, agregarBoton)),
      pestanasHistorial("historial", () => empleadoId),
      h("div", { class: "formulario", style: "margin-bottom:.75rem" },
        h("div", { class: "campo" }, h("label", { for: "h-emp" }, "Trabajador"), selEmp),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "h-desde" }, "Desde"), desdeIn),
          h("div", { class: "campo" }, h("label", { for: "h-hasta" }, "Hasta"), hastaIn))),
      espacioForm, lista);

    const empleadoActual = () => empleados.find((e) => e.id === empleadoId);
    const tzActual = () => tzPorSede()[empleadoActual()?.sede_id] ?? "America/Mexico_City";

    async function cargar() {
      espacioForm.replaceChildren();
      if (!empleadoId || !empleadoActual()) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Elige un trabajador para ver su historial.")));
        return;
      }
      if (!desdeIn.value || !hastaIn.value || desdeIn.value > hastaIn.value) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Revisa las fechas: «Desde» no puede ser posterior a «Hasta».")));
        return;
      }
      lista.replaceChildren(esqueletos(4));
      const tz = tzActual();
      const ini = aUTCdesdeLocal(desdeIn.value, "00:00", tz).toISOString();
      const fin = aUTCdesdeLocal(sumarDias(hastaIn.value, 1), "00:00", tz).toISOString();
      try {
        const [registros, todas] = await Promise.all([
          q(sb.from("registros").select("id,tipo,ocurrido_at,canal,dentro_geocerca,senales").eq("empleado_id", empleadoId).gte("ocurrido_at", ini).lt("ocurrido_at", fin).order("ocurrido_at", { ascending: false }).limit(500)),
          q(sb.from("correcciones").select("id,registro_id,tipo,nuevo_tipo,nueva_hora,motivo,origen,estado,creada_at,resuelto_at,comentario_resolucion").eq("empleado_id", empleadoId).order("creada_at", { ascending: false }).limit(500)),
        ]);
        if (!ctx.vigente()) return;
        const ids = new Set(registros.map((r) => r.id));
        const correcciones = todas.filter((c) => (c.registro_id ? ids.has(c.registro_id) : (c.nueva_hora >= ini && c.nueva_hora < fin)));
        pintar(armarHistorial(registros, correcciones), tz);
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar(items, tz) {
      if (!items.length) {
        lista.replaceChildren(h("div", { class: "vacio" },
          h("h2", {}, "Sin registros en estas fechas"),
          h("p", {}, "Cambia el rango o agrega un registro olvidado.")));
        return;
      }
      const resumen = `${items.length} ${items.length === 1 ? "registro" : "registros"}`;
      lista.replaceChildren(
        h("p", { class: "nota" }, `${empleadoActual().nombre} · ${resumen}`),
        ...agruparPorDia(items, tz).map((g) => h("section", { class: "grupo" },
          h("div", { class: "grupo__titulo" }, h("h2", {}, fechaLarga(new Date(`${g.fecha}T12:00:00Z`), "UTC")), h("span", { class: "grupo__cuenta" }, String(g.items.length))),
          h("ul", { class: "lista" }, [...g.items].reverse().map((it) => filaRegistro(it, tz))))));
    }

    function filaRegistro(it, tz) {
      const anulado = it.estado === "anulado";
      const meta = [CANALES[it.canal] ?? it.canal];
      if (it.estado === "corregido") meta.push(`original: ${ETIQUETAS_TIPO[it.tipoOriginal]} ${horaLocal(new Date(it.horaOriginal), tz)}`);
      if (it.dentro_geocerca === false) meta.push("fuera de la geocerca");
      if (it.senales.length) meta.push(`${it.senales.length} ${it.senales.length === 1 ? "señal" : "señales"}`);
      const motivos = it.correcciones.filter((c) => c.estado !== "pendiente" || it.origen === "agregado")
        .map((c) => `${c.estado === "rechazada" ? "Rechazada: " : c.tipo === "anular" ? "Anulado: " : c.tipo === "agregar" ? "Agregado a mano: " : "Corregido: "}${c.motivo}`);
      const detalle = h("div", {});
      const acciones = puedeCorregir && it.origen === "registro" && !anulado && !it.pendiente
        ? h("button", { class: "boton boton--secundario boton--chico", type: "button", "aria-label": "Corregir registro", onclick: () => formularioCorregir(it, tz, detalle) }, icono("correcciones"), h("span", { class: "renglon__etq" }, "Corregir"))
        : null;
      const texto = [ETIQUETAS_TIPO[it.tipo], ...meta, ...motivos].filter(Boolean).join(" · ");
      return h("li", {},
        h("div", { class: "renglon renglon--fila" },
          h("span", { style: anulado ? "text-decoration:line-through; opacity:.6" : "" },
            sello(it.tipo, horaLocal(new Date(it.hora), tz), { corregido: it.estado === "corregido" || it.origen === "agregado" })),
          h("span", { class: "renglon__texto meta", title: texto }, texto),
          anulado && h("span", { class: "chip chip--rojo" }, "Anulado"),
          it.estado === "agregado" && h("span", { class: "chip" }, "Agregado a mano"),
          (it.pendiente || it.estado === "agregado_pendiente") && h("span", { class: "chip chip--aviso" }, "Corrección pendiente"),
          acciones),
        h("div", { class: "renglon__detalle" }, detalle));
    }

    // Aplica una corrección al momento: se registra con su motivo y se aprueba con la sesión de quien la hace.
    async function aplicar(carga) {
      const nueva = await q(sb.from("correcciones").insert({
        empresa_id: estado.miembro.empresa_id, empleado_id: empleadoId, estado: "pendiente",
        origen: estado.miembro.rol === "supervisor" ? "supervisor" : "admin", solicitada_por: estado.sesion.user.id, ...carga,
      }).select("id").single());
      try {
        await q(sb.rpc("resolver_correccion", { p_id: nueva.id, p_aprobar: true, p_comentario: "Aplicada directamente desde el historial" }));
      } catch (err) {
        await actualizarPendientes();
        throw new Error(`El cambio se guardó pero quedó pendiente de aprobar en Correcciones (${mensajeDeError(err)}).`);
      }
      await actualizarPendientes();
    }

    function formularioCorregir(it, tz, zona) {
      if (zona.firstChild) { zona.replaceChildren(); return; }
      const id = `hc-${it.id}`;
      const tipo = h("select", { class: "entrada", id: `${id}-tipo` }, Object.entries(ETIQUETAS_TIPO).map(([v, t]) => h("option", { value: v, selected: v === it.tipo }, t)));
      const fecha = h("input", { class: "entrada", id: `${id}-fecha`, type: "date", value: fechaLocal(new Date(it.hora), tz) });
      const hora = h("input", { class: "entrada", id: `${id}-hora`, type: "time", value: horaLocal(new Date(it.hora), tz) });
      const motivo = h("textarea", { class: "entrada", id: `${id}-motivo`, maxlength: "300", placeholder: "Por ejemplo: checó a las 8:05 pero el teléfono tardó en enviarlo" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const falla = (t) => { error.textContent = t; error.hidden = false; };
      const guardar = h("button", { class: "boton boton--primario boton--chico", type: "submit" }, "Guardar cambio");
      let confirmando = false;
      const anular = h("button", { class: "boton boton--peligro boton--chico", type: "button" }, "Anular registro");
      const ocupado = (v) => { guardar.disabled = anular.disabled = v; guardar.toggleAttribute("aria-busy", v); };
      async function enviar(carga, mensaje) {
        error.hidden = true; ocupado(true);
        try { await aplicar({ registro_id: it.id, ...carga, motivo: motivo.value.trim() }); avisar(mensaje); await cargar(); }
        catch (err) { falla(err?.code === "23505" ? "Este registro ya tiene una corrección pendiente: resuélvela primero en Correcciones." : mensajeDeError(err)); ocupado(false); }
      }
      const motivoValido = () => { if (motivo.value.trim().length < 5) { falla("Escribe el motivo (al menos unas palabras)."); return false; } return true; };
      anular.addEventListener("click", () => {
        error.hidden = true;
        if (!motivoValido()) return;
        if (!confirmando) { confirmando = true; anular.textContent = "Confirmar: se anula el registro"; setTimeout(() => { confirmando = false; anular.textContent = "Anular registro"; }, 5000); return; }
        enviar({ tipo: "anular" }, "Registro anulado. El original se conserva.");
      });
      const form = h("form", { class: "formulario", novalidate: true,
        onsubmit: (ev) => {
          ev.preventDefault(); error.hidden = true;
          if (!fecha.value || !hora.value) return falla("Escribe la fecha y la hora correctas.");
          const nueva = aUTCdesdeLocal(fecha.value, hora.value, tz);
          if (nueva.getTime() > Date.now() + 5 * 60_000) return falla("La hora no puede estar en el futuro.");
          const mismaHora = fecha.value === fechaLocal(new Date(it.hora), tz) && hora.value === horaLocal(new Date(it.hora), tz) && tipo.value === it.tipo;
          if (mismaHora) return falla("No cambiaste ni la hora ni el tipo.");
          if (!motivoValido()) return;
          enviar({ tipo: "modificar_hora", nueva_hora: nueva.toISOString(), nuevo_tipo: tipo.value === it.tipoOriginal ? null : tipo.value }, "Registro corregido. El original se conserva.");
        } },
        h("h3", {}, "Corregir registro"),
        h("div", { class: "campo" }, h("label", { for: `${id}-tipo` }, "Tipo de registro"), tipo),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: `${id}-fecha` }, "Fecha"), fecha),
          h("div", { class: "campo" }, h("label", { for: `${id}-hora` }, "Hora correcta"), hora)),
        h("div", { class: "campo" }, h("label", { for: `${id}-motivo` }, "Motivo"), motivo, h("small", {}, "Queda guardado con quién hizo el cambio. El registro original no se borra.")),
        error,
        h("div", { class: "formulario__acciones" }, guardar, anular,
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => zona.replaceChildren() }, "Cancelar")));
      zona.replaceChildren(form);
      motivo.focus();
    }

    function formularioAgregar() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      const tz = tzActual();
      const tipo = h("select", { class: "entrada", id: "ha-tipo" }, Object.entries(ETIQUETAS_TIPO).map(([v, t]) => h("option", { value: v }, t)));
      const fecha = h("input", { class: "entrada", id: "ha-fecha", type: "date", value: hastaIn.value });
      const hora = h("input", { class: "entrada", id: "ha-hora", type: "time" });
      const motivo = h("textarea", { class: "entrada", id: "ha-motivo", maxlength: "300", placeholder: "Por ejemplo: se le acabó la batería y no pudo checar" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Agregar registro");
      const form = h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const falla = (t) => { error.textContent = t; error.hidden = false; };
          if (!fecha.value || !hora.value) return falla("Escribe la fecha y la hora.");
          const nueva = aUTCdesdeLocal(fecha.value, hora.value, tz);
          if (nueva.getTime() > Date.now() + 5 * 60_000) return falla("La hora no puede estar en el futuro.");
          if (motivo.value.trim().length < 5) return falla("Escribe el motivo (al menos unas palabras).");
          guardar.disabled = true; guardar.setAttribute("aria-busy", "true");
          try {
            await aplicar({ tipo: "agregar", registro_id: null, nuevo_tipo: tipo.value, nueva_hora: nueva.toISOString(), motivo: motivo.value.trim() });
            avisar("Registro agregado.");
            await cargar();
          } catch (err) { falla(mensajeDeError(err)); guardar.disabled = false; guardar.removeAttribute("aria-busy"); }
        } },
        h("h2", {}, `Agregar un registro a ${empleadoActual().nombre}`),
        h("div", { class: "campo" }, h("label", { for: "ha-tipo" }, "Tipo de registro"), tipo),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "ha-fecha" }, "Fecha"), fecha),
          h("div", { class: "campo" }, h("label", { for: "ha-hora" }, "Hora"), hora)),
        h("div", { class: "campo" }, h("label", { for: "ha-motivo" }, "Motivo"), motivo),
        error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar")));
      espacioForm.replaceChildren(form);
      hora.focus();
    }

    try {
      empleados = await q(sb.from("empleados").select("id,nombre,sede_id,estado").eq("empresa_id", eid()).order("nombre"));
    } catch (err) { if (ctx.vigente()) cont.replaceChildren(bloqueError(err, () => vistaHistorial(cont, ctx))); return; }
    if (!ctx.vigente()) return;
    selEmp.replaceChildren(h("option", { value: "" }, "Elige un trabajador"),
      ...empleados.map((e) => h("option", { value: e.id, selected: e.id === empleadoId }, e.estado === "baja" ? `${e.nombre} (baja)` : e.nombre)));
    const hoy = fechaLocal(new Date(), tzActual());
    hastaIn.value = hoy; desdeIn.value = sumarDias(hoy, -13);
    selEmp.addEventListener("change", () => { empleadoId = selEmp.value; cargar(); });
    desdeIn.addEventListener("change", cargar);
    hastaIn.addEventListener("change", cargar);
    await cargar();
  }

  // ---------- Kárdex del empleado ----------
  // Expediente de cada trabajador: historia laboral, incidencias, notas/sanciones y documentos.
  // Los eventos no se editan ni se borran: se anulan con motivo (solo dueño y administrador).
  async function vistaKardex(cont, ctx) {
    const puedeAgregar = puedeResolver();
    let empleados = [];
    let empleadoId = ctx.parametros?.get("empleado") ?? "";
    let categoria = "todas";
    let verAnulados = false;
    let datos = null; // { eventos, horarios, nombresHorario }
    const selEmp = h("select", { class: "entrada", id: "k-emp", "aria-label": "Trabajador" });
    const filtros = h("div", { class: "resumen", role: "group", "aria-label": "Filtrar por categoría" });
    const chkAnulados = h("input", { type: "checkbox", id: "k-anulados" });
    const resumenZona = h("div", {});
    const lista = h("div", {});
    const espacioForm = h("div", {});
    const botonAgregar = puedeAgregar
      ? h("button", { class: "boton boton--primario", type: "button", onclick: () => formularioEvento() }, icono("agregar"), "Agregar al kárdex")
      : null;
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Kárdex"), h("p", {}, "Expediente del trabajador: historia laboral, incidencias, notas y documentos")),
        h("div", { class: "cabecera__acciones" }, botonAgregar)),
      pestanasHistorial("kardex", () => empleadoId),
      h("div", { class: "formulario", style: "margin-bottom:.75rem" },
        h("div", { class: "campo" }, h("label", { for: "k-emp" }, "Trabajador"), selEmp)),
      espacioForm, resumenZona, filtros,
      h("label", { class: "nota", style: "display:flex; gap:.4rem; align-items:center; margin:.25rem 0 .5rem" }, chkAnulados, "Mostrar eventos anulados"),
      lista);

    const empleadoActual = () => empleados.find((e) => e.id === empleadoId);
    const hoyLocal = () => fechaLocal(new Date(), tzPorSede()[empleadoActual()?.sede_id] ?? "America/Mexico_City");
    const fmtFecha = (f) => (f ? new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`)).replace(/\./g, "") : "");

    function pintarFiltros() {
      const cuentas = datos ? contarPorCategoria(datos) : {};
      const boton = (id, texto) => h("button", { class: "boton boton--secundario boton--chico", type: "button", "aria-pressed": String(categoria === id),
        onclick: () => { categoria = id; pintarFiltros(); pintar(); } }, cuentas[id] != null ? `${texto} (${cuentas[id]})` : texto);
      filtros.replaceChildren(boton("todas", "Todo"), ...Object.entries(CATEGORIAS_KARDEX).map(([id, t]) => boton(id, t)));
    }
    function contarPorCategoria(d) {
      const items = armarKardex({ empleado: empleadoActual(), eventos: d.eventos, horarios: d.horarios, nombresHorario: d.nombresHorario });
      const c = { todas: filtrarKardex(items, "todas", verAnulados).length };
      for (const k of Object.keys(CATEGORIAS_KARDEX)) c[k] = filtrarKardex(items, k, verAnulados).length;
      return c;
    }

    async function cargar() {
      espacioForm.replaceChildren(); resumenZona.replaceChildren();
      if (!empleadoId || !empleadoActual()) {
        datos = null; pintarFiltros();
        lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Elige un trabajador para ver su kárdex.")));
        return;
      }
      lista.replaceChildren(esqueletos(4));
      try {
        const [eventos, horarios, catalogo, requeridos] = await Promise.all([
          q(sb.from("kardex_eventos").select("*").eq("empleado_id", empleadoId).order("fecha_inicio", { ascending: false }).order("creado_at", { ascending: false }).limit(1000)),
          q(sb.from("empleado_horarios").select("id,horario_id,vigencia").eq("empleado_id", empleadoId)),
          q(sb.from("horarios").select("id,nombre").eq("empresa_id", eid())),
          q(sb.from("documentos_requeridos").select("tipo").eq("empresa_id", eid())),
        ]);
        if (!ctx.vigente()) return;
        datos = { eventos, horarios, nombresHorario: Object.fromEntries(catalogo.map((x) => [x.id, x.nombre])), requeridos: (requeridos ?? []).map((r) => r.tipo) };
        pintarFiltros(); pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      const emp = empleadoActual();
      const anio = Number(hoyLocal().slice(0, 4));
      const r = resumenKardex(datos.eventos, anio);
      const dato = (etiqueta, valor) => h("div", { class: "chip" }, `${etiqueta}: ${valor}`);
      resumenZona.replaceChildren(h("div", { class: "resumen", style: "margin:.25rem 0 .5rem" },
        dato(`Faltas ${anio}`, r.eventos.falta), dato("Retardos", r.eventos.retardo), dato("Permisos", r.eventos.permiso),
        dato("Días de vacaciones", r.dias.vacaciones), dato("Días de incapacidad", r.dias.incapacidad)));
      const exp = estadoExpediente({ requeridos: datos.requeridos ?? [], eventos: datos.eventos, hoy: hoyLocal() });
      resumenZona.append(...avisosExpediente(exp, fmtFecha, (datos.requeridos ?? []).length > 0));
      const items = filtrarKardex(armarKardex({ empleado: emp, eventos: datos.eventos, horarios: datos.horarios, nombresHorario: datos.nombresHorario }), categoria, verAnulados);
      if (!items.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Sin movimientos en esta categoría"),
          puedeAgregar && h("p", {}, "Usa «Agregar al kárdex» para guardar el primero.")));
        return;
      }
      lista.replaceChildren(h("ul", { class: "lista" }, items.map(filaEvento)));
    }

    function filaEvento(it) {
      const detalleZona = h("div", {});
      const rango = it.fecha_fin && it.fecha_fin !== it.fecha ? `${fmtFecha(it.fecha)} al ${fmtFecha(it.fecha_fin)} · ${diasDeRango(it.fecha, it.fecha_fin)} días` : fmtFecha(it.fecha);
      const meta = [rango, it.con_goce === true ? "con goce de sueldo" : it.con_goce === false ? "sin goce de sueldo" : null,
        it.fecha_vencimiento ? `vence ${fmtFecha(it.fecha_vencimiento)}` : null].filter(Boolean).join(" · ");
      const cambio = it.valor_anterior || it.valor_nuevo ? `${it.valor_anterior || "—"} → ${it.valor_nuevo || "—"}` : null;
      const verDoc = it.archivo_ruta
        ? h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: (ev) => abrirDocumento(ev.currentTarget, it) }, icono("camara"), "Ver documento")
        : null;
      const anular = puedeAdministrar() && it.origen === "evento" && !it.anulado
        ? h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => formularioAnular(it, detalleZona) }, "Anular")
        : null;
      const resto = [meta, cambio].filter(Boolean).join(" · ");
      return h("li", {},
        h("div", { class: "renglon" },
          h("span", { class: `chip${it.categoria === "nota" && ["llamada_atencion", "acta_administrativa"].includes(it.tipo) ? " chip--aviso" : it.categoria === "nota" && it.tipo === "reconocimiento" ? " chip--ok" : ""}` }, etiquetaKardex(it.categoria, it.tipo)),
          h("strong", { class: "renglon__titulo", title: it.titulo, style: it.anulado ? "text-decoration:line-through; opacity:.6" : "" }, it.titulo),
          h("span", { class: "renglon__texto fila__sub", title: resto }, resto),
          it.anulado && h("span", { class: "chip chip--rojo" }, "Anulado"),
          it.origen === "auto" && h("span", { class: "chip chip--baja" }, "Automático"),
          verDoc, anular),
        (it.detalle || it.anulado) && h("div", { class: "renglon__detalle fila__sub", style: "white-space:pre-wrap" },
          [it.detalle, it.anulado ? `Anulado: ${it.motivo_anulacion ?? ""}` : null].filter(Boolean).join("\n")),
        h("div", { class: "renglon__detalle" }, detalleZona));
    }

    async function abrirDocumento(boton, it) {
      boton.setAttribute("aria-busy", "true"); boton.disabled = true;
      try {
        const { data, error } = await sb.storage.from("kardex").createSignedUrl(it.archivo_ruta, 300);
        if (error) throw error;
        const a = h("a", { href: data.signedUrl, target: "_blank", rel: "noopener" });
        document.body.append(a); a.click(); a.remove();
      } catch (err) { avisar(mensajeDeError(err), "error"); }
      finally { boton.removeAttribute("aria-busy"); boton.disabled = false; }
    }

    function formularioAnular(it, zona) {
      if (zona.firstChild) { zona.replaceChildren(); return; }
      const motivo = h("textarea", { class: "entrada", maxlength: "300", "aria-label": "Motivo de la anulación", placeholder: "¿Por qué se anula? (queda guardado)" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      let confirmando = false;
      const boton = h("button", { class: "boton boton--peligro boton--chico", type: "button" }, "Anular evento");
      boton.addEventListener("click", async () => {
        error.hidden = true;
        if (motivo.value.trim().length < 5) { error.textContent = "Escribe el motivo (al menos unas palabras)."; error.hidden = false; return; }
        if (!confirmando) { confirmando = true; boton.textContent = "Confirmar anulación"; setTimeout(() => { confirmando = false; boton.textContent = "Anular evento"; }, 5000); return; }
        boton.disabled = true; boton.setAttribute("aria-busy", "true");
        try {
          await q(sb.from("kardex_eventos").update({ anulado: true, anulado_por: estado.sesion.user.id, anulado_at: new Date().toISOString(), motivo_anulacion: motivo.value.trim() }).eq("id", it.id));
          avisar("Evento anulado. Se conserva en el kárdex."); await cargar();
        } catch (err) { error.textContent = mensajeDeError(err); error.hidden = false; boton.disabled = false; boton.removeAttribute("aria-busy"); }
      });
      zona.replaceChildren(h("div", { class: "formulario" }, h("div", { class: "campo" }, motivo), error,
        h("div", { class: "formulario__acciones" }, boton, h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => zona.replaceChildren() }, "Cancelar"))));
      motivo.focus();
    }

    function formularioEvento() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      if (!empleadoActual()) { avisar("Primero elige un trabajador.", "error"); return; }
      const cat = h("select", { class: "entrada", id: "ke-cat" }, Object.entries(CATEGORIAS_KARDEX).map(([v, t]) => h("option", { value: v }, t)));
      const tipo = h("select", { class: "entrada", id: "ke-tipo" });
      const titulo = h("input", { class: "entrada", id: "ke-titulo", maxlength: "120", placeholder: "Título corto" });
      const fecha = h("input", { class: "entrada", id: "ke-fecha", type: "date", value: hoyLocal() });
      const fechaFin = h("input", { class: "entrada", id: "ke-fin", type: "date" });
      const goce = h("select", { class: "entrada", id: "ke-goce" }, h("option", { value: "" }, "No aplica"), h("option", { value: "si" }, "Con goce de sueldo"), h("option", { value: "no" }, "Sin goce de sueldo"));
      const antes = h("input", { class: "entrada", id: "ke-antes", maxlength: "200", placeholder: "Antes (por ejemplo: Cajero)" });
      const despues = h("input", { class: "entrada", id: "ke-despues", maxlength: "200", placeholder: "Después (por ejemplo: Encargado)" });
      const detalle = h("textarea", { class: "entrada", id: "ke-detalle", maxlength: "2000", placeholder: "Detalle (opcional)" });
      const archivo = h("input", { class: "entrada", id: "ke-archivo", type: "file", accept: "application/pdf,image/jpeg,image/png,image/webp" });
      const cFin = h("div", { class: "campo" }, h("label", { for: "ke-fin" }, "Hasta (opcional)"), fechaFin);
      const cGoce = h("div", { class: "campo" }, h("label", { for: "ke-goce" }, "Sueldo"), goce);
      const venc = h("input", { class: "entrada", id: "ke-venc", type: "date" });
      const cVenc = h("div", { class: "campo" }, h("label", { for: "ke-venc" }, "Vence el (opcional)"), venc,
        h("p", { class: "nota" }, "Si el documento vence (contrato temporal, certificado...), el panel avisa 30 días antes."));
      const cCambio = h("div", { class: "cuadricula cuadricula--2" }, h("div", { class: "campo" }, h("label", { for: "ke-antes" }, "Antes"), antes), h("div", { class: "campo" }, h("label", { for: "ke-despues" }, "Después"), despues));
      // Dos formas de dar el documento: elegir un archivo (PDF o imagen) o tomar la foto con la cámara del dispositivo.
      const foto = h("input", { id: "ke-foto", type: "file", accept: "image/*", capture: "environment", hidden: true, "aria-label": "Tomar foto del documento" });
      const nombreElegido = h("div", { class: "nota", id: "ke-elegido", role: "status" }, "Ningún archivo elegido.");
      const visorCamara = h("div", {});
      const vistaFoto = h("div", {});
      let fotoTomada = null; // foto sacada con la cámara en vivo
      const archivoElegido = () => fotoTomada ?? foto.files?.[0] ?? archivo.files?.[0] ?? null;
      const mostrarElegido = () => { const f = archivoElegido(); nombreElegido.textContent = f ? `Elegido: ${f.name || "foto"} (${Math.max(1, Math.round(f.size / 1024))} KB)` : "Ningún archivo elegido."; };
      archivo.addEventListener("change", () => { fotoTomada = null; vistaFoto.replaceChildren(); try { foto.value = ""; } catch { /* nada */ } mostrarElegido(); });
      foto.addEventListener("change", () => { fotoTomada = null; vistaFoto.replaceChildren(); try { archivo.value = ""; } catch { /* nada */ } mostrarElegido(); });
      const cArchivo = h("div", { class: "campo" },
        h("label", { for: "ke-archivo" }, "Documento (PDF o imagen, máx. 10 MB)"), archivo,
        h("div", { class: "formulario__acciones", style: "margin-top:.4rem" },
          h("button", { class: "boton boton--secundario boton--chico", type: "button", id: "ke-camara", onclick: () => tomarFoto() }, icono("camara"), "Tomar foto con la cámara")),
        visorCamara, foto, vistaFoto, nombreElegido);
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Guardar en el kárdex");
      // Cámara en vivo (sirve en computadora y en teléfono). Si el navegador no la ofrece, se usa el selector con captura.
      let flujo = null;
      function detenerCamara() { flujo?.getTracks().forEach((t) => t.stop()); flujo = null; visorCamara.replaceChildren(); window.removeEventListener("hashchange", detenerCamara); }
      async function tomarFoto() {
        error.hidden = true;
        if (!navigator.mediaDevices?.getUserMedia) { foto.click(); return; }
        detenerCamara();
        try {
          flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        } catch (err) {
          error.textContent = err?.name === "NotAllowedError" ? "El navegador no tiene permiso para usar la cámara. Permítela en el candado de la barra de direcciones, o elige un archivo."
            : err?.name === "NotFoundError" ? "No se encontró ninguna cámara en este dispositivo. Elige un archivo."
            : "No se pudo abrir la cámara. Elige un archivo.";
          error.hidden = false; return;
        }
        window.addEventListener("hashchange", detenerCamara);
        const video = h("video", { autoplay: true, playsinline: true, muted: true, style: "width:100%; max-width:34rem; border-radius:.5rem; background:#000", "aria-label": "Vista de la cámara" });
        video.srcObject = flujo; video.muted = true;
        const capturar = h("button", { class: "boton boton--primario boton--chico", type: "button", id: "ke-capturar", onclick: () => {
          if (!video.videoWidth) { error.textContent = "La cámara aún no está lista; espera un segundo."; error.hidden = false; return; }
          const lienzo = document.createElement("canvas");
          lienzo.width = video.videoWidth; lienzo.height = video.videoHeight;
          lienzo.getContext("2d").drawImage(video, 0, 0);
          lienzo.toBlob((blob) => {
            if (!blob) { error.textContent = "No se pudo tomar la foto. Intenta de nuevo."; error.hidden = false; return; }
            fotoTomada = new File([blob], `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`, { type: "image/jpeg" });
            try { archivo.value = ""; foto.value = ""; } catch { /* nada */ }
            vistaFoto.replaceChildren(h("img", { src: URL.createObjectURL(fotoTomada), alt: "Foto tomada", style: "max-width:14rem; border-radius:.5rem; margin-top:.4rem" }));
            detenerCamara(); mostrarElegido();
          }, "image/jpeg", 0.85);
        } }, icono("camara"), "Capturar");
        visorCamara.replaceChildren(video, h("div", { class: "formulario__acciones", style: "margin-top:.4rem" }, capturar,
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: detenerCamara }, "Cerrar cámara")));
      }
      function ajustar() {
        tipo.replaceChildren(...Object.entries(TIPOS_KARDEX[cat.value]).map(([v, t]) => h("option", { value: v }, t)));
        if (cat.value === "incidencia") tipo.value = "falta";
        const c = cat.value; const t = tipo.value;
        cFin.hidden = c !== "incidencia";
        cGoce.hidden = c !== "incidencia";
        cCambio.hidden = !(c === "laboral" && TIPOS_CON_CAMBIO.includes(t));
        cArchivo.hidden = c !== "documento";
        cVenc.hidden = c !== "documento";
      }
      cat.addEventListener("change", ajustar); tipo.addEventListener("change", () => { const c = cat.value, t = tipo.value; cFin.hidden = !(c === "incidencia"); cGoce.hidden = c !== "incidencia"; cCambio.hidden = !(c === "laboral" && TIPOS_CON_CAMBIO.includes(t)); });
      ajustar();
      const form = h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const falla = (t) => { error.textContent = t; error.hidden = false; };
          const f = archivoElegido();
          const { errores, valores } = validarEventoKardex({
            categoria: cat.value, tipo: tipo.value, fecha_inicio: fecha.value, fecha_fin: cFin.hidden ? "" : fechaFin.value, titulo: titulo.value, detalle: detalle.value,
            valor_anterior: antes.value, valor_nuevo: despues.value, con_goce: goce.value === "si" ? true : goce.value === "no" ? false : null,
            fecha_vencimiento: cVenc.hidden ? "" : venc.value,
          }, cat.value === "documento" && f ? { name: f.name, type: f.type, size: f.size } : null, hoyLocal());
          const primero = Object.values(errores)[0];
          if (primero) return falla(primero);
          guardar.disabled = true; guardar.setAttribute("aria-busy", "true");
          detenerCamara();
          try {
            const carga = { ...valores, empresa_id: estado.miembro.empresa_id, empleado_id: empleadoId, creado_por: estado.sesion.user.id };
            if (!carga.fecha_vencimiento) delete carga.fecha_vencimiento;
            if (cat.value === "documento") {
              const ruta = rutaArchivoKardex(estado.miembro.empresa_id, empleadoId, crypto.randomUUID(), f.type);
              const { error: errSubir } = await sb.storage.from("kardex").upload(ruta, f, { contentType: f.type, upsert: false });
              if (errSubir) throw errSubir;
              Object.assign(carga, { archivo_ruta: ruta, archivo_nombre: f.name.slice(0, 150), archivo_mime: f.type, archivo_bytes: f.size });
            }
            await q(sb.from("kardex_eventos").insert(carga));
            avisar("Guardado en el kárdex."); await cargar();
          } catch (err) { falla(mensajeDeError(err)); guardar.disabled = false; guardar.removeAttribute("aria-busy"); }
        } },
        h("h2", {}, `Agregar al kárdex de ${empleadoActual().nombre}`),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "ke-cat" }, "Categoría"), cat),
          h("div", { class: "campo" }, h("label", { for: "ke-tipo" }, "Tipo"), tipo)),
        h("div", { class: "campo" }, h("label", { for: "ke-titulo" }, "Título"), titulo),
        h("div", { class: "cuadricula cuadricula--2" }, h("div", { class: "campo" }, h("label", { for: "ke-fecha" }, "Fecha"), fecha), cFin),
        cGoce, cCambio,
        h("div", { class: "campo" }, h("label", { for: "ke-detalle" }, "Detalle"), detalle),
        cArchivo, cVenc, error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => { detenerCamara(); espacioForm.replaceChildren(); } }, "Cancelar")));
      espacioForm.replaceChildren(form);
      titulo.focus();
    }

    try {
      empleados = await q(sb.from("empleados").select("id,nombre,sede_id,estado,fecha_ingreso,fecha_baja").eq("empresa_id", eid()).order("nombre"));
    } catch (err) { if (ctx.vigente()) cont.replaceChildren(bloqueError(err, () => vistaKardex(cont, ctx))); return; }
    if (!ctx.vigente()) return;
    selEmp.replaceChildren(h("option", { value: "" }, "Elige un trabajador"),
      ...empleados.map((e) => h("option", { value: e.id, selected: e.id === empleadoId }, e.estado === "baja" ? `${e.nombre} (baja)` : e.nombre)));
    selEmp.addEventListener("change", () => { empleadoId = selEmp.value; cargar(); });
    chkAnulados.addEventListener("change", () => { verAnulados = chkAnulados.checked; if (datos) { pintarFiltros(); pintar(); } });
    pintarFiltros();
    await cargar();
  }

  // ---------- Sueldo (solo dueño y administrador) ----------
  async function vistaSueldo(cont, ctx) {
    let empleados = [];
    let empleadoId = ctx.parametros?.get("empleado") ?? "";
    let filas = [];
    const selEmp = h("select", { class: "entrada", id: "s-emp", "aria-label": "Trabajador" });
    const espacioForm = h("div", {});
    const lista = h("div", {});
    const vigenteZona = h("div", {});
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Sueldo"), h("p", {}, "Historial de salario del trabajador. Solo lo ven el dueño y los administradores.")),
        h("div", { class: "cabecera__acciones" },
          h("button", { class: "boton boton--primario", type: "button", id: "s-agregar", onclick: () => formulario() }, icono("agregar"), "Registrar salario"))),
      pestanasHistorial("sueldo", () => empleadoId),
      h("div", { class: "formulario", style: "margin-bottom:.75rem" },
        h("div", { class: "campo" }, h("label", { for: "s-emp" }, "Trabajador"), selEmp)),
      espacioForm, vigenteZona, lista);

    const empleadoActual = () => empleados.find((e) => e.id === empleadoId);
    const hoyLocal = () => fechaLocal(new Date(), tzPorSede()[empleadoActual()?.sede_id] ?? "America/Mexico_City");
    const fmtFecha = (f) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`)).replace(/\./g, "");

    async function cargar() {
      espacioForm.replaceChildren(); vigenteZona.replaceChildren();
      if (!empleadoId || !empleadoActual()) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Elige un trabajador para ver su historial de salario.")));
        return;
      }
      lista.replaceChildren(esqueletos(3));
      try {
        filas = await q(sb.from("empleado_salarios").select("*").eq("empleado_id", empleadoId).order("vigente_desde", { ascending: false }).order("creado_at", { ascending: false }).limit(500));
        if (!ctx.vigente()) return;
        pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      const items = armarSalarios(filas, hoyLocal());
      const actual = items.find((x) => x.vigente);
      vigenteZona.replaceChildren(h("div", { class: "resumen", style: "margin:.25rem 0 .5rem" },
        h("div", { class: "chip chip--ok", id: "s-vigente" }, actual ? `Salario vigente: ${formatearSalario(actual.monto, actual.periodicidad)} (desde ${fmtFecha(actual.vigente_desde)})` : "Sin salario vigente registrado")));
      if (!items.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Sin salarios registrados"), h("p", {}, "Usa «Registrar salario» para guardar el primero.")));
        return;
      }
      lista.replaceChildren(h("ul", { class: "lista" }, items.map(fila)));
    }

    function fila(it) {
      const zona = h("div", {});
      const variacion = it.variacion == null || it.anulado ? null : `${it.variacion > 0 ? "+" : ""}${String(it.variacion).replace(".", ",")} %`;
      const meta = [`desde ${fmtFecha(it.vigente_desde)}`, variacion, it.motivo].filter(Boolean).join(" · ");
      const anular = !it.anulado ? h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => formularioAnular(it, zona) }, "Anular") : null;
      return h("li", {},
        h("div", { class: "renglon" },
          h("strong", { class: "renglon__titulo", style: it.anulado ? "text-decoration:line-through; opacity:.6" : "" }, formatearSalario(it.monto, it.periodicidad)),
          h("span", { class: "renglon__texto fila__sub", title: meta }, meta),
          it.vigente && h("span", { class: "chip chip--ok" }, "Vigente"),
          it.futuro && h("span", { class: "chip chip--aviso" }, "Programado"),
          it.anulado && h("span", { class: "chip chip--rojo" }, "Anulado"),
          anular),
        it.anulado && h("div", { class: "renglon__detalle fila__sub", style: "white-space:pre-wrap" }, `Anulado: ${it.motivo_anulacion ?? ""}`),
        h("div", { class: "renglon__detalle" }, zona));
    }

    function formularioAnular(it, zona) {
      if (zona.firstChild) { zona.replaceChildren(); return; }
      const motivo = h("textarea", { class: "entrada", maxlength: "300", "aria-label": "Motivo de la anulación", placeholder: "¿Por qué se anula? (queda guardado)" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      let confirmando = false;
      const boton = h("button", { class: "boton boton--peligro boton--chico", type: "button" }, "Anular salario");
      boton.addEventListener("click", async () => {
        error.hidden = true;
        if (motivo.value.trim().length < 5) { error.textContent = "Escribe el motivo (al menos unas palabras)."; error.hidden = false; return; }
        if (!confirmando) { confirmando = true; boton.textContent = "Confirmar anulación"; setTimeout(() => { confirmando = false; boton.textContent = "Anular salario"; }, 5000); return; }
        boton.disabled = true; boton.setAttribute("aria-busy", "true");
        try {
          await q(sb.rpc("anular_salario", { p_id: it.id, p_motivo: motivo.value.trim() }));
          avisar("Salario anulado. Se conserva en el historial."); await cargar();
        } catch (err) { error.textContent = mensajeDeError(err); error.hidden = false; boton.disabled = false; boton.removeAttribute("aria-busy"); }
      });
      zona.replaceChildren(h("div", { class: "formulario" }, h("div", { class: "campo" }, motivo), error,
        h("div", { class: "formulario__acciones" }, boton, h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => zona.replaceChildren() }, "Cancelar"))));
      motivo.focus();
    }

    function formulario() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      if (!empleadoActual()) { avisar("Primero elige un trabajador.", "error"); return; }
      const monto = h("input", { class: "entrada", id: "s-monto", inputmode: "decimal", placeholder: "Por ejemplo: 260" });
      const periodicidad = h("select", { class: "entrada", id: "s-per" }, Object.entries(PERIODICIDADES_SALARIO).map(([v, t]) => h("option", { value: v }, t)));
      const desde = h("input", { class: "entrada", id: "s-desde", type: "date", value: hoyLocal() });
      const motivo = h("input", { class: "entrada", id: "s-motivo", maxlength: "500", placeholder: "Motivo (opcional): ingreso, aumento por desempeño…" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit", id: "s-guardar" }, "Guardar salario");
      const form = h("form", { class: "formulario", novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault(); error.hidden = true;
        const datos = { monto: monto.value, periodicidad: periodicidad.value, vigente_desde: desde.value };
        const falla = validarSalario(datos);
        if (falla) { error.textContent = falla; error.hidden = false; return; }
        guardar.disabled = true; guardar.setAttribute("aria-busy", "true");
        try {
          await q(sb.rpc("registrar_salario", {
            p_empleado: empleadoId, p_monto: Number(String(monto.value).replace(/[$,\s]/g, "")), p_periodicidad: periodicidad.value,
            p_vigente_desde: desde.value, p_motivo: motivo.value.trim() || null }));
          avisar("Salario guardado. También quedó anotado en el kárdex (sin el monto)."); await cargar();
        } catch (err) {
          error.textContent = err?.code === "23505" ? "Ya hay un salario con esa fecha de vigencia. Anúlalo primero o usa otra fecha." : mensajeDeError(err);
          error.hidden = false; guardar.disabled = false; guardar.removeAttribute("aria-busy");
        }
      } },
        h("h2", {}, `Registrar salario de ${empleadoActual().nombre}`),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "s-monto" }, "Monto (MXN)"), monto),
          h("div", { class: "campo" }, h("label", { for: "s-per" }, "Se paga"), periodicidad)),
        h("div", { class: "campo" }, h("label", { for: "s-desde" }, "Vigente desde"), desde),
        h("div", { class: "campo" }, h("label", { for: "s-motivo" }, "Motivo"), motivo),
        error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar")));
      espacioForm.replaceChildren(form);
      monto.focus();
    }

    try {
      empleados = await q(sb.from("empleados").select("id,nombre,sede_id,estado").eq("empresa_id", eid()).order("nombre"));
    } catch (err) { if (ctx.vigente()) cont.replaceChildren(bloqueError(err, () => vistaSueldo(cont, ctx))); return; }
    if (!ctx.vigente()) return;
    selEmp.replaceChildren(h("option", { value: "" }, "Elige un trabajador"),
      ...empleados.map((e) => h("option", { value: e.id, selected: e.id === empleadoId }, e.estado === "baja" ? `${e.nombre} (baja)` : e.nombre)));
    selEmp.addEventListener("change", () => { empleadoId = selEmp.value; cargar(); });
    await cargar();
  }

  // ---------- Expediente: avisos, vista general y documentos requeridos ----------
  function avisosExpediente(exp, fmtFecha, hayRequeridos) {
    const chips = [];
    if (exp.faltan.length) chips.push(h("div", { class: "chip chip--aviso", "data-aviso": "faltan" }, `Faltan: ${exp.faltan.map((t) => DOCUMENTOS_REQUERIBLES[t] ?? t).join(", ")}`));
    for (const v of exp.vencidos) chips.push(h("div", { class: "chip chip--rojo", "data-aviso": "vencido" }, `Vencido: ${v.titulo} (${fmtFecha(v.vence)})`));
    for (const v of exp.porVencer) chips.push(h("div", { class: "chip chip--aviso", "data-aviso": "por-vencer" }, `Vence ${v.dias === 0 ? "hoy" : v.dias === 1 ? "mañana" : `en ${v.dias} días`}: ${v.titulo}`));
    if (!chips.length && hayRequeridos) chips.push(h("div", { class: "chip chip--ok", "data-aviso": "completo" }, "Expediente completo"));
    return chips.length ? [h("div", { class: "resumen", style: "margin:.25rem 0 .5rem" }, chips)] : [];
  }

  async function vistaExpedientes(cont, ctx) {
    let filtro = "pendientes";
    const lista = h("div", {});
    const resumen = h("div", {});
    const botonesFiltro = h("div", { class: "resumen", role: "group", "aria-label": "Filtrar expedientes" });
    cont.replaceChildren(
      h("div", { class: "cabecera" }, h("div", { class: "cabecera__texto" }, h("h1", {}, "Expedientes"),
        h("p", {}, "Quién tiene documentos pendientes o por vencer"))),
      pestanasHistorial("expedientes", () => ""), resumen, botonesFiltro, lista);
    const fmtFecha = (f) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`)).replace(/\./g, "");
    lista.replaceChildren(esqueletos(4));
    let filas = [], requeridos = [];
    try {
      const [empleados, reqs, docs] = await Promise.all([
        q(sb.from("empleados").select("id,nombre,sede_id,estado").eq("empresa_id", eid()).neq("estado", "baja").order("nombre")),
        q(sb.from("documentos_requeridos").select("tipo").eq("empresa_id", eid())),
        todasLasFilas(() => sb.from("kardex_eventos").select("id,empleado_id,categoria,tipo,titulo,fecha_inicio,fecha_vencimiento,anulado,creado_at").eq("empresa_id", eid()).eq("categoria", "documento").order("id")),
      ]);
      if (!ctx.vigente()) return;
      requeridos = reqs.map((r) => r.tipo);
      const porEmpleado = new Map();
      for (const d of docs) { if (!porEmpleado.has(d.empleado_id)) porEmpleado.set(d.empleado_id, []); porEmpleado.get(d.empleado_id).push(d); }
      filas = empleados.map((e) => {
        const hoy = fechaLocal(new Date(), tzPorSede()[e.sede_id] ?? "America/Mexico_City");
        return { e, exp: estadoExpediente({ requeridos, eventos: porEmpleado.get(e.id) ?? [], hoy }) };
      });
    } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, () => vistaExpedientes(cont, ctx))); return; }

    const conPendientes = filas.filter((f) => !f.exp.completo || f.exp.porVencer.length);
    function pintar() {
      const dato = (t, v) => h("div", { class: "chip" }, `${t}: ${v}`);
      resumen.replaceChildren(h("div", { class: "resumen", style: "margin:.25rem 0 .5rem" },
        dato("Trabajadores", filas.length), dato("Con pendientes", conPendientes.length),
        dato("Documentos vencidos", filas.reduce((t, f) => t + f.exp.vencidos.length, 0)),
        dato("Por vencer", filas.reduce((t, f) => t + f.exp.porVencer.length, 0))));
      const boton = (id, texto) => h("button", { class: "boton boton--secundario boton--chico", type: "button", "aria-pressed": String(filtro === id), onclick: () => { filtro = id; pintar(); } }, texto);
      botonesFiltro.replaceChildren(boton("pendientes", `Con pendientes (${conPendientes.length})`), boton("todos", `Todos (${filas.length})`));
      const mostrar = filtro === "pendientes" ? conPendientes : filas;
      if (!requeridos.length && !conPendientes.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Aún no hay documentos requeridos"),
          h("p", {}, puedeAdministrar() ? "Elige qué documentos pides a todos en Administrar → Expediente." : "El dueño o un administrador elige qué documentos se piden a todos.")));
        return;
      }
      if (!mostrar.length) { lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Todo en orden"), h("p", {}, "Ningún expediente tiene pendientes."))); return; }
      lista.replaceChildren(h("ul", { class: "lista" }, mostrar.map(({ e, exp }) => h("li", {},
        h("div", { class: "renglon" },
          h("strong", { class: "renglon__titulo" }, e.nombre),
          h("a", { class: "boton boton--secundario boton--chico", href: `#/kardex?empleado=${encodeURIComponent(e.id)}` }, "Abrir kárdex")),
        h("div", { class: "renglon__detalle" }, avisosExpediente(exp, fmtFecha, requeridos.length > 0))))));
    }
    pintar();
  }

  // Administrar → Expediente: qué documentos se piden a todos los trabajadores.
  async function pintarExpedienteAdmin(zona, ctx) {
    zona.replaceChildren(esqueletos(2));
    let actuales;
    try { actuales = (await q(sb.from("documentos_requeridos").select("tipo").eq("empresa_id", eid()))).map((r) => r.tipo); }
    catch (err) { zona.replaceChildren(bloqueError(err, () => pintarExpedienteAdmin(zona, ctx))); return; }
    const cajas = Object.entries(DOCUMENTOS_REQUERIBLES).map(([tipo, texto]) => ({
      tipo, caja: h("input", { type: "checkbox", id: `req-${tipo}`, checked: actuales.includes(tipo) }), texto }));
    const guardar = h("button", { class: "boton boton--primario", type: "button", id: "req-guardar" }, "Guardar");
    guardar.addEventListener("click", async () => {
      const quiero = cajas.filter((c) => c.caja.checked).map((c) => c.tipo);
      const quitar = actuales.filter((t) => !quiero.includes(t));
      const poner = quiero.filter((t) => !actuales.includes(t));
      guardar.disabled = true; guardar.setAttribute("aria-busy", "true");
      try {
        if (quitar.length) await q(sb.from("documentos_requeridos").delete().eq("empresa_id", eid()).in("tipo", quitar));
        if (poner.length) await q(sb.from("documentos_requeridos").insert(poner.map((tipo) => ({ empresa_id: eid(), tipo, creado_por: estado.sesion.user.id }))));
        actuales = quiero;
        avisar("Listo: se guardaron los documentos requeridos.");
      } catch (err) { avisar(mensajeDeError(err), "error"); }
      guardar.disabled = false; guardar.removeAttribute("aria-busy");
    });
    zona.replaceChildren(h("div", { class: "formulario" },
      h("h2", {}, "Documentos que pides a todos"),
      h("p", { class: "nota" }, "El panel avisa en el Kárdex y en Expedientes quién todavía no tiene alguno de estos documentos. Los vencimientos se capturan al subir cada documento."),
      ...cajas.map((c) => h("label", { class: "nota", style: "display:flex; gap:.5rem; align-items:center; margin:.3rem 0" }, c.caja, c.texto)),
      h("div", { class: "formulario__acciones" }, guardar)));
  }

  // ---------- Vacaciones ----------
  async function vistaVacaciones(cont, ctx) {
    let empleados = [];
    let empleadoId = ctx.parametros?.get("empleado") ?? "";
    let filas = [];
    const selEmp = h("select", { class: "entrada", id: "v-emp", "aria-label": "Trabajador" });
    const espacioForm = h("div", {});
    const saldoZona = h("div", {});
    const lista = h("div", {});
    cont.replaceChildren(
      h("div", { class: "cabecera" },
        h("div", { class: "cabecera__texto" }, h("h1", {}, "Vacaciones"), h("p", {}, "Saldo, solicitudes y aprobación")),
        h("div", { class: "cabecera__acciones" },
          h("button", { class: "boton boton--primario", type: "button", id: "v-agregar", onclick: () => formulario() }, icono("agregar"), "Registrar solicitud"))),
      pestanasHistorial("vacaciones", () => empleadoId),
      h("div", { class: "formulario", style: "margin-bottom:.75rem" }, h("div", { class: "campo" }, h("label", { for: "v-emp" }, "Trabajador"), selEmp)),
      espacioForm, saldoZona, lista);

    const empleadoActual = () => empleados.find((e) => e.id === empleadoId);
    const hoyLocal = () => fechaLocal(new Date(), tzPorSede()[empleadoActual()?.sede_id] ?? "America/Mexico_City");
    const fmtFecha = (f) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`)).replace(/\./g, "");
    const saldoActual = () => saldoVacaciones({ fecha_ingreso: empleadoActual()?.fecha_ingreso, solicitudes: filas, hoy: hoyLocal() });

    async function cargar() {
      espacioForm.replaceChildren(); saldoZona.replaceChildren();
      if (!empleadoId || !empleadoActual()) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("p", {}, "Elige un trabajador para ver sus vacaciones.")));
        return;
      }
      lista.replaceChildren(esqueletos(3));
      try {
        filas = await q(sb.from("vacaciones_solicitudes").select("*").eq("empleado_id", empleadoId).order("fecha_inicio", { ascending: false }).limit(500));
        if (!ctx.vigente()) return;
        pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      const sd = saldoActual();
      const dato = (t, v, extra = "") => h("div", { class: `chip${extra}` }, `${t}: ${v}`);
      if (sd.sinFecha) {
        saldoZona.replaceChildren(h("p", { class: "nota", id: "v-sin-fecha", style: "margin:.25rem 0 .5rem" }, "Este trabajador no tiene fecha de ingreso, por eso no se puede calcular su saldo. Captúrala en Equipo."));
      } else {
        saldoZona.replaceChildren(h("div", { class: "resumen", style: "margin:.25rem 0 .5rem", id: "v-saldo" },
          dato("Antigüedad", `${sd.anios} ${sd.anios === 1 ? "año" : "años"}`),
          dato("Acumulado por ley", `${sd.derecho} días`),
          dato("Aprobados", `${sd.aprobados} días`),
          dato("Disponible", `${sd.disponible} días`, sd.disponible < 0 ? " chip--rojo" : " chip--ok"),
          sd.pendientes ? dato("Pendientes de aprobar", `${sd.pendientes} días`, " chip--aviso") : null,
          sd.proximoAniversario ? dato("Próximo aniversario", `${fmtFecha(sd.proximoAniversario)} (+${sd.diasDelProximoAnio} días)`) : null));
      }
      if (!filas.length) { lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Sin solicitudes"), h("p", {}, "Usa «Registrar solicitud» para guardar la primera."))); return; }
      lista.replaceChildren(h("ul", { class: "lista" }, filas.map(fila)));
    }

    function fila(it) {
      const zona = h("div", {});
      const meta = [`${fmtFecha(it.fecha_inicio)} al ${fmtFecha(it.fecha_fin)}`, `${it.dias} ${it.dias === 1 ? "día" : "días"}`, it.comentario].filter(Boolean).join(" · ");
      const chip = { pendiente: " chip--aviso", aprobada: " chip--ok", rechazada: " chip--rojo", cancelada: " chip--baja" }[it.estado] ?? "";
      const acciones = [];
      if (puedeAdministrar() && it.estado === "pendiente") {
        acciones.push(h("button", { class: "boton boton--primario boton--chico", type: "button", "data-accion": "aprobar", onclick: (ev) => resolver(it, true, ev.currentTarget) }, "Aprobar"),
          h("button", { class: "boton boton--secundario boton--chico", type: "button", "data-accion": "rechazar", onclick: () => formularioMotivo(it, zona, "rechazar") }, "Rechazar"));
      }
      if (puedeAdministrar() && ["pendiente", "aprobada"].includes(it.estado)) {
        acciones.push(h("button", { class: "boton boton--secundario boton--chico", type: "button", "data-accion": "cancelar", onclick: () => formularioMotivo(it, zona, "cancelar") }, "Cancelar"));
      }
      return h("li", {},
        h("div", { class: "renglon" },
          h("span", { class: `chip${chip}` }, ETIQUETA_ESTADO_VACACIONES[it.estado] ?? it.estado),
          h("strong", { class: "renglon__titulo", title: meta, style: ["rechazada", "cancelada"].includes(it.estado) ? "text-decoration:line-through; opacity:.6" : "" }, meta),
          ...acciones),
        it.comentario_resolucion && h("div", { class: "renglon__detalle fila__sub", style: "white-space:pre-wrap" }, `${it.estado === "rechazada" ? "Rechazada" : it.estado === "cancelada" ? "Cancelada" : "Nota"}: ${it.comentario_resolucion}`),
        h("div", { class: "renglon__detalle" }, zona));
    }

    async function resolver(it, aprobar, boton, comentario = null) {
      if (boton) { boton.disabled = true; boton.setAttribute("aria-busy", "true"); }
      try {
        await q(sb.rpc("resolver_vacaciones", { p_id: it.id, p_aprobar: aprobar, p_comentario: comentario }));
        avisar(aprobar ? "Aprobada. Quedó anotada en el kárdex." : "Solicitud rechazada."); await cargar();
      } catch (err) { avisar(mensajeDeError(err), "error"); if (boton) { boton.disabled = false; boton.removeAttribute("aria-busy"); } }
    }

    function formularioMotivo(it, zona, que) {
      if (zona.firstChild) { zona.replaceChildren(); return; }
      const cancelar = que === "cancelar";
      const motivo = h("textarea", { class: "entrada", maxlength: "300", "aria-label": cancelar ? "Motivo de la cancelación" : "Motivo del rechazo", placeholder: cancelar ? "¿Por qué se cancela? (queda guardado)" : "¿Por qué se rechaza? (queda guardado)" });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      let confirmando = false;
      const etiqueta = cancelar ? "Cancelar vacaciones" : "Rechazar solicitud";
      const boton = h("button", { class: "boton boton--peligro boton--chico", type: "button" }, etiqueta);
      boton.addEventListener("click", async () => {
        error.hidden = true;
        if (motivo.value.trim().length < 3) { error.textContent = "Escribe el motivo (al menos unas palabras)."; error.hidden = false; return; }
        if (cancelar && !confirmando) { confirmando = true; boton.textContent = "Confirmar cancelación"; setTimeout(() => { confirmando = false; boton.textContent = etiqueta; }, 5000); return; }
        boton.disabled = true; boton.setAttribute("aria-busy", "true");
        try {
          if (cancelar) { await q(sb.rpc("cancelar_vacaciones", { p_id: it.id, p_motivo: motivo.value.trim() })); avisar("Vacaciones canceladas."); await cargar(); }
          else await resolver(it, false, null, motivo.value.trim());
        } catch (err) { error.textContent = mensajeDeError(err); error.hidden = false; boton.disabled = false; boton.removeAttribute("aria-busy"); }
      });
      zona.replaceChildren(h("div", { class: "formulario" }, h("div", { class: "campo" }, motivo), error,
        h("div", { class: "formulario__acciones" }, boton, h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => zona.replaceChildren() }, "Volver"))));
      motivo.focus();
    }

    function formulario() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      if (!empleadoActual()) { avisar("Primero elige un trabajador.", "error"); return; }
      const hoy = hoyLocal();
      const inicio = h("input", { class: "entrada", id: "v-inicio", type: "date", value: hoy });
      const fin = h("input", { class: "entrada", id: "v-fin", type: "date", value: hoy });
      const dias = h("input", { class: "entrada", id: "v-dias", inputmode: "numeric", value: String(Math.max(1, diasLaborablesDeRango(hoy, hoy))) });
      const comentario = h("input", { class: "entrada", id: "v-comentario", maxlength: "500", placeholder: "Comentario (opcional)" });
      const aprobar = puedeAdministrar() ? h("input", { type: "checkbox", id: "v-aprobar", checked: true }) : null;
      const aviso = h("p", { class: "nota", id: "v-aviso", hidden: true });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit", id: "v-guardar" }, "Guardar solicitud");
      function sugerir() {
        const n = diasLaborablesDeRango(inicio.value, fin.value);
        if (n) dias.value = String(n);
        revisar();
      }
      function revisar() {
        const sd = saldoActual(); const n = Number(dias.value);
        aviso.hidden = sd.sinFecha || !(n > sd.disponible);
        aviso.textContent = `Ojo: pide ${n} días y el saldo disponible es ${sd.disponible}. Se puede guardar de todos modos si la empresa lo concede.`;
      }
      inicio.addEventListener("change", sugerir); fin.addEventListener("change", sugerir); dias.addEventListener("input", revisar);
      const form = h("form", { class: "formulario", novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault(); error.hidden = true;
        const falla = validarSolicitudVacaciones({ inicio: inicio.value, fin: fin.value, dias: dias.value });
        if (falla) { error.textContent = falla; error.hidden = false; return; }
        guardar.disabled = true; guardar.setAttribute("aria-busy", "true");
        try {
          await q(sb.rpc("solicitar_vacaciones", { p_empleado: empleadoId, p_inicio: inicio.value, p_fin: fin.value, p_dias: Number(dias.value),
            p_comentario: comentario.value.trim() || null, p_aprobar: !!aprobar?.checked }));
          avisar(aprobar?.checked ? "Vacaciones aprobadas y anotadas en el kárdex." : "Solicitud guardada; falta que la apruebe el dueño o un administrador."); await cargar();
        } catch (err) {
          error.textContent = /exclusion|conflicts|traslap/i.test(err?.message ?? "") || err?.code === "23P01" ? "Ya hay vacaciones pendientes o aprobadas que se empalman con esas fechas." : mensajeDeError(err);
          error.hidden = false; guardar.disabled = false; guardar.removeAttribute("aria-busy");
        }
      } },
        h("h2", {}, `Registrar vacaciones de ${empleadoActual().nombre}`),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "v-inicio" }, "Primer día"), inicio),
          h("div", { class: "campo" }, h("label", { for: "v-fin" }, "Último día"), fin)),
        h("div", { class: "campo" }, h("label", { for: "v-dias" }, "Días que se descuentan"), dias,
          h("p", { class: "nota" }, "Se sugieren los días del periodo sin domingos; cámbialo si el trabajador descansa otro día.")),
        aviso,
        h("div", { class: "campo" }, h("label", { for: "v-comentario" }, "Comentario"), comentario),
        aprobar && h("label", { class: "nota", style: "display:flex; gap:.5rem; align-items:center; margin:.3rem 0" }, aprobar, "Aprobar de una vez"),
        error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar")));
      espacioForm.replaceChildren(form);
      revisar();
      inicio.focus();
    }

    try {
      empleados = await q(sb.from("empleados").select("id,nombre,sede_id,estado,fecha_ingreso").eq("empresa_id", eid()).order("nombre"));
    } catch (err) { if (ctx.vigente()) cont.replaceChildren(bloqueError(err, () => vistaVacaciones(cont, ctx))); return; }
    if (!ctx.vigente()) return;
    selEmp.replaceChildren(h("option", { value: "" }, "Elige un trabajador"),
      ...empleados.map((e) => h("option", { value: e.id, selected: e.id === empleadoId }, e.estado === "baja" ? `${e.nombre} (baja)` : e.nombre)));
    selEmp.addEventListener("change", () => { empleadoId = selEmp.value; cargar(); });
    await cargar();
  }

  // Dos pestañas hermanas: las checadas del trabajador (Historial) y su expediente (Kárdex).
  function pestanasHistorial(actual, empleadoDe) {
    const enlace = (id, texto) => h("a", { class: "boton boton--secundario boton--chico", "aria-pressed": String(actual === id),
      href: `#/${id}`, onclick: (ev) => { const e = empleadoDe(); if (e) { ev.preventDefault(); location.hash = `#/${id}?empleado=${encodeURIComponent(e)}`; } } }, texto);
    return h("div", { class: "resumen" }, enlace("historial", "Checadas"), enlace("kardex", "Kárdex"),
      puedeResolver() && enlace("vacaciones", "Vacaciones"), puedeResolver() && enlace("expedientes", "Expedientes"), puedeAdministrar() && enlace("sueldo", "Sueldo"));
  }

  // ---------- Administrar ----------
  async function llamarAdministrar(cuerpo) {
    const { data } = await sb.auth.getSession();
    const r = await fetch(`${url}/functions/v1/administrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}`, apikey: key },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "No se pudo completar la operación.");
    return j;
  }

  async function cambiarEmpresa(id) {
    try { localStorage.setItem("rc:empresa", id); } catch { /* sin almacenamiento */ }
    location.hash = "#/hoy";
    await arrancarConSesion();
  }

  function selectorEmpresa() {
    if (estado.membresias.length < 2) return null;
    return h("div", { class: "campo", style: "max-width:22rem" },
      h("label", { for: "sel-empresa" }, "Empresa activa"),
      h("select", { class: "entrada", id: "sel-empresa", onchange: (e) => cambiarEmpresa(e.target.value) },
        estado.membresias.map((m) => h("option", { value: m.empresa_id, selected: m.empresa_id === estado.miembro?.empresa_id }, `${m.empresa} (${ROLES[m.rol]})`))));
  }

  function bloqueCredencial({ correo, clave, yaExistia, titulo }) {
    if (yaExistia) {
      return h("div", { class: "invitacion", style: "margin-top:.75rem" },
        h("p", {}, `${correo} ya tenía una cuenta: quedó agregado y entra con su contraseña de siempre.`));
    }
    return h("div", { class: "invitacion", style: "margin-top:.75rem" },
      h("p", {}, h("strong", {}, titulo ?? "Cuenta lista")),
      h("p", {}, "Correo: ", h("strong", {}, correo)),
      h("p", {}, "Contraseña temporal: ", h("code", {}, clave)),
      h("p", { class: "nota" }, "Se muestra una sola vez. Pásasela a la persona; al entrar, la app le pide crear la suya."),
      h("div", { class: "invitacion__acciones" },
        h("button", { class: "boton boton--secundario", type: "button", onclick: () => copiar(clave, "Contraseña") }, icono("copiar"), "Copiar contraseña")));
  }

  function opcionesSedes(marcadas = []) {
    if (!estado.sedes.length) return { nodo: h("p", { class: "nota" }, "Esta empresa aún no tiene sedes."), marcadas: () => [] };
    const cajas = estado.sedes.map((x) => h("input", { type: "checkbox", value: x.id, checked: marcadas.includes(x.id) }));
    return {
      nodo: h("fieldset", { class: "opciones" }, h("legend", { class: "campo__etiqueta" }, "Sedes que ve"),
        estado.sedes.map((x, n) => h("label", { class: "opcion" }, cajas[n], x.nombre))),
      marcadas: () => cajas.filter((c) => c.checked).map((c) => c.value),
    };
  }

  async function vistaAdministrar(cont, ctx) {
    const verUsuarios = puedeAdministrar();
    const verEmpresas = estado.plataforma;
    const opciones = [];
    if (verUsuarios) opciones.push(["usuarios", "Usuarios", pintarUsuarios], ["lugares", "Lugares", pintarLugares], ["horarios", "Horarios", pintarHorarios], ["expediente", "Expediente", pintarExpedienteAdmin], ["respaldo", "Respaldo", pintarRespaldo]);
    if (verEmpresas) opciones.push(["empresas", "Empresas", pintarEmpresas]);
    let pestana = ctx.parametros?.get("p");
    if (!opciones.some(([id]) => id === pestana)) pestana = opciones[0][0];
    const zona = h("div", {});
    const botones = opciones.map(([id, texto]) => h("button", { class: "boton boton--secundario boton--chico", type: "button", "data-pestana": id, "aria-pressed": String(pestana === id),
      onclick: () => { pestana = id; for (const b of botones) b.setAttribute("aria-pressed", String(b.dataset.pestana === id)); mostrar(); } }, texto));
    const subtitulo = [verUsuarios && `Usuarios, sedes y horarios de ${estado.empresa?.nombre ?? "tu empresa"}`, verEmpresas && "empresas de la plataforma"].filter(Boolean).join(" · ");
    cont.replaceChildren(
      h("div", { class: "cabecera" }, h("div", { class: "cabecera__texto" }, h("h1", {}, "Administrar"), h("p", {}, subtitulo))),
      selectorEmpresa(), opciones.length > 1 ? h("div", { class: "resumen" }, botones) : null, zona);
    function mostrar() { opciones.find(([id]) => id === pestana)[2](zona, ctx); }
    mostrar();
  }

  async function pintarUsuarios(zona, ctx) {
    const actor = estado.miembro.rol;
    const lista = h("div", {});
    const espacioForm = h("div", {});
    zona.replaceChildren(
      h("div", { class: "formulario__acciones", style: "margin-bottom:.75rem" },
        h("button", { class: "boton boton--primario", type: "button", onclick: () => formulario() }, icono("agregar"), "Agregar usuario")),
      espacioForm, lista);
    let usuarios = [];

    async function cargar() {
      lista.replaceChildren(esqueletos(3));
      try {
        usuarios = await q(sb.rpc("miembros_de_empresa", { p_empresa: eid() }));
        if (ctx.vigente()) pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      lista.replaceChildren(h("ul", { class: "lista" }, usuarios.map(filaUsuario)));
    }

    function filaUsuario(u) {
      const detalle = h("div", { class: "detalle", hidden: true });
      const id = `us-${u.miembro_id}`;
      detalle.id = id;
      const fila = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": id,
        onclick: () => {
          const abierto = fila.getAttribute("aria-expanded") === "true";
          fila.setAttribute("aria-expanded", String(!abierto)); detalle.hidden = abierto;
          if (!abierto) pintarAcciones(u, detalle);
        } },
        h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(u.nombre || u.correo)),
        h("span", { style: "min-width:0" },
          h("div", { class: "fila__nombre" }, u.nombre || u.correo),
          u.nombre && h("div", { class: "fila__sub" }, u.correo)),
        h("span", { class: "fila__fin" },
          h("span", { class: "chip" }, ROLES[u.rol] ?? u.rol),
          !u.activo && h("span", { class: "chip chip--baja" }, "Baja")),
        h("span", { class: "fila__flecha" }, icono("flecha")));
      return h("li", {}, fila, detalle);
    }

    function pintarAcciones(u, cuerpo) {
      const soyYo = u.user_id === estado.sesion.user.id;
      if (soyYo) { cuerpo.replaceChildren(h("p", { style: "margin-top:.75rem" }, "Eres tú. Tu contraseña se cambia en Cuenta.")); return; }
      if (!puedeGestionarRol(actor, u.rol)) { cuerpo.replaceChildren(h("p", { style: "margin-top:.75rem" }, "Solo el dueño puede cambiar a esta persona.")); return; }
      const rol = h("select", { class: "entrada", id: `rol-${u.miembro_id}` }, rolesAsignables(actor).map((r) => h("option", { value: r, selected: r === u.rol }, ROLES[r])));
      const nota = h("p", { class: "nota" }, DESCRIPCION_ROL[u.rol] ?? "");
      const sedes = opcionesSedes(u.sedes ?? []);
      const cajaSedes = h("div", { hidden: rol.value !== "supervisor" }, sedes.nodo);
      rol.addEventListener("change", () => { nota.textContent = DESCRIPCION_ROL[rol.value] ?? ""; cajaSedes.hidden = rol.value !== "supervisor"; });
      const zonaResultado = h("div", {});
      const guardar = h("button", { class: "boton boton--primario boton--chico", type: "button",
        onclick: async () => {
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            await llamarAdministrar({ accion: "cambiar_rol", miembro_id: u.miembro_id, rol: rol.value, sede_ids: rol.value === "supervisor" ? sedes.marcadas() : [] });
            avisar("Cambios guardados."); await cargar();
          } catch (err) { avisar(mensajeDeError(err), "error"); guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } }, "Guardar cambios");
      const reiniciar = h("button", { class: "boton boton--secundario boton--chico", type: "button",
        onclick: async () => {
          reiniciar.setAttribute("aria-busy", "true"); reiniciar.disabled = true;
          try {
            const r = await llamarAdministrar({ accion: "reiniciar_clave", miembro_id: u.miembro_id });
            zonaResultado.replaceChildren(bloqueCredencial({ correo: u.correo, clave: r.clave_temporal, titulo: "Contraseña reiniciada" }));
          } catch (err) { avisar(mensajeDeError(err), "error"); }
          finally { reiniciar.removeAttribute("aria-busy"); reiniciar.disabled = false; }
        } }, "Reiniciar contraseña");
      let confirmando = false;
      const baja = h("button", { class: `boton boton--chico ${u.activo ? "boton--peligro" : "boton--secundario"}`, type: "button",
        onclick: async () => {
          if (u.activo && !confirmando) { confirmando = true; baja.textContent = "Confirmar baja"; setTimeout(() => { confirmando = false; baja.textContent = "Dar de baja"; }, 5000); return; }
          baja.disabled = true;
          try { await llamarAdministrar({ accion: "cambiar_activo", miembro_id: u.miembro_id, activo: !u.activo }); avisar(u.activo ? "Usuario dado de baja." : "Usuario reactivado."); await cargar(); }
          catch (err) { avisar(mensajeDeError(err), "error"); baja.disabled = false; }
        } }, u.activo ? "Dar de baja" : "Reactivar");
      cuerpo.replaceChildren(h("div", { style: "display:grid; gap:.75rem; padding-top:.75rem" },
        h("div", { class: "campo", style: "max-width:22rem" }, h("label", { for: `rol-${u.miembro_id}` }, "Rol"), rol, nota),
        cajaSedes,
        h("div", { class: "formulario__acciones" }, guardar, reiniciar, baja), zonaResultado));
    }

    function formulario() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      const correo = h("input", { class: "entrada", id: "u-correo", type: "email", inputmode: "email", autocomplete: "off", required: true });
      const nombre = h("input", { class: "entrada", id: "u-nombre", autocomplete: "off", required: true });
      const asignables = rolesAsignables(actor);
      const rol = h("select", { class: "entrada", id: "u-rol" }, asignables.map((r) => h("option", { value: r }, ROLES[r])));
      const nota = h("p", { class: "nota" }, DESCRIPCION_ROL[asignables[0]] ?? "");
      const sedes = opcionesSedes([]);
      const cajaSedes = h("div", { hidden: true }, sedes.nodo);
      rol.addEventListener("change", () => { nota.textContent = DESCRIPCION_ROL[rol.value] ?? ""; cajaSedes.hidden = rol.value !== "supervisor"; });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const resultado = h("div", {});
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Crear usuario");
      espacioForm.replaceChildren(h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const falla = (t) => { error.textContent = t; error.hidden = false; };
          if (nombre.value.trim().length < 2) return falla("Escribe el nombre de la persona.");
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim())) return falla("Escribe un correo válido.");
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            const r = await llamarAdministrar({ accion: "crear_usuario", empresa_id: eid(), correo: correo.value.trim(), nombre: nombre.value.trim(), rol: rol.value, sede_ids: rol.value === "supervisor" ? sedes.marcadas() : [] });
            resultado.replaceChildren(bloqueCredencial({ correo: r.correo, clave: r.clave_temporal, yaExistia: r.ya_existia, titulo: "Usuario creado" }));
            correo.value = nombre.value = ""; guardar.hidden = true;
            await cargar();
          } catch (err) { falla(mensajeDeError(err)); }
          finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h2", {}, "Nuevo usuario"),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "u-nombre" }, "Nombre"), nombre),
          h("div", { class: "campo" }, h("label", { for: "u-correo" }, "Correo"), correo)),
        h("div", { class: "campo", style: "max-width:22rem" }, h("label", { for: "u-rol" }, "Rol"), rol, nota),
        cajaSedes, error, resultado,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cerrar"))));
      nombre.focus();
    }
    await cargar();
  }

  async function pintarEmpresas(zona, ctx) {
    const lista = h("div", {});
    const espacioForm = h("div", {});
    zona.replaceChildren(
      h("div", { class: "formulario__acciones", style: "margin-bottom:.75rem" },
        h("button", { class: "boton boton--primario", type: "button", onclick: () => formulario() }, icono("agregar"), "Nueva empresa")),
      espacioForm, lista);

    async function cargar() {
      lista.replaceChildren(esqueletos(3));
      try {
        const { empresas } = await llamarAdministrar({ accion: "listar_empresas" });
        if (ctx.vigente()) lista.replaceChildren(h("ul", { class: "lista" }, empresas.map(filaEmpresa)));
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function filaEmpresa(e) {
      const detalle = h("div", { class: "detalle", hidden: true });
      const id = `emp-${e.id}`; detalle.id = id;
      const actual = estado.miembro?.empresa_id === e.id;
      const fila = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": id,
        onclick: () => { const ab = fila.getAttribute("aria-expanded") === "true"; fila.setAttribute("aria-expanded", String(!ab)); detalle.hidden = ab; if (!ab) pintarDetalle(e, detalle, actual); } },
        h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(e.nombre)),
        h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, e.nombre),
          h("div", { class: "fila__sub" }, `${e.usuarios} ${e.usuarios === 1 ? "usuario" : "usuarios"} · ${e.empleados} ${e.empleados === 1 ? "empleado" : "empleados"}`)),
        h("span", { class: "fila__fin" }, actual && h("span", { class: "chip chip--ok" }, "Activa")),
        h("span", { class: "fila__flecha" }, icono("flecha")));
      return h("li", {}, fila, detalle);
    }

    function pintarDetalle(e, cuerpo, actual) {
      const nombre = h("input", { class: "entrada", value: e.nombre, "aria-label": "Nombre de la empresa" });
      const entrar = h("button", { class: "boton boton--primario boton--chico", type: "button",
        onclick: async () => {
          entrar.setAttribute("aria-busy", "true"); entrar.disabled = true;
          try { await llamarAdministrar({ accion: "unirme_a_empresa", empresa_id: e.id }); avisar("Quedaste como administrador de esa empresa."); await cambiarEmpresa(e.id); }
          catch (err) { avisar(mensajeDeError(err), "error"); entrar.removeAttribute("aria-busy"); entrar.disabled = false; }
        } }, actual ? "Ya estás en esta empresa" : "Entrar a esta empresa");
      if (actual) entrar.disabled = true;
      const renombrar = h("button", { class: "boton boton--secundario boton--chico", type: "button",
        onclick: async () => {
          try { await llamarAdministrar({ accion: "renombrar_empresa", empresa_id: e.id, nombre: nombre.value }); avisar("Nombre actualizado."); await cargar(); }
          catch (err) { avisar(mensajeDeError(err), "error"); }
        } }, "Guardar nombre");
      cuerpo.replaceChildren(h("div", { style: "display:grid; gap:.75rem; padding-top:.75rem" },
        h("p", { class: "nota" }, "Al entrar quedas como administrador de esa empresa y queda constancia en la bitácora."),
        h("div", { class: "formulario__acciones" }, entrar),
        h("div", { class: "campo", style: "max-width:22rem" }, h("label", {}, "Nombre"), nombre), renombrar));
    }

    function formulario() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      const nombre = h("input", { class: "entrada", id: "e-nombre", autocomplete: "off", required: true });
      const dueno = h("input", { class: "entrada", id: "e-dueno", autocomplete: "off", required: true });
      const correo = h("input", { class: "entrada", id: "e-correo", type: "email", inputmode: "email", autocomplete: "off", required: true });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const resultado = h("div", {});
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Crear empresa");
      espacioForm.replaceChildren(h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const falla = (t) => { error.textContent = t; error.hidden = false; };
          if (nombre.value.trim().length < 2) return falla("Escribe el nombre de la empresa.");
          if (dueno.value.trim().length < 2) return falla("Escribe el nombre del dueño.");
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo.value.trim())) return falla("Escribe un correo válido para el dueño.");
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            const r = await llamarAdministrar({ accion: "crear_empresa", nombre: nombre.value.trim(), nombre_dueno: dueno.value.trim(), correo_dueno: correo.value.trim() });
            resultado.replaceChildren(bloqueCredencial({ correo: r.correo, clave: r.clave_temporal, yaExistia: r.ya_existia, titulo: "Empresa creada" }));
            nombre.value = dueno.value = correo.value = ""; guardar.hidden = true;
            await cargar();
          } catch (err) { falla(mensajeDeError(err)); }
          finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h2", {}, "Nueva empresa"),
        h("div", { class: "campo" }, h("label", { for: "e-nombre" }, "Nombre de la empresa"), nombre),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "e-dueno" }, "Nombre del dueño"), dueno),
          h("div", { class: "campo" }, h("label", { for: "e-correo" }, "Correo del dueño"), correo)),
        error, resultado,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cerrar"))));
      nombre.focus();
    }
    await cargar();
  }

  // ---------- Lugares: sedes y geocercas ----------
  async function refrescarSedes() {
    estado.sedes = (await q(sb.from("sedes").select("id,nombre,zona_horaria,activa").eq("empresa_id", eid()).order("nombre"))).filter((x) => x.activa);
  }

  function selectorSelfie(valor, idCampo, conHeredar) {
    const actual = valor === true ? "si" : valor === false ? "no" : "heredar";
    return h("select", { class: "entrada", id: idCampo },
      ...(conHeredar ? [h("option", { value: "heredar", selected: actual === "heredar" }, "Igual que la empresa")] : []),
      h("option", { value: "si", selected: actual === "si" }, "Sí, pedir y guardar la selfie"),
      h("option", { value: "no", selected: actual === "no" }, "No pedir selfie"));
  }

  async function pintarLugares(zona, ctx) {
    const zonaSelfie = h("div", {});
    const lista = h("div", {});
    const espacioForm = h("div", {});
    zona.replaceChildren(
      h("p", { class: "nota", style: "margin-bottom:.75rem" }, "Cada sede tiene su zona horaria y una o más geocercas. Por WhatsApp solo se acepta un registro hecho dentro de una geocerca activa."),
      h("div", { class: "formulario__acciones", style: "margin-bottom:.75rem" },
        h("button", { class: "boton boton--primario", type: "button", onclick: () => formularioSede() }, icono("agregar"), "Agregar sede")),
      zonaSelfie, espacioForm, lista);
    let sedes = []; let geocercas = [];

    // Selfie: solo dueño y administrador deciden si se pide (y por tanto si se guarda).
    async function pintarSelfieEmpresa() {
      try {
        const emp = await q(sb.from("empresas").select("selfie_requerida").eq("id", eid()).single());
        const sel = selectorSelfie(emp.selfie_requerida, "emp-selfie", false);
        const guardarS = h("button", { class: "boton boton--secundario boton--chico", type: "button",
          onclick: async () => {
            guardarS.disabled = true; guardarS.setAttribute("aria-busy", "true");
            try { await q(sb.from("empresas").update({ selfie_requerida: sel.value === "si" }).eq("id", eid())); avisar("Listo: se guardó la opción de la selfie."); }
            catch (err) { avisar(mensajeDeError(err), "error"); }
            guardarS.disabled = false; guardarS.removeAttribute("aria-busy");
          } }, "Guardar");
        zonaSelfie.replaceChildren(h("div", { class: "formulario", style: "margin-bottom:.75rem" },
          h("h3", {}, "Selfie en cada registro"),
          h("div", { class: "campo" }, h("label", { for: "emp-selfie" }, "¿Pedir y guardar la selfie?"), sel,
            h("small", {}, "Si dices «No», el bot ya no pide la foto y no se guarda ninguna. Los registros anteriores conservan la suya. Cada sede puede cambiarlo.")),
          h("div", { class: "formulario__acciones" }, guardarS)));
      } catch (err) { zonaSelfie.replaceChildren(); }
    }
    pintarSelfieEmpresa();

    async function cargar() {
      lista.replaceChildren(esqueletos(2));
      try {
        [sedes, geocercas] = await Promise.all([
          q(sb.from("sedes").select("id,nombre,direccion,zona_horaria,activa,selfie_requerida").eq("empresa_id", eid()).order("nombre")),
          q(sb.from("geocercas").select("id,sede_id,nombre,lat,lng,radio_m,activa").eq("empresa_id", eid()).order("creado_at")),
        ]);
        await refrescarSedes();
        if (ctx.vigente()) pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      if (!sedes.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Aún no hay sedes"),
          h("p", {}, "Crea la primera sede y ponle su geocerca; sin eso nadie puede registrarse por WhatsApp.")));
        return;
      }
      lista.replaceChildren(h("ul", { class: "lista" }, sedes.map(filaSede)));
    }

    function filaSede(s) {
      const propias = geocercas.filter((g) => g.sede_id === s.id);
      const activas = propias.filter((g) => g.activa).length;
      const detalle = h("div", { class: "detalle", hidden: true });
      const id = `sd-${s.id}`; detalle.id = id;
      const fila = h("button", { class: "fila", type: "button", "aria-expanded": "false", "aria-controls": id,
        onclick: () => { const ab = fila.getAttribute("aria-expanded") === "true"; fila.setAttribute("aria-expanded", String(!ab)); detalle.hidden = ab; if (!ab) pintarSede(s, propias, detalle); } },
        h("span", { class: "avatar", "aria-hidden": "true" }, icono("mapa")),
        h("span", { style: "min-width:0" },
          h("div", { class: "fila__nombre" }, s.nombre),
          h("div", { class: "fila__sub" }, activas ? `${activas} ${activas === 1 ? "geocerca activa" : "geocercas activas"}` : "Sin geocerca activa")),
        h("span", { class: "fila__fin" },
          !s.activa && h("span", { class: "chip chip--baja" }, "Inactiva"),
          s.activa && !activas && h("span", { class: "chip chip--aviso" }, "Falta geocerca")),
        h("span", { class: "fila__flecha" }, icono("flecha")));
      return h("li", {}, fila, detalle);
    }

    // Botón de dos pasos (clic y "Confirmar"). Si hay historial que depende del registro (FK), avisa en vez de borrar.
    function botonEliminar(texto, accion, textoConHistorial) {
      let confirmando = false; let temporizador;
      const b = h("button", { class: "boton boton--peligro boton--chico", type: "button",
        onclick: async () => {
          if (!confirmando) {
            confirmando = true; b.textContent = "Confirmar: se borra para siempre";
            temporizador = setTimeout(() => { confirmando = false; b.textContent = texto; }, 5000); return;
          }
          clearTimeout(temporizador); b.disabled = true;
          try { await accion(); }
          catch (err) {
            avisar(err?.code === "23503" ? textoConHistorial : mensajeDeError(err), "error");
            confirmando = false; b.textContent = texto; b.disabled = false;
          }
        } }, texto);
      return b;
    }

    function selectorZona(valor, idCampo) {
      return h("select", { class: "entrada", id: idCampo }, ZONAS_HORARIAS_MX.map(([v, t]) => h("option", { value: v, selected: v === valor }, t)));
    }

    function pintarSede(s, propias, cuerpo) {
      const nombre = h("input", { class: "entrada", id: `sn-${s.id}`, value: s.nombre, autocomplete: "off" });
      const direccion = h("input", { class: "entrada", id: `sdir-${s.id}`, value: s.direccion ?? "", autocomplete: "off" });
      const zonaH = selectorZona(s.zona_horaria, `sz-${s.id}`);
      const selfieS = selectorSelfie(s.selfie_requerida, `ss-${s.id}`, true);
      const guardar = h("button", { class: "boton boton--primario boton--chico", type: "button",
        onclick: async () => {
          if (nombre.value.trim().length < 2) { avisar("Escribe el nombre de la sede.", "error"); return; }
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            await q(sb.from("sedes").update({ nombre: nombre.value.trim(), direccion: direccion.value.trim() || null, zona_horaria: zonaH.value, selfie_requerida: selfieS.value === "heredar" ? null : selfieS.value === "si" }).eq("id", s.id));
            avisar("Sede guardada."); await cargar();
          } catch (err) { avisar(err?.code === "23505" ? "Ya tienes una sede con ese nombre." : mensajeDeError(err), "error"); guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } }, "Guardar sede");
      let confirmando = false;
      const alterna = h("button", { class: `boton boton--chico ${s.activa ? "boton--peligro" : "boton--secundario"}`, type: "button",
        onclick: async () => {
          if (s.activa && !confirmando) { confirmando = true; alterna.textContent = "Confirmar"; setTimeout(() => { confirmando = false; alterna.textContent = "Desactivar sede"; }, 5000); return; }
          alterna.disabled = true;
          try { await q(sb.from("sedes").update({ activa: !s.activa }).eq("id", s.id)); avisar(s.activa ? "Sede desactivada." : "Sede reactivada."); await cargar(); }
          catch (err) { avisar(mensajeDeError(err), "error"); alterna.disabled = false; }
        } }, s.activa ? "Desactivar sede" : "Reactivar sede");
      const eliminar = botonEliminar("Eliminar sede", async () => {
        await q(sb.from("sedes").delete().eq("id", s.id));
        avisar("Sede eliminada."); await cargar();
      }, "Esta sede tiene empleados o registros y no se puede eliminar. Mejor usa «Desactivar sede»: se conserva el historial.");
      const zonaGeo = h("div", {});
      cuerpo.replaceChildren(h("div", { style: "display:grid; gap:.75rem; padding-top:.75rem" },
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: `sn-${s.id}` }, "Nombre"), nombre),
          h("div", { class: "campo" }, h("label", { for: `sdir-${s.id}` }, "Dirección (opcional)"), direccion)),
        h("div", { class: "campo", style: "max-width:26rem" }, h("label", { for: `sz-${s.id}` }, "Zona horaria"), zonaH),
        h("div", { class: "campo", style: "max-width:26rem" }, h("label", { for: `ss-${s.id}` }, "Selfie en esta sede"), selfieS),
        h("div", { class: "formulario__acciones" }, guardar, alterna, eliminar),
        h("h3", { class: "seccion" }, "Geocercas"), zonaGeo));
      pintarGeocercas(s, propias, zonaGeo);
    }

    function pintarGeocercas(s, propias, zonaGeo) {
      const espacio = h("div", {});
      const filas = propias.map((g) => filaGeocerca(g, espacio));
      zonaGeo.replaceChildren(
        propias.length ? h("ul", { class: "lista" }, filas) : h("p", { class: "nota" }, "Esta sede todavía no tiene geocercas."),
        espacio,
        h("div", { class: "formulario__acciones", style: "margin-top:.5rem" },
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => formularioGeocerca(s, null, espacio) }, icono("agregar"), "Agregar geocerca")));
    }

    function filaGeocerca(g, espacio) {
      return h("li", { class: "fila fila--fija" },
        h("span", { class: "avatar", "aria-hidden": "true" }, icono("mapa")),
        h("span", { style: "min-width:0" },
          h("div", { class: "fila__nombre" }, g.nombre),
          h("div", { class: "fila__sub" }, `Radio de ${g.radio_m} m · ${Number(g.lat).toFixed(5)}, ${Number(g.lng).toFixed(5)}`)),
        h("span", { class: "fila__fin" },
          !g.activa && h("span", { class: "chip chip--baja" }, "Inactiva"),
          h("a", { class: "boton boton--secundario boton--chico", href: enlaceMapa(g.lat, g.lng), target: "_blank", rel: "noopener noreferrer" }, "Ver mapa"),
          h("button", { class: "boton boton--secundario boton--chico", type: "button", onclick: () => formularioGeocerca({ id: g.sede_id }, g, espacio) }, "Editar"),
          botonEliminar("Eliminar", async () => {
            await q(sb.from("geocercas").delete().eq("id", g.id));
            avisar("Geocerca eliminada."); await cargar();
          }, "Esta geocerca ya se usó en registros y no se puede eliminar. Edítala y desmarca «Activa» para dejarla fuera de uso.")));
    }

    function formularioGeocerca(s, g, espacio) {
      const sufijo = g?.id ?? "nueva";
      const nombre = h("input", { class: "entrada", id: `gn-${sufijo}`, value: g?.nombre ?? "Principal", autocomplete: "off" });
      const coordenadas = h("input", { class: "entrada", id: `gc-${sufijo}`, inputmode: "text", autocomplete: "off", placeholder: "20.6597, -103.3496",
        value: g ? `${g.lat}, ${g.lng}` : "" });
      const radio = h("input", { class: "entrada", id: `gr-${sufijo}`, type: "number", inputmode: "numeric", min: "10", max: "5000", value: String(g?.radio_m ?? 100) });
      const activa = h("input", { type: "checkbox", checked: g ? g.activa : true });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const falla = (t) => { error.textContent = t; error.hidden = false; };
      const aqui = h("button", { class: "boton boton--secundario boton--chico", type: "button",
        onclick: () => {
          if (!navigator.geolocation) return falla("Este teléfono no permite obtener la ubicación. Pega las coordenadas.");
          aqui.setAttribute("aria-busy", "true"); aqui.disabled = true; error.hidden = true;
          navigator.geolocation.getCurrentPosition(
            (p) => { coordenadas.value = `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`; aqui.removeAttribute("aria-busy"); aqui.disabled = false; },
            () => { falla("No se pudo obtener la ubicación. Da permiso al navegador o pega las coordenadas."); aqui.removeAttribute("aria-busy"); aqui.disabled = false; },
            { enableHighAccuracy: true, timeout: 15000 });
        } }, icono("mapa"), "Usar mi ubicación actual");
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, g ? "Guardar geocerca" : "Crear geocerca");
      espacio.replaceChildren(h("form", { class: "formulario", novalidate: true, style: "margin-top:.75rem",
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const c = parsearCoordenadas(coordenadas.value);
          const malo = errorDeGeocerca({ lat: c?.lat ?? NaN, lng: c?.lng ?? NaN, radio: Number(radio.value) });
          if (nombre.value.trim().length < 1) return falla("Ponle un nombre a la geocerca, por ejemplo Entrada principal.");
          if (malo) return falla(malo);
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            const fila = { nombre: nombre.value.trim(), lat: c.lat, lng: c.lng, radio_m: Number(radio.value), activa: activa.checked };
            if (g) await q(sb.from("geocercas").update(fila).eq("id", g.id));
            else await q(sb.from("geocercas").insert({ ...fila, empresa_id: eid(), sede_id: s.id }));
            avisar("Geocerca guardada."); await cargar();
          } catch (err) { falla(mensajeDeError(err)); guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h3", {}, g ? "Editar geocerca" : "Nueva geocerca"),
        h("div", { class: "campo" }, h("label", { for: `gn-${sufijo}` }, "Nombre"), nombre),
        h("div", { class: "campo" }, h("label", { for: `gc-${sufijo}` }, "Ubicación (latitud, longitud)"), coordenadas,
          h("small", {}, "Párate en el lugar y usa tu ubicación actual, o en Google Maps mantén presionado el punto y copia los números que aparecen.")),
        h("div", {}, aqui),
        h("div", { class: "campo", style: "max-width:12rem" }, h("label", { for: `gr-${sufijo}` }, "Radio (metros)"), radio,
          h("small", {}, "De 10 a 5000. Para una oficina, 100 m suele bastar.")),
        h("label", { class: "opcion" }, activa, "Activa"),
        error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacio.replaceChildren() }, "Cancelar"))));
      nombre.focus();
    }

    function formularioSede() {
      if (espacioForm.firstChild) { espacioForm.replaceChildren(); return; }
      const nombre = h("input", { class: "entrada", id: "ns-nombre", autocomplete: "off", required: true });
      const direccion = h("input", { class: "entrada", id: "ns-dir", autocomplete: "off" });
      const zonaH = selectorZona("America/Mexico_City", "ns-zona");
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, "Crear sede");
      espacioForm.replaceChildren(h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          if (nombre.value.trim().length < 2) { error.textContent = "Escribe el nombre de la sede."; error.hidden = false; return; }
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            await q(sb.from("sedes").insert({ empresa_id: eid(), nombre: nombre.value.trim(), direccion: direccion.value.trim() || null, zona_horaria: zonaH.value }));
            avisar("Sede creada. Ahora agrégale una geocerca."); espacioForm.replaceChildren(); await cargar();
          } catch (err) { error.textContent = err?.code === "23505" ? "Ya tienes una sede con ese nombre." : mensajeDeError(err); error.hidden = false; }
          finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h2", {}, "Nueva sede"),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "ns-nombre" }, "Nombre"), nombre),
          h("div", { class: "campo" }, h("label", { for: "ns-dir" }, "Dirección (opcional)"), direccion)),
        h("div", { class: "campo", style: "max-width:26rem" }, h("label", { for: "ns-zona" }, "Zona horaria"), zonaH),
        error,
        h("div", { class: "formulario__acciones" }, guardar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar"))));
      nombre.focus();
    }
    await cargar();
  }

  // ---------- Horarios ----------
  // ---------- Respaldo por archivo ----------
  const sha256Hex = async (texto) => {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
  const leerTexto = (archivo) => archivo.text ? archivo.text() : new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result));
    lector.onerror = () => mal(lector.error);
    lector.readAsText(archivo);
  });

  async function pintarRespaldo(zona, ctx) {
    const estadoExp = h("p", { class: "nota", role: "status", "aria-live": "polite" });
    const estadoImp = h("div", { role: "status", "aria-live": "polite" });
    const entrada = h("input", { id: "archivo-respaldo", type: "file", accept: ".json,application/json" });
    const botonExportar = h("button", { class: "boton boton--primario", type: "button" }, "Descargar respaldo");
    const botonRestaurar = h("button", { class: "boton boton--primario", type: "button", disabled: true }, "Restaurar");
    let leido = null;

    async function exportar() {
      botonExportar.disabled = true; botonExportar.setAttribute("aria-busy", "true");
      try {
        const empresa = await q(sb.from("empresas").select("id,nombre,conservacion_meses").eq("id", eid()).single());
        const tablas = {};
        for (const t of TABLAS_RESPALDO) {
          estadoExp.textContent = `Descargando: ${ETIQUETA_TABLA_RESPALDO[t].toLowerCase()}…`;
          if (t === "horario_dias") {
            const ids = (tablas.horarios ?? []).map((x) => x.id);
            const filas = [];
            for (const grupo of lotesDeFilas(ids, 100)) filas.push(...await todasLasFilas(() => sb.from(t).select("*").in("horario_id", grupo).order("id")));
            tablas[t] = filas;
          } else {
            tablas[t] = await todasLasFilas(() => sb.from(t).select("*").eq("empresa_id", eid()).order("id"));
          }
        }
        const creado = new Date().toISOString();
        const archivo = { formato: FORMATO_RESPALDO, version: VERSION_RESPALDO, creado, empresa: { id: empresa.id, nombre: empresa.nombre }, sha256: await sha256Hex(JSON.stringify(tablas)), tablas };
        const nombre = nombreArchivoRespaldo(empresa.nombre, creado);
        descargarArchivo(nombre, JSON.stringify(archivo), "application/json");
        estadoExp.textContent = `Listo: se descargó ${nombre} (${tablas.registros.length} ${tablas.registros.length === 1 ? "registro" : "registros"}, ${tablas.empleados.length} ${tablas.empleados.length === 1 ? "empleado" : "empleados"}). Guárdalo en tu computadora o en una USB.`;
      } catch (err) { estadoExp.textContent = ""; avisar(mensajeDeError(err), "error"); }
      botonExportar.disabled = false; botonExportar.removeAttribute("aria-busy");
    }
    botonExportar.onclick = exportar;

    function resumenArchivo(v) {
      const filas = TABLAS_RESPALDO.filter((t) => v.conteos[t]).map((t) => h("li", {}, `${ETIQUETA_TABLA_RESPALDO[t]}: ${v.conteos[t]}`));
      const fecha = v.creado ? new Date(v.creado).toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" }) : "fecha desconocida";
      return h("div", { class: "formulario" },
        h("p", {}, h("strong", {}, "Archivo correcto. "), `Respaldo de ${v.empresa.nombre ?? "la empresa"}. Hecho el ${fecha}`),
        filas.length ? h("ul", { class: "nota" }, filas) : h("p", { class: "nota" }, "El archivo no trae datos."),
        h("p", { class: "nota" }, "Restaurar solo agrega lo que falta. No cambia ni borra nada de lo que ya hay, y puedes repetirlo sin riesgo."));
    }

    entrada.onchange = async () => {
      leido = null; botonRestaurar.disabled = true; estadoImp.replaceChildren();
      const archivo = entrada.files?.[0];
      if (!archivo) return;
      try {
        let obj;
        try { obj = JSON.parse(await leerTexto(archivo)); } catch { throw new Error("No se pudo leer el archivo. ¿Es un respaldo de RelojChecador (.json)?"); }
        const v = validarRespaldo(obj, eid());
        if (!v.ok) throw new Error(v.error);
        if (obj.sha256 !== await sha256Hex(JSON.stringify(obj.tablas))) throw new Error("El archivo está dañado o fue modificado: su huella no coincide. Usa otra copia.");
        leido = obj;
        estadoImp.replaceChildren(resumenArchivo(v));
        botonRestaurar.disabled = false;
      } catch (err) { estadoImp.replaceChildren(h("div", { class: "aviso-bloque aviso-bloque--error" }, err.message)); }
    };

    botonRestaurar.onclick = async () => {
      if (!leido) return;
      botonRestaurar.disabled = true; entrada.disabled = true; botonRestaurar.setAttribute("aria-busy", "true");
      const progreso = h("p", { class: "nota" });
      const resultado = [];
      estadoImp.append(progreso);
      try {
        for (const t of TABLAS_RESPALDO) {
          const filas = leido.tablas[t] ?? [];
          let agregadas = 0;
          for (const [i, lote] of lotesDeFilas(filas, 500).entries()) {
            progreso.textContent = `Restaurando ${ETIQUETA_TABLA_RESPALDO[t].toLowerCase()}… (${Math.min((i + 1) * 500, filas.length)} de ${filas.length})`;
            const r = await q(sb.rpc("importar_respaldo", { p_empresa: eid(), p_tabla: t, p_filas: lote }));
            agregadas += r?.agregadas ?? 0;
          }
          if (filas.length) resultado.push([t, filas.length, agregadas]);
        }
        const nuevas = resultado.reduce((a, [, , n]) => a + n, 0);
        progreso.remove();
        estadoImp.append(h("div", { class: "formulario" },
          h("p", {}, h("strong", {}, nuevas ? `Listo: se agregaron ${nuevas} datos que faltaban.` : "Listo: no faltaba nada, todo ya estaba en el sistema.")),
          h("ul", { class: "nota" }, resultado.map(([t, total, n]) => h("li", {}, `${ETIQUETA_TABLA_RESPALDO[t]}: ${n} nuevas, ${total - n} ya estaban`)))));
        avisar("Restauración terminada.");
      } catch (err) {
        progreso.remove();
        estadoImp.append(h("div", { class: "aviso-bloque aviso-bloque--error" }, `La restauración se detuvo: ${mensajeDeError(err)} Lo que ya se agregó se queda; puedes volver a intentarlo y continuará donde quedó.`));
      }
      entrada.disabled = false; botonRestaurar.removeAttribute("aria-busy"); botonRestaurar.disabled = false;
    };

    zona.replaceChildren(
      h("div", { class: "formulario", style: "margin-bottom:.75rem" },
        h("h3", {}, "Descargar un respaldo"),
        h("p", { class: "nota" }, "Baja un archivo con los empleados, registros de checada, correcciones, horarios, sedes y kárdex de tu empresa. Guárdalo en tu computadora o en una USB; haz uno cada semana o cada mes y conserva al menos dos copias en lugares distintos."),
        h("p", { class: "nota" }, "No incluye las selfies, los documentos adjuntos del kárdex ni los usuarios del panel. El archivo contiene datos personales: guárdalo con cuidado."),
        h("div", { class: "formulario__acciones" }, botonExportar), estadoExp),
      h("div", { class: "formulario" },
        h("h3", {}, "Restaurar desde un archivo"),
        h("p", { class: "nota" }, "Sirve si se borró algo por error o si necesitas recuperar datos de un respaldo. Elige el archivo y revisa el resumen antes de restaurar."),
        h("div", { class: "campo" }, h("label", { for: "archivo-respaldo" }, "Archivo de respaldo (.json)"), entrada),
        estadoImp,
        h("div", { class: "formulario__acciones" }, botonRestaurar)));
  }

  async function pintarHorarios(zona, ctx) {
    const lista = h("div", {});
    const espacioForm = h("div", {});
    zona.replaceChildren(
      h("p", { class: "nota", style: "margin-bottom:.75rem" }, "Un horario dice a qué hora entra la gente cada día y cuánta tolerancia tiene. Después se lo asignas a cada empleado en Equipo. Sin horario no se pueden marcar retardos."),
      h("div", { class: "formulario__acciones", style: "margin-bottom:.75rem" },
        h("button", { class: "boton boton--primario", type: "button", onclick: () => formulario(null) }, icono("agregar"), "Nuevo horario")),
      espacioForm, lista);
    let horarios = []; let dias = []; let asignaciones = [];

    async function cargar() {
      lista.replaceChildren(esqueletos(2));
      try {
        horarios = await q(sb.from("horarios").select("id,nombre,tolerancia_retardo_min,tolerancia_salida_min").eq("empresa_id", eid()).order("nombre"));
        const ids = horarios.map((x) => x.id);
        dias = ids.length ? await q(sb.from("horario_dias").select("id,horario_id,dia_semana,hora_entrada,hora_salida,minutos_pausa").in("horario_id", ids)) : [];
        asignaciones = await q(sb.from("empleado_horarios").select("id,horario_id,vigencia").eq("empresa_id", eid()));
        if (ctx.vigente()) pintar();
      } catch (err) { if (ctx.vigente()) lista.replaceChildren(bloqueError(err, cargar)); }
    }

    function pintar() {
      if (!horarios.length) {
        lista.replaceChildren(h("div", { class: "vacio" }, h("h2", {}, "Aún no hay horarios"),
          h("p", {}, "Crea uno, por ejemplo Oficina de lunes a viernes de 9:00 a 18:00.")));
        return;
      }
      lista.replaceChildren(h("ul", { class: "lista" }, horarios.map((x) => {
        const propios = dias.filter((d) => d.horario_id === x.id);
        const usados = asignaciones.filter((a) => a.horario_id === x.id && (parsearVigencia(a.vigencia)?.hasta ?? "9999") > fechaLocal(new Date(), "America/Mexico_City")).length;
        return h("li", {}, h("button", { class: "fila", type: "button", onclick: () => formulario(x),
            "aria-label": `Editar el horario ${x.nombre}` },
          h("span", { style: "min-width:0" },
            h("div", { class: "fila__nombre" }, x.nombre),
            h("div", { class: "fila__sub" }, resumenHorario(propios) || "Sin días"),
            h("div", { class: "fila__sub" }, `Tolerancia ${x.tolerancia_retardo_min} min · ${usados} ${usados === 1 ? "empleado" : "empleados"}`)),
          h("span", { class: "fila__flecha" }, icono("flecha"))));
      })));
    }

    function formulario(x) {
      const propios = x ? dias.filter((d) => d.horario_id === x.id) : [];
      const nombre = h("input", { class: "entrada", id: "h-nombre", value: x?.nombre ?? "", autocomplete: "off", required: true });
      const tolRetardo = h("input", { class: "entrada", id: "h-tr", type: "number", inputmode: "numeric", min: "0", max: "240", value: String(x?.tolerancia_retardo_min ?? 10) });
      const tolSalida = h("input", { class: "entrada", id: "h-ts", type: "number", inputmode: "numeric", min: "0", max: "240", value: String(x?.tolerancia_salida_min ?? 0) });
      const ORDEN = [1, 2, 3, 4, 5, 6, 0];
      const filasDia = ORDEN.map((n) => {
        const d = propios.find((p) => p.dia_semana === n);
        const marca = h("input", { type: "checkbox", checked: d ? true : (!x && n >= 1 && n <= 5), "aria-label": `Trabaja el ${NOMBRES_DIA[n]}` });
        const entrada = h("input", { class: "entrada", type: "time", value: d ? String(d.hora_entrada).slice(0, 5) : "09:00", "aria-label": `Entrada del ${NOMBRES_DIA[n]}` });
        const salida = h("input", { class: "entrada", type: "time", value: d ? String(d.hora_salida).slice(0, 5) : "18:00", "aria-label": `Salida del ${NOMBRES_DIA[n]}` });
        const pausa = h("input", { class: "entrada", type: "number", inputmode: "numeric", min: "0", max: "240", value: String(d?.minutos_pausa ?? 0), "aria-label": `Minutos de pausa del ${NOMBRES_DIA[n]}` });
        const fila = h("div", { class: "cuadricula", style: "grid-template-columns:5.5rem 1fr 1fr 4.5rem; align-items:center; gap:.5rem" },
          h("label", { class: "opcion" }, marca, NOMBRES_DIA[n][0].toUpperCase() + NOMBRES_DIA[n].slice(1, 3)), entrada, salida, pausa);
        return { n, marca, entrada, salida, pausa, fila };
      });
      const error = h("div", { class: "error-campo", role: "alert", hidden: true });
      const guardar = h("button", { class: "boton boton--primario", type: "submit" }, x ? "Guardar horario" : "Crear horario");
      let confirmando = false;
      const borrar = x && h("button", { class: "boton boton--peligro", type: "button",
        onclick: async () => {
          if (!confirmando) { confirmando = true; borrar.textContent = "Confirmar eliminar"; setTimeout(() => { confirmando = false; borrar.textContent = "Eliminar horario"; }, 5000); return; }
          borrar.disabled = true;
          try { await q(sb.from("horarios").delete().eq("id", x.id)); avisar("Horario eliminado."); espacioForm.replaceChildren(); await cargar(); }
          catch (err) { error.textContent = err?.code === "23503" ? "Este horario está asignado a empleados. Cámbiales el horario en Equipo y vuelve a intentar." : mensajeDeError(err); error.hidden = false; borrar.disabled = false; }
        } }, "Eliminar horario");
      espacioForm.replaceChildren(h("form", { class: "formulario", novalidate: true,
        onsubmit: async (ev) => {
          ev.preventDefault(); error.hidden = true;
          const elegidos = filasDia.filter((f) => f.marca.checked).map((f) => ({
            dia_semana: f.n, hora_entrada: f.entrada.value, hora_salida: f.salida.value, minutos_pausa: Number(f.pausa.value || 0),
          }));
          const datos = { nombre: nombre.value, tolerancia_retardo_min: Number(tolRetardo.value), tolerancia_salida_min: Number(tolSalida.value), dias: elegidos };
          const malo = errorDeHorario(datos);
          if (malo) { error.textContent = malo; error.hidden = false; return; }
          guardar.setAttribute("aria-busy", "true"); guardar.disabled = true;
          try {
            const cabecera = { nombre: nombre.value.trim(), tolerancia_retardo_min: datos.tolerancia_retardo_min, tolerancia_salida_min: datos.tolerancia_salida_min };
            let id = x?.id;
            if (id) { await q(sb.from("horarios").update(cabecera).eq("id", id)); await q(sb.from("horario_dias").delete().eq("horario_id", id)); }
            else id = (await q(sb.from("horarios").insert({ ...cabecera, empresa_id: eid() }).select("id").single())).id;
            await q(sb.from("horario_dias").insert(elegidos.map((d) => ({ ...d, horario_id: id }))));
            avisar("Horario guardado."); espacioForm.replaceChildren(); await cargar();
          } catch (err) { error.textContent = err?.code === "23505" ? "Ya tienes un horario con ese nombre." : mensajeDeError(err); error.hidden = false; await cargar(); }
          finally { guardar.removeAttribute("aria-busy"); guardar.disabled = false; }
        } },
        h("h2", {}, x ? `Editar ${x.nombre}` : "Nuevo horario"),
        h("div", { class: "campo" }, h("label", { for: "h-nombre" }, "Nombre"), nombre),
        h("div", { class: "cuadricula cuadricula--2" },
          h("div", { class: "campo" }, h("label", { for: "h-tr" }, "Tolerancia de entrada (min)"), tolRetardo, h("small", {}, "Pasado este tiempo cuenta como retardo.")),
          h("div", { class: "campo" }, h("label", { for: "h-ts" }, "Tolerancia de salida (min)"), tolSalida)),
        h("fieldset", { class: "opciones" }, h("legend", { class: "campo__etiqueta" }, "Días, entrada, salida y pausa (min)"),
          filasDia.map((f) => f.fila),
          h("p", { class: "nota" }, "Si la salida es menor que la entrada, el turno cruza la medianoche.")),
        error,
        h("div", { class: "formulario__acciones" }, guardar, borrar,
          h("button", { class: "boton boton--secundario", type: "button", onclick: () => espacioForm.replaceChildren() }, "Cancelar"))));
      espacioForm.scrollIntoView?.({ block: "start" });
      nombre.focus();
    }
    await cargar();
  }

  // ---------- Cuenta y ayuda ----------
  // Tutoriales animados (docs/panel/ayuda). Se hicieron con la vista de ejemplo: no muestran datos reales.
  const TUTORIALES = [
    { titulo: "Cómo corregir o agregar una checada", archivo: "corregir-o-agregar-una-checada.gif", alt: "Pasos en Historial: elegir al trabajador, agregar un registro olvidado y corregir una hora." },
    { titulo: "Cómo invitar a un empleado por WhatsApp", archivo: "invitar-a-un-empleado.gif", alt: "Pasos en Equipo: abrir al empleado invitado, generar su código y mostrar el código QR." },
    { titulo: "Cómo ver un reporte de asistencia", archivo: "ver-un-reporte.gif", alt: "Pasos en Reportes: elegir el periodo, abrir el detalle de un empleado y descargar el reporte." },
  ];
  const DESARROLLADOR = { nombre: "Jose Rigoberto Barocio Sida", correo: "jose.rigoberto@gmail.com", sitio: "Guadalajara, Jalisco, México" };

  function vistaCuenta(cont, ctx) {
    const formClave = formularioClave({ alListo: async () => { avisar("Contraseña actualizada."); } });
    const pintar = () => {
      if (!ctx.vigente()) { window.removeEventListener("rc:estado", pintar); return; }
      const RC = window.RC ?? {};
      const nombre = nombreUsuario();
      const botonActualizar = h("button", { class: "boton boton--secundario boton--chico", type: "button",
        onclick: async (e) => {
          const b = e.currentTarget; b.setAttribute("aria-busy", "true"); b.disabled = true;
          try {
            const r = await (window.RC?.buscarActualizacion?.() ?? "no-disponible");
            avisar(r === "nueva" ? "Hay una versión nueva. Pulsa “Actualizar ahora”." : r === "al-dia" ? "Ya tienes la última versión." : "No se pudo comprobar ahora.", r === "no-disponible" ? "error" : "ok");
          } catch { avisar("No se pudo comprobar. Revisa tu conexión.", "error"); }
          finally { b.removeAttribute("aria-busy"); b.disabled = false; }
        } }, icono("refrescar"), "Buscar actualización");
      cont.replaceChildren(
        h("div", { class: "cabecera" }, h("div", { class: "cabecera__texto" }, h("h1", {}, "Cuenta"), h("p", {}, "Tu usuario, la ayuda y la aplicación"))),
        h("h2", { class: "seccion" }, "Tu cuenta"),
        h("ul", { class: "lista" },
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(nombre)),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, nombre), h("div", { class: "fila__sub" }, estado.sesion.user.email))),
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, icono("equipo")),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, estado.empresa?.nombre ?? "Sin empresa"),
              h("div", { class: "fila__sub" }, estado.sedes.length ? `${estado.sedes.length} ${estado.sedes.length === 1 ? "sede" : "sedes"}: ${estado.sedes.map((x) => x.nombre).join(", ")}` : "Sin sedes todavía")),
            h("span", { class: "fila__fin" }, h("span", { class: "chip" }, ROLES[estado.miembro.rol] ?? estado.miembro.rol)))),
        ...(selectorEmpresa() ? [h("div", { style: "margin-top:.75rem" }, selectorEmpresa())] : []),
        h("h2", { class: "seccion" }, "Contraseña"),
        formClave,
        h("h2", { class: "seccion" }, "Ayuda y aplicación"),
        h("ul", { class: "lista" },
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, icono("refrescar")),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, "Versión de la aplicación"),
              h("div", { class: "fila__sub" }, RC.version ? `${RC.version}${RC.hayActualizacion ? " · hay una versión nueva" : ""}` : "sin determinar")),
            h("span", { class: "fila__fin" }, RC.hayActualizacion
              ? h("button", { class: "boton boton--primario boton--chico", type: "button", onclick: () => RC.aplicarActualizacion() }, "Actualizar ahora")
              : botonActualizar)),
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, icono("camara")),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, "Instalar en este teléfono"),
              h("div", { class: "fila__sub" }, RC.instalada ? "Ya está instalada: la abres como una app." : RC.puedeInstalar ? "Se agrega a la pantalla de inicio." : "En Chrome: menú ⋮, “Instalar app” o “Agregar a la pantalla de inicio”.")),
            h("span", { class: "fila__fin" }, RC.puedeInstalar && h("button", { class: "boton boton--primario boton--chico", type: "button", onclick: () => RC.instalar() }, "Instalar"))),
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, icono("mapa")),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, "Conexión"),
              h("div", { class: "fila__sub" }, "Sin internet puedes abrir la app y ver lo último que cargaste; los cambios necesitan conexión.")),
            h("span", { class: "fila__fin" }, h("span", { class: `chip ${navigator.onLine ? "chip--ok" : "chip--aviso"}` }, navigator.onLine ? "En línea" : "Sin conexión")))),
        h("h2", { class: "seccion" }, "Cómo se usa"),
        h("ul", { class: "ayuda" },
          h("li", {}, h("strong", {}, "Hoy: "), "toca a un empleado para ver su hora, su selfie y su ubicación. Lo que falta aparece primero, en rojo."),
          h("li", {}, h("strong", {}, "Equipo: "), "agrega al empleado y mándale la invitación por WhatsApp (enlace o código QR); él solo acepta el aviso de privacidad."),
          h("li", {}, h("strong", {}, "Historial: "), "elige a un trabajador y un rango de fechas para ver todos sus registros. Toca Corregir para cambiar la hora o el tipo, o anular un registro, y Agregar registro si olvidó dar entrada o salida. Siempre pide un motivo."),
          h("li", {}, h("strong", {}, "Kárdex: "), "el expediente de cada trabajador (pestaña Kárdex junto a Historial, o el botón Kárdex en Equipo). Guarda su historia laboral (alta, cambios de puesto, sede, horario o sueldo, baja), incidencias (faltas, retardos, permisos, incapacidades, vacaciones), notas y sanciones, y documentos en PDF o imagen. Los eventos no se editan ni se borran: solo el dueño o un administrador pueden anularlos, con motivo."),
          h("li", {}, h("strong", {}, "Vacaciones: "), "junto a Kárdex. Muestra los días que le corresponden a cada trabajador según su antigüedad (tabla de la Ley Federal del Trabajo), los aprobados y los que le quedan. Registra la solicitud; el dueño o un administrador la aprueba (al aprobar queda anotada en el kárdex) o la rechaza. El saldo necesita la fecha de ingreso del trabajador."),
          h("li", {}, h("strong", {}, "Expedientes: "), "quién tiene documentos pendientes o por vencer. El dueño o un administrador elige qué documentos se piden a todos en Administrar → Expediente; al subir un documento al kárdex se puede indicar cuándo vence y el panel avisa 30 días antes."),
          h("li", {}, h("strong", {}, "Correcciones: "), "los registros originales nunca se editan ni se borran. Cada cambio queda con quién lo hizo, cuándo y por qué. Aquí se aprueban las que pide el empleado desde WhatsApp."),
          h("li", {}, h("strong", {}, "Reportes: "), "asistencias, faltas, retardos y horas por periodo; se descargan en Excel, CSV o PDF."),
          h("li", {}, h("strong", {}, "Señales: "), "una señal no acusa a nadie; solo avisa que conviene revisar el registro.")),
        h("h2", { class: "seccion" }, "Tutoriales en imágenes"),
        h("div", { class: "tutoriales" }, TUTORIALES.map((t) => h("details", { class: "tutorial" },
          h("summary", {}, t.titulo),
          h("img", { src: `ayuda/${t.archivo}`, alt: t.alt, loading: "lazy", width: "820", height: "584" })))),
        h("h2", { class: "seccion" }, "Novedades de la versión 2.1"),
        h("ul", { class: "ayuda" },
          h("li", {}, h("strong", {}, "Kárdex por empleado: "), "expediente con historia laboral, incidencias y ausencias, notas y sanciones, y documentos. Lo ven y lo llenan el dueño, los administradores y los supervisores (de sus sedes)."),
          h("li", {}, h("strong", {}, "Línea de tiempo automática: "), "el ingreso, la baja y los cambios de horario que ya estaban en el sistema aparecen solos en el kárdex."),
          h("li", {}, h("strong", {}, "Versión 2.0: "), "Historial por trabajador, corrección de checadas al momento, Mi historial en WhatsApp y empleados sin geocerca."),
          h("li", {}, h("strong", {}, "Lugares: "), "ahora puedes eliminar sedes y geocercas que no tengan historial."),
          h("li", {}, h("strong", {}, "Registro desde cualquier lugar: "), "un empleado puede quedar sin geocerca; sus registros se anotan como fuera de ella.")),
        h("h2", { class: "seccion" }, "Desarrollador"),
        h("ul", { class: "lista" },
          h("li", { class: "fila fila--fija" }, h("span", { class: "avatar", "aria-hidden": "true" }, iniciales(DESARROLLADOR.nombre)),
            h("span", { style: "min-width:0" }, h("div", { class: "fila__nombre" }, DESARROLLADOR.nombre),
              h("div", { class: "fila__sub" }, DESARROLLADOR.sitio)),
            h("span", { class: "fila__fin" }, h("a", { class: "boton boton--secundario boton--chico", href: `mailto:${DESARROLLADOR.correo}` }, "Escribir")))),
        h("div", { class: "formulario__acciones", style: "margin-top:1rem" },
          h("a", { class: "boton boton--secundario", href: "../privacidad.html", target: "_blank", rel: "noopener" }, "Aviso de privacidad"),
          h("button", { class: "boton boton--secundario", type: "button", onclick: cerrarSesion }, icono("salir"), "Cerrar sesión")));
    };
    window.addEventListener("rc:estado", pintar);
    pintar();
  }

  // ---------- Inicio ----------
  async function iniciar() {
    if (!sb) return pantallaSinConfigurar();
    window.addEventListener("hashchange", rutear);
    sb.auth.onAuthStateChange((evento) => { if (evento === "SIGNED_OUT" && estado.sesion) { estado.sesion = null; pantallaAcceso(); } });
    await arrancarConSesion();
  }
  return iniciar();
}
