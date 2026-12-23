# RelojChecador: documentación del sistema

Control de asistencia por WhatsApp para empresas mexicanas. El empleado registra entrada, salida y pausas desde su WhatsApp (con ubicación y selfie); el dueño o supervisor lo ve y lo corrige en un panel web instalable.

Versión del panel: **2.4.0**. Actualizado: 2026-12-23. Este documento resume cómo está armado hoy; el detalle de cada parte está en los documentos enlazados al final.

![Mapa de tecnologías](img/mapa-tecnologias.svg)

El mapa es [`img/mapa-tecnologias.svg`](img/mapa-tecnologias.svg) (se abre en cualquier navegador y se edita como texto).

---

## 1. Piezas y tecnologías

| Pieza | Tecnología | Dónde vive | Para qué sirve |
|---|---|---|---|
| Canal del empleado | WhatsApp Business Platform (Cloud API de Meta, Graph API) | Meta | Recibe y envía mensajes. Número real **+52 81 4252 0438**. |
| Webhook del bot | Supabase Edge Function `whatsapp-webhook` (Deno + TypeScript) | Supabase | Valida la firma de Meta, guarda el mensaje y ejecuta el flujo de registro. |
| Invitaciones | Edge Function `crear-invitacion` | Supabase | Genera el código `ALTA XXXX` y el enlace `wa.me`. |
| Administración | Edge Function `administrar` | Supabase | Crea usuarios y empresas, cambia roles, reinicia contraseñas (usa la clave de servicio). |
| Lógica compartida | `supabase/functions/_shared` (TypeScript puro) | Repositorio | Firma, lectura del payload, comandos, permisos, invitaciones. Tiene pruebas. |
| Base de datos | PostgreSQL de Supabase con RLS | Supabase | Empresas, sedes, geocercas, empleados, registros, correcciones, bitácora. |
| Archivos | Supabase Storage (bucket privado `selfies`) | Supabase | Selfies de cada registro; URL firmada para verlas. |
| Inicio de sesión | Supabase Auth (correo y contraseña, JWT) | Supabase | Usuarios del panel. |
| Panel | HTML + CSS + JavaScript sin framework ni compilación; PWA (`manifest`, `sw.js`); `supabase-js` y `qrcode-generator` en `docs/panel/vendor` | Cloudflare Pages | Hoy, equipo, historial por trabajador, reportes, correcciones, lugares, horarios, usuarios. |
| Servidor del panel | **Cloudflare Pages** (proyecto `relojchecador`, carpeta `docs`, rama `main`; encabezados en `docs/_headers`) | Cloudflare | Entrega los archivos estáticos; cada push a `main` se publica solo. Desde 2026-12-11. |
| Dominio | DNS y TLS de Cloudflare | Cloudflare | `https://checador.moba.mx/panel/` (CNAME `checador` → `relojchecador-71q.pages.dev`). |
| Código y despliegue | Git, GitHub (`baroxio/RelojChecador`), GitHub Actions, Supabase CLI | GitHub | Pruebas y despliegue de las funciones. |
| Respaldo | `respaldo/respaldar.sh` (pg_dump + copia S3 de selfies) | NAS | Respaldo diario a las 03:30 (cron de `root`; ASUSTOR): base, usuarios del panel (JSON) y todos los archivos de Storage. **Instalado, programado y probado el 2026-12-11.** Detalle de qué contiene y su formato en `docs/respaldos.md`. |

El proyecto de Supabase es `bclmvyifdxalnfxzjmyj`.

## 2. Cómo fluyen los datos

### 2.1 Registro por WhatsApp
1. El empleado escribe `entrada`, `salida`, `pausa` o toca un botón del menú.
2. Meta manda un POST firmado (HMAC) a `whatsapp-webhook`. Si la firma no coincide, responde 401.
3. La función guarda el mensaje en `mensajes_whatsapp` (el `wamid` es único: un reenvío no duplica).
4. El bot pide la **ubicación**; se valida contra las geocercas activas de la sede (distancia haversine). Si la selfie está activada (**apagada por defecto**; la activa el dueño o administrador en Administrar → Lugares, por empresa o por sede), pide **selfie**; si no, registra sin pedirla y no guarda ninguna foto.
5. Se inserta en `registros` (inmutable) con la hora del servidor y la hora del mensaje, y se confirma por WhatsApp.
6. Un empleado marcado `sin_geocerca` puede registrar desde cualquier lugar; el registro queda anotado como fuera de geocerca.

Menú del empleado activo (lista de WhatsApp): Entrada, Salida, Pausa / regreso y **Mi historial** (sus últimos 10 registros).

### 2.2 Alta de un empleado (sin plantilla de pago)
1. En el panel se crea el empleado con su nombre, sede y teléfono de WhatsApp.
2. En su ficha, **Invitar por WhatsApp** genera el enlace; se entrega con **Mostrar QR** o **Copiar enlace**.
3. El empleado abre el enlace y envía `ALTA CÓDIGO` desde el teléfono registrado (los últimos 10 dígitos deben coincidir). La invitación es de un solo uso y vence a las 72 horas.
4. Acepta el aviso de privacidad con **Acepto** y queda `activo`.

Solo si existe el secreto `WHATSAPP_PLANTILLA_ALTA` la función además manda una plantilla de Meta (con costo). Sin ese secreto no se envía nada y no cuesta.

### 2.3 Panel
Navegador → `checador.moba.mx` (Cloudflare Pages) → archivos estáticos. Después el navegador habla **directo con Supabase**: Auth para la sesión y la API REST con el JWT. Los permisos los aplica la base (RLS), no el NAS. Para crear usuarios, empresas o invitaciones llama a las Edge Functions.

### 2.4 Historial y corrección de registros
En **Historial** se elige a un trabajador y un rango de fechas (por defecto, 14 días) y se ven todos sus registros agrupados por día, con el canal, las señales y las correcciones que ya tuvo. El dueño, el administrador y el supervisor (solo de sus sedes) pueden:
- **Corregir** un registro: cambiar la hora, el tipo (por ejemplo, una salida que era fin de pausa) o ambos.
- **Anular** un registro (dos pasos de confirmación).
- **Agregar** un registro olvidado.

Todo cambio pide un **motivo** y queda como una corrección ya aprobada, con quién la hizo (`solicitada_por` y `resuelto_por`). El registro original nunca se modifica ni se borra: se muestra como «original» y los reportes usan la hora corregida. Un registro anulado o agregado a mano no se puede deshacer desde el panel. Requiere la migración `20261115000100_corregir_tipo_de_registro.sql` para poder cambiar el tipo.

### 2.5 Kárdex del empleado
Pestaña **Kárdex** junto a Historial (`#/kardex?empleado=ID`; también el botón «Kárdex» en la ficha de Equipo). Es el expediente de cada trabajador, en cuatro categorías:
- **Historia laboral:** alta, baja, reingreso, cambio de puesto, sede, horario o sueldo (con «antes → después»).
- **Incidencias y ausencias:** falta, retardo, permiso, incapacidad, vacaciones, día económico; con rango de fechas y con o sin goce de sueldo. Arriba se ve el resumen del año (faltas, retardos, permisos, días de vacaciones e incapacidad).
- **Notas y sanciones:** nota, llamada de atención, acta administrativa, reconocimiento.
- **Documentos:** contrato, identificación, CURP, RFC, NSS, comprobante de domicilio, certificado médico u otro; PDF o imagen de hasta 10 MB (también con la cámara del teléfono), guardados en el bucket privado `kardex` (ruta `empresa/empleado/uuid.ext`) y abiertos con enlaces firmados de 5 minutos.

La línea de tiempo suma, sin duplicar, lo que el sistema ya sabía: fecha de ingreso, fecha de baja y asignaciones de horario (marcados «Automático»). Dueño, administrador y supervisor (solo de sus sedes) ven y agregan; **solo dueño y administrador anulan**, con motivo. Los eventos son inmutables (un trigger bloquea editar y borrar; solo se puede marcar «anulado»), y toda acción queda en `bitacora`. El rol «consulta» no ve el kárdex por llevar datos sensibles. Requiere la migración `20261120000100_kardex_empleado.sql`.

### 2.6 Despliegue
- **Panel:** `git push` a `main`; Cloudflare Pages lo publica en 1–2 minutos. Se sube `VERSION` en `docs/panel/sw.js` para que los teléfonos actualicen la app. Para volver atrás: Cloudflare → Workers & Pages → `relojchecador` → Deployments → Rollback.
- **Funciones:** un push a `main` que toque `supabase/functions/**` corre las pruebas y despliega por GitHub Actions. A mano: `supabase functions deploy <nombre> --project-ref bclmvyifdxalnfxzjmyj --yes` (el webhook con `--no-verify-jwt`).
- **Base de datos:** las migraciones de `supabase/migrations` se aplican a mano (SQL Editor o CLI).

### 2.7 Sueldo del empleado
Pestaña **Sueldo** junto a Checadas y Kárdex (`#/sueldo?empleado=ID`), **solo para dueño y administrador**: el supervisor y el rol «consulta» no la ven ni pueden leer la tabla. Guarda el historial de salario de cada trabajador: monto en pesos, cada cuánto se paga (diario, semanal, quincenal o mensual), **vigente desde** (puede ser pasada, para capturar historia, o futura, para un aumento programado), y un motivo opcional. Arriba se muestra el salario vigente hoy; en la lista, el cambio porcentual contra el anterior (solo si ambos están en la misma periodicidad).

Los salarios no se editan ni se borran: solo se **anulan**, con motivo, y quedan marcados en el historial. Solo puede haber un salario por empleado y fecha de vigencia (uno anulado libera la fecha). Se escribe únicamente con las funciones `registrar_salario` y `anular_salario`; la primera deja además un movimiento «Sueldo registrado» o «Cambio de sueldo» en el kárdex **sin el monto**, porque el kárdex sí lo ve el supervisor. Los movimientos quedan en `bitacora` (que leen solo dueño y administrador). Tabla `empleado_salarios`, migración `20261223000100_salarios_empleado.sql`. El respaldo por archivo del panel **no incluye** salarios; sí van en el respaldo diario del NAS (la base completa).

### 2.8 Vacaciones
Pestaña **Vacaciones** junto a Checadas y Kárdex (`#/vacaciones?empleado=ID`), para dueño, administrador y supervisor (este último solo de sus sedes). Arriba se ve el **saldo**: años de servicio, días acumulados por ley, aprobados, disponibles y pendientes de aprobar, más la fecha del próximo aniversario. Los días que corresponden salen de la tabla del art. 76 de la Ley Federal del Trabajo (reforma 2023): 12, 14, 16, 18 y 20 días del año 1 al 5; 22 del 6 al 10 y 2 más por cada cinco años. El saldo es **acumulado** (no modela la prescripción) y necesita la **fecha de ingreso** del trabajador.

Flujo: quien captura (dueño, administrador o supervisor de la sede) registra primer y último día y los **días que se descuentan** (el panel sugiere los del periodo sin domingos; se puede cambiar). La solicitud queda *pendiente* y el dueño o un administrador la **aprueba** o la **rechaza** (con motivo); el dueño o administrador pueden aprobarla de una vez al registrarla. Al aprobar se anota en el kárdex como incidencia «Vacaciones» con goce, lo que alimenta el resumen anual; **cancelar** una aprobada (con motivo) anula ese renglón del kárdex. Pasarse del saldo avisa pero no bloquea. La base impide dos solicitudes pendientes o aprobadas que se empalmen. Todo se escribe con `solicitar_vacaciones`, `resolver_vacaciones` y `cancelar_vacaciones` (la tabla `vacaciones_solicitudes` no admite escritura directa) y queda en `bitacora`. Migración `20261223000200_vacaciones.sql`. El respaldo por archivo del panel **no incluye** las solicitudes (sí el respaldo diario del NAS); sus días aprobados sí viajan como renglones del kárdex.

### 2.9 Expedientes: documentos requeridos y vencimientos
- **Documentos requeridos:** Administrar → **Expediente** (dueño y administrador) elige qué documentos se piden a todos los trabajadores: contrato, identificación, CURP, RFC, NSS, comprobante de domicilio y certificado médico. Tabla `documentos_requeridos`. Hay una sola lista por empresa (no por puesto: el trabajador aún no tiene un campo de perfil).
- **Vencimiento:** al subir un documento al kárdex se puede indicar «Vence el» (columna `fecha_vencimiento`, solo para documentos). Para cada tipo vale el documento más reciente no anulado: subir uno nuevo reemplaza al vencido.
- **Avisos:** en el Kárdex del trabajador aparecen «Faltan: …», «Vencido: …», «Vence en N días: …» (30 días de aviso) o «Expediente completo». La pestaña **Expedientes** (`#/expedientes`) lista a todos los trabajadores que no están de baja, con sus pendientes, y enlaza a su kárdex. Un documento no requerido con vencimiento también avisa.
- Ven los avisos dueño, administrador y supervisor (de sus sedes). Migración `20261223000300_expediente_requerido.sql`.

## 3. Modelo de datos (resumen)

Tablas principales: `empresas`, `sedes`, `geocercas`, `miembros` y `miembro_sedes`, `horarios` y `horario_dias`, `empleados`, `vinculos_whatsapp`, `invitaciones`, `consentimientos`, `sesiones_registro`, `registros`, `correcciones`, `kardex_eventos`, `empleado_salarios`, `vacaciones_solicitudes`, `documentos_requeridos`, `medios`, `mensajes_whatsapp`, `numeros_whatsapp`, `bitacora`, `dias_festivos`. Detalle y diagrama en [`esquema-bd.md`](esquema-bd.md).

Decisiones que conviene recordar:
- **Multiempresa:** `empresa_id` en cada fila y llaves foráneas compuestas `(id, empresa_id)`; la base impide mezclar empresas.
- **Registros inmutables:** solo `insert`. Los cambios van en `correcciones` y la vista `registros_efectivos` los aplica.
- **Número compartido:** una sola fila en `numeros_whatsapp` (`empresa_id` nulo) atiende a todas las empresas.
- **Borrar sedes y geocercas:** solo si no tienen historial; si ya hay empleados o registros, la base lo rechaza y el panel sugiere **desactivar**.

## 4. Roles y seguridad

| Rol | Puede |
|---|---|
| Administrador de plataforma | Crear empresas y sus dueños. |
| Dueño / admin | Todo en su empresa (incluye ver y registrar el sueldo de cada trabajador): usuarios, sedes, geocercas, horarios, empleados, correcciones, anular eventos del kárdex y decidir si se pide y guarda la selfie. |
| Supervisor | Ver y corregir solo las sedes que se le asignan; ver y agregar kárdex de esas sedes; capturar solicitudes de vacaciones y ver el estado de los expedientes de esas sedes (no aprueba vacaciones ni ve sueldos). |

- RLS en todas las tablas; el supervisor ve solo sus sedes.
- Las escrituras operativas (bot, usuarios) usan la clave de servicio **solo dentro de las Edge Functions**.
- El panel solo lleva la clave *publicable* (`docs/panel/config.js`). El token de WhatsApp y el secreto de la app viven como secretos de Supabase, nunca en el código.
- nginx sirve `docs/` en solo lectura, con encabezados de seguridad y sin métodos de escritura.
- Las acciones de administración quedan en `bitacora` (tabla inmutable).

## 5. Cuentas y servicios externos

| Servicio | Dato clave | Notas |
|---|---|---|
| Meta / WhatsApp | WABA «MOBA Events» `2113542869525538`; Phone Number ID `1499860373203092` | La cuenta de mensajería lleva el método de pago (Visa, MXN). El usuario de sistema `relojchecador-bot` tiene control total sobre ella. |
| Meta (pruebas) | WABA `1183723973343329`, número de prueba +1 555 642 8542 | Ya no es el que se usa. |
| Supabase | Proyecto `bclmvyifdxalnfxzjmyj` | Funciones, base, Auth, Storage. |
| Cloudflare | Pages `relojchecador` (URL `relojchecador-71q.pages.dev`); el túnel `moba-tunnel` sigue para otros servicios | `checador.moba.mx` → Pages. **Volver al NAS:** cambiar el CNAME `checador` a `75861061-55bb-4fc3-b632-c8f552a1c1cd.cfargotunnel.com` (con proxy) o crear de nuevo la ruta del túnel. |
| GitHub | `baroxio/RelojChecador` (público) | Actions despliega las funciones. |

### Costos de WhatsApp
Los mensajes de servicio (respuestas dentro de las 24 h posteriores a un mensaje del empleado) son gratis. Solo las **plantillas** enviadas por la empresa tienen costo. Con el alta por enlace o QR y sin plantilla, el costo de Meta es cercano a cero.

## 6. Pruebas

| Qué | Cómo |
|---|---|
| Lógica de funciones | `node --experimental-strip-types --test supabase/functions/_shared/*.test.ts` |
| Lógica del panel | `node --test docs/panel/logic.test.mjs` |
| Interfaz del panel | `node tests/panel/ui.prueba.mjs` (jsdom) |
| Acción `administrar` | `tests/funciones/administrar.prueba.mjs` |
| Esquema y RLS | `supabase/tests/esquema_prueba.sql` (en el SQL Editor) |
| Respaldo | `bash tests/respaldo/prueba.sh` |
| Sueldo (base y permisos) | `cd tests/importar && node salarios.prueba.mjs` (PGlite) |
| Vacaciones y expedientes (base y permisos) | `cd tests/importar && node vacaciones.prueba.mjs` (PGlite) |
| Restaurar por archivo | `cd tests/importar && node prueba.mjs` (PGlite, Postgres real sin instalar nada; requiere `npm install @electric-sql/pglite`) |

## 7. Operación diaria

- **Actualizar el panel:** `git push` a `main` (Cloudflare Pages publica solo). El contenedor nginx del NAS (`deploy/nas`) queda como **respaldo**: `cd deploy/nas && docker compose up -d`, pero `checador.moba.mx` ya no apunta a él.
- **Ver errores del bot:** tabla `mensajes_whatsapp` (columnas `estado` y `error`) y los *logs* de la función en Supabase.
- **Cambiar de número de WhatsApp:** actualizar la fila de `numeros_whatsapp`, el secreto `WHATSAPP_TOKEN` y el webhook de la app en Meta.

## 8. Pendientes conocidos

- Respaldo diario al NAS: instalado y programado (2026-12-11). Falta una **segunda copia fuera del NAS** y ensayar una restauración completa (`docs/respaldos.md`).
- Probar el alta de un empleado de punta a punta en el número real (David Rodríguez y Verónica Velasco siguen «Invitado»).
- Confirmar que el nombre para mostrar de WhatsApp quedó aprobado por Meta.
- Definir la **política de retención de las selfies** (cuánto tiempo se guardan y borrado automático); es lo que más espacio ocupa.
- Opcionales: reporte para la STPS, horas extra, días festivos, recrear la plantilla `alta_empleado` en la cuenta nueva.

### Ideas evaluadas, aún sin hacer
- **Capacidad:** con el plan gratis de Supabase (1 GB de archivos) el límite real son las selfies: unos 30 a 50 empleados con selfie en cada registro, salvo que se borren o se apague la selfie. El plan Pro soporta cientos o miles. Medido el 2026-12-11: una selfie pesa unos 135 KB y el resto de una checada (registro, sesión, mensajes y bitácora) unos 8 KB, así que sin selfie el límite pasa a ser la base de datos (500 MB): unos 5 a 10 meses con 100 empleados en el plan gratis.
- **Reconocimiento facial:** hoy la selfie solo es evidencia, no se compara con nada. Compararla con una foto de referencia (por ejemplo con AWS Rekognition) exigiría consentimiento expreso y actualizar el aviso de privacidad (dato biométrico, LFPDPPP). Decisión: por ahora se queda como está.
- **Dejar de depender del NAS:** el panel ya está en Cloudflare Pages (2026-12-11). Falta el respaldo, que puede pasar a GitHub Actions; la base, el login, los archivos y las funciones ya están en Supabase.

## 9. Versiones del panel

La versión se ve en el panel, en **Cuenta → Versión de la aplicación**, y vive en `VERSION` de `docs/panel/sw.js` (formato mayor.menor.parche; subirla hace que los teléfonos detecten la actualización).

| Versión | Fecha | Qué trae |
|---|---|---|
| **2.4.0** | 2026-12-23 | **Vacaciones:** saldo por antigüedad (tabla de la LFT), solicitudes, aprobación, rechazo y cancelación con motivo; al aprobar se anota en el kárdex. **Expedientes:** el dueño elige los documentos requeridos (Administrar → Expediente), los documentos pueden llevar fecha de vencimiento y el panel avisa quién tiene el expediente incompleto o documentos vencidos o por vencer (en el Kárdex y en la pestaña Expedientes). Requiere las migraciones `20261223000200` y `20261223000300`. |
| **2.3.0** | 2026-12-23 | Pestaña **Sueldo**: historial de salario por empleado (monto, periodicidad, vigente desde y motivo), visible solo para dueño y administrador. No se edita ni se borra, solo se anula con motivo; deja un movimiento en el kárdex sin el monto. Requiere la migración `20261223000100` (tabla `empleado_salarios` y funciones `registrar_salario` y `anular_salario`). |
| **2.2.0** | 2026-12-11 | Administrar → **Respaldo**: el dueño o administrador descarga un archivo (`.json`) con empleados, registros, correcciones, horarios, sedes y kárdex de su empresa, para guardarlo en una PC o USB, y puede **restaurarlo** desde ese archivo. Restaurar solo agrega lo que falta (nunca cambia ni borra) y se puede repetir. El archivo lleva una huella que detecta si se dañó. No incluye selfies, adjuntos del kárdex ni usuarios del panel. Requiere la migración `20261211000200` (función `importar_respaldo`). |
| 2.1.5+ | 2026-12-11 | Sin cambio de versión del panel: la selfie queda **apagada por defecto** en todas las empresas (migración `20261211000100`); cada empresa la activa si la pide. |
| **2.1.5** | 2026-12-10 | Administrar → Lugares: el dueño o administrador decide si se pide y guarda la selfie, para toda la empresa y/o por sede («Igual que la empresa», «Sí» o «No»). Si se apaga, el bot ya no pide la foto y no se guarda ninguna; los registros anteriores conservan la suya. El supervisor no ve esta opción. |
| **2.1.4** | 2026-11-20 | Historial: cada registro ocupa una sola fila también en el celular (el texto se recorta con «…» y «Corregir» queda como botón con icono). |
| **2.1.3** | 2026-11-20 | Historial y Kárdex por trabajador: cada registro se muestra en una sola línea horizontal (en pantallas anchas) en lugar de una tarjeta de varias líneas; en el celular se acomoda en varias líneas. |
| **2.1.2** | 2026-11-20 | Kárdex: la cámara ahora se abre dentro de la página (vista en vivo y botón «Capturar»), así funciona también en computadora; en la 2.1.1 solo abría el selector de archivos en Chrome de escritorio. Si el navegador no ofrece cámara, se usa el selector con captura. |
| **2.1.1** | 2026-11-20 | Kárdex: al subir un documento se puede **tomar la foto con la cámara** del dispositivo (además de elegir un PDF o imagen). |
| **2.1.0** | 2026-11-20 | **Kárdex por empleado:** historia laboral, incidencias y ausencias, notas y sanciones, y documentos (PDF o imagen) con anulación auditada. Tabla `kardex_eventos`, bucket `kardex` y migración `20261120000100`. |
| **2.0.3** | 2026-11-15 | Arreglo: «Versión de la aplicación» en Cuenta ya no se queda en «desconocida» tras una recarga forzada (se la pide al service worker aunque no controle la página y, si no contesta, la lee de `sw.js`). |
| **2.0.2** | 2026-11-15 | Arreglos: la pantalla Cuenta mostraba la palabra «null» cuando solo hay una empresa; y el service worker ahora pide sus archivos a la red al actualizar (antes podía guardar copias viejas que el navegador ya tenía). |
| **2.0.1** | 2026-11-15 | Tutoriales animados en la ayuda de la app (Cuenta → Tutoriales en imágenes): corregir o agregar una checada, invitar a un empleado y ver un reporte. Los GIF están en `docs/panel/ayuda/` y se grabaron con la vista de ejemplo (`demo.html`), sin datos reales. |
| **2.0.0** | 2026-11-15 | Sección **Historial** por trabajador (ver, corregir hora o tipo, anular y agregar registros olvidados, con motivo y aprobación al momento). Mi historial en el menú de WhatsApp. Eliminar sedes y geocercas sin historial. Empleados sin geocerca. Ayuda de la app renovada. Migración `20261115000100` (cambio de tipo en `registros_efectivos`). |
| 1.x | 2026-10 a 2026-11 | Panel Hoy, Equipo, Correcciones, Reportes (CSV, Excel, PDF), Lugares, Horarios, Administración de usuarios y empresas, PWA con modo sin conexión, alta por WhatsApp sin plantilla, respaldo al NAS. |

## 10. Más documentación

| Documento | Contenido |
|---|---|
| [`funcionalidades.md`](funcionalidades.md) | Funcionalidades y prioridades (MVP, v2, v3). |
| [`esquema-bd.md`](esquema-bd.md) | Esquema de la base y decisiones. |
| [`webhook-whatsapp.md`](webhook-whatsapp.md) | Flujo del bot y de las funciones. |
| [`despliegue-nas.md`](despliegue-nas.md) | Panel en el NAS y acceso desde fuera. |
| [`respaldos.md`](respaldos.md) | Respaldo diario al NAS y respaldo por archivo desde el panel. |
| [`arquitectura.md`](arquitectura.md) | Mapas anteriores del sistema y de la infraestructura. |
| [`hoja-de-ruta-panel.md`](hoja-de-ruta-panel.md) | Avance del panel. |
| [`../PRODUCT.md`](../PRODUCT.md), [`../DESIGN.md`](../DESIGN.md) | Producto y diseño. |
