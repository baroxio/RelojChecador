# Hoja de ruta del panel (pedido del 2026-10-19)

Lo que el dueño pidió para el panel, separado por fases. **Fase 1 ya está hecha**; las demás esperan decisiones (ver el final).

## Fase 1: app instalable, cuenta y ayuda (hecha)
- [x] App instalable en Android (manifiesto, íconos, service worker). Se abre sin internet; los datos de empleados, selfies y sesiones **nunca** se guardan en la caché del service worker.
- [x] Barra con el usuario en grande y, debajo, la empresa y el rol.
- [x] El menú "Más" pasó a **Cuenta**: usuario, empresa, ayuda, versión, "Buscar actualización", instalar, conexión, cómo se usa y datos del desarrollador.
- [x] Actualización automática: la app busca versiones nuevas al abrirse, al volver a ella y cada hora; avisa con "Actualizar ahora". Una versión que ya esperaba al abrir se activa sola.
- [x] Sin internet: la app abre, avisa "Sin conexión" y Hoy muestra lo último cargado, marcado como tal. Los cambios (altas, correcciones) necesitan conexión.
- Al publicar un cambio hay que **subir `VERSION` en `docs/panel/sw.js`**; si no, los teléfonos no detectan la versión nueva.

## Fase 2: usuarios, roles y empresas (aplicada y desplegada; falta probarla en vivo)
Decisión del dueño: **RH es simplemente administrador de su empresa**; no hay un rol nuevo. Los roles siguen siendo dueño, administrador, supervisor y consulta.

Reglas (las aplica el servidor; el panel solo muestra u oculta opciones):
- El **dueño** puede dar de alta a cualquier rol, incluido otro dueño o administrador.
- El **administrador** da de alta, cambia, da de baja y reinicia la contraseña de **supervisores y consulta**. No toca a dueños ni a otros administradores.
- Nadie cambia su propio rol ni se da de baja a sí mismo, y la empresa siempre conserva al menos un dueño activo.
- Un usuario dado de baja no puede hacer nada.
- Pueden dar de alta o baja a empleados el dueño y el administrador (ya era así).

Piezas:
- `supabase/migrations/20261019000300_usuarios_y_plataforma.sql`: tabla `plataforma_admins` (**vacía**), función `miembros_de_empresa()` y `usuario_id_por_correo()`.
- Edge Function `administrar` (crear usuario, cambiar rol, baja y reactivación, reiniciar clave; y, solo para el administrador de la plataforma, listar, crear y renombrar empresas y unirse a una). Crea el usuario de Auth con una **contraseña temporal de un solo uso**, que se muestra una vez; al entrar, la app obliga a elegir una propia.
- Panel: pantalla **Administrar** (Usuarios y, si aplica, Empresas), cambio de empresa para quien pertenece a varias, y cambio de contraseña en Cuenta.
- Pruebas: 7 de reglas de permisos y 25 de la función con base simulada, más las de la interfaz.

### Cómo se activó (2026-11-03)
1. Migración aplicada en el SQL Editor de Supabase y verificada (tabla `plataforma_admins` con RLS y su política, `miembros_de_empresa()` y `usuario_id_por_correo()`).
2. La función `administrar` se desplegó sola con el `git push` (GitHub Actions, ejecución en verde del 2026-10-19).
3. **Opcional: ser administrador de la plataforma.** Solo si quieres administrar todas las empresas, corre (con tu correo):
```sql
insert into public.plataforma_admins (user_id)
select id from auth.users where email = 'TU_CORREO'
returning user_id;
```
   Sin esa fila, nadie ve la pestaña Empresas.

## Fase 3: sedes, geocercas y horarios (hecha, falta probar en vivo)
Todo se escribe desde el panel con la sesión del usuario: las políticas RLS que ya existían (`sedes_write`, `geocercas_write`, `horarios_write`, `horario_dias_write`, `empleado_horarios_write`) permiten solo a dueño y administrador, así que no hace falta función de servidor ni migración.
- **Administrar > Lugares:** crear y editar sedes (nombre, dirección, zona horaria de México), desactivarlas, y por sede agregar, editar y desactivar geocercas. La ubicación se toma con "Usar mi ubicación actual" parado en el lugar, o pegando las coordenadas de Google Maps; el radio va de 10 a 5000 m. Las geocercas no se borran porque los registros las referencian: se desactivan.
- **Administrar > Horarios:** crear, editar y eliminar horarios con días, entrada, salida, pausa y tolerancias. Un horario asignado a empleados no se puede eliminar.
- **Equipo > detalle del empleado:** asignar o quitar el horario. El cambio rige desde hoy: la asignación vigente se cierra hoy y queda en el historial (`empleado_horarios.vigencia`).
- **Equipo > detalle del empleado > Editar datos:** nombre, celular, sede, número de empleado y fecha de ingreso (solo dueño y administrador; la bitácora de la base guarda el antes y el después). Solo se manda lo que cambió. Dos efectos a tener en cuenta: cambiar el **celular** revoca **al instante** el WhatsApp anterior (lo hace la base con un disparador, migración `20261103000100`, aplicada en la base real el 2026-11-03; su prueba `supabase/tests/revocar_vinculos_prueba.sql` dio TODO OK allí; el vínculo queda en el historial con el motivo `telefono_cambiado`) y hay que invitar de nuevo al empleado para que registre desde el número nuevo; cambiar la **sede** cambia la geocerca contra la que se valida su ubicación (los registros anteriores conservan su sede). La fecha de ingreso evita que los reportes cuenten faltas anteriores a ella.
- Pendiente: reactivar a un empleado dado de baja, mapa dibujado para ajustar el círculo (se evitó un servicio de mapas externo por privacidad y para que el panel siga funcionando sin dependencias), jornada partida desde la pantalla (la base ya la soporta) y días festivos.

## Fase 4: avisos y registro sin internet (migrada y desplegada; falta probar con celular y pedir la plantilla)
**Registro sin internet ("registro diferido").** Límite de fondo: sin internet el empleado no recibe los mensajes del bot, y la hora que Meta entrega es la de **recepción en sus servidores**, no la del celular. Por eso la hora de un registro hecho sin conexión no se puede deducir; la declara el empleado:
1. Sin internet escribe `entrada 8:55` (o `salida 18:05`, `pausa 14:00`), comparte su ubicación y manda su selfie. WhatsApp los entrega en orden al reconectar.
2. El bot los procesa como un registro normal: se valida la geocerca con la ubicación enviada y el registro queda con la hora del servidor (los registros no se editan).
3. Si la hora que dijo difiere más de 3 minutos de la del servidor, el registro lleva la señal `registro_diferido` y se crea una **corrección pendiente** (`modificar_hora`, origen `empleado`) con su hora. En Correcciones el supervisor la ve como "Pedida por el empleado" y la aprueba o rechaza; solo al aprobarla cambia la hora efectiva.
- La hora debe ser de las últimas 24 h; una hora que aún no llega hoy se entiende como de ayer; más de 5 min en el futuro se rechaza.
- Migración: `20261020000100_registro_diferido.sql` (columna `sesiones_registro.hora_declarada`).

**Aviso de alta por WhatsApp.** `crear-invitacion` envía una plantilla de Meta al empleado cuando existe el secreto `WHATSAPP_PLANTILLA_ALTA`. Sin él (o si Meta falla) todo sigue como antes: el panel ofrece el botón "Enviar por WhatsApp" desde el teléfono del dueño. Para activarlo:
1. **Hecho el 2026-10-20:** plantilla `alta_empleado` (Utilidad, español México) enviada a revisión en la cuenta *Test WhatsApp Business Account* de Meta. Cuerpo, con 3 variables: `Hola {{1}}, ya estás dado de alta en {{2}} para registrar tu asistencia por WhatsApp. Cuando quieras empezar, abre este enlace: {{3}} Si tienes dudas, habla con tu empresa.` ({{1}} nombre, {{2}} empresa, {{3}} enlace; el código lo exige así el orden que usa `crear-invitacion`).
   - Meta rechaza como Utilidad las plantillas que parecen un código de verificación; el primer texto ("...envía el mensaje que aparece: {{3}}") disparó esa advertencia y por eso se reescribió, y el ejemplo de {{3}} no lleva código.
2. Cuando Meta la apruebe (estado *Active*), guardar en Supabase > Edge Functions > Secrets: `WHATSAPP_PLANTILLA_ALTA` = `alta_empleado` (y `WHATSAPP_PLANTILLA_IDIOMA` solo si no es `es_MX`; el idioma enviado es *Spanish (MEX)* = `es_MX`).

## Fase 5: reportes (primera entrega construida; falta probarla con datos reales)
Pantalla **Reportes** en el menú, para todos los roles (el supervisor ve solo sus sedes por RLS). No necesita migración ni función de servidor: lee `registros_efectivos` (con las correcciones aprobadas ya aplicadas), empleados y horarios con la sesión del usuario.
- **Reporte de asistencia por periodo:** esta semana, semana pasada, quincena, mes, mes pasado o fechas elegidas (máximo 62 días), con filtro por sede. Por empleado: asistencias, faltas, retardos, horas trabajadas y, al tocarlo, el detalle día por día (estado, entrada, salida, horas, si hubo corrección o señales).
- **Reglas de cálculo** (en `docs/panel/logic.js`, con pruebas):
  - Una jornada empieza en una entrada y termina en la siguiente salida; las pausas se descuentan y un turno nocturno cuenta el día en que empezó.
  - Falta = día laboral según el horario de entonces, sin registros, dentro de su alta (ingreso y baja). Hoy cuenta como falta una hora después de la entrada esperada.
  - Retardo = primera entrada del día pasada la tolerancia del horario.
  - Sin horario asignado no se calculan faltas ni retardos. Un día sin salida no suma horas y se avisa.
  - Trabajar en un día de descanso se muestra aparte.
- **Exportar a CSV** (abre en Excel con acentos): resumen por empleado y detalle por día. Las celdas que empiezan con `=`, `+`, `-` o `@` se protegen contra fórmulas.
- **Excel y PDF:** *Descargar Excel* genera un `.xlsx` con las hojas Resumen y Detalle (escritor propio en `docs/panel/xlsx.js`, sin librerías y sin enviar datos a ningún servicio) y *Guardar PDF* abre el diálogo de impresión con una hoja preparada ("Guardar como PDF"). Salen de las mismas filas que el CSV.
- Pendiente de reportes: reporte para inspección STPS (registros con sello y traza de correcciones), horas extra, salida anticipada, días festivos, prenómina y exportación para sistemas de nómina.

## Fase 6: respaldo diario al NAS (construido; falta instalarlo en el NAS)
Hasta ahora Supabase era el único lugar de los datos (la API no lista respaldos y no hay recuperación a un punto en el tiempo). Guía paso a paso en [`docs/respaldos.md`](respaldos.md); código en `respaldo/`.
- Cada día, desde el Programador de tareas del NAS (con Container Manager): `pg_dump` de los esquemas `public` y `private`, los datos de los usuarios del panel (`auth.users` y `auth.identities`) y la sincronización del bucket de selfies por S3. Todo en contenedores: el NAS no instala nada.
- Verifica cada archivo antes de darlo por bueno, no deja un respaldo falso si algo falla y termina con error para que DSM avise por correo. Conserva 30 días y el del día 1 de cada mes durante 12 meses. Nunca borra selfies ya respaldadas.
- Usuario de **solo lectura** en Supabase (`respaldo/crear_usuario_respaldo.sql`); la contraseña vive solo en `respaldo.env` del NAS (no en el repositorio, que es público).
- Probado con un PostgreSQL 16 real y un `docker` simulado (`bash tests/respaldo/prueba.sh`, 29 comprobaciones), incluida la **restauración en una base vacía con los mismos datos**. **Sin probar:** Docker real, el NAS, el Session pooler con el usuario `respaldo` y la sincronización S3 con llaves reales: la primera corrida a mano es obligatoria.
- Pendiente: instalarlo, ensayar una restauración contra un proyecto de Supabase de prueba, y una segunda copia fuera del NAS (Hyper Backup).

## Fase 7: historial por trabajador y corrección directa (versión 2.0.0)
Pantalla **Historial** en el menú (`#/historial?empleado=ID`), también desde la ficha de Equipo y el detalle de Hoy.
- Lista los registros de un trabajador en un rango de fechas (por defecto 14 días), agrupados por día local, con canal, señales y las correcciones que tuvo (corregido, anulado, pendiente, agregado a mano). La unión de registros y correcciones está en `armarHistorial` de `docs/panel/logic.js`, con pruebas.
- Dueño, administrador y supervisor (solo de sus sedes) pueden **corregir** (hora, tipo o ambos), **anular** (dos pasos) y **agregar** un registro olvidado. Cada cambio exige un motivo y se guarda como una corrección que el panel aprueba al momento con `resolver_correccion`; el original no se toca. No hace falta función de servidor.
- Para cambiar el tipo, la migración `20261115000100_corregir_tipo_de_registro.sql` hace que `registros_efectivos` use `nuevo_tipo` de la última modificación aprobada (aplicada en la base real el 2026-11-15).
- Límites: un registro anulado o agregado a mano no se deshace desde el panel; con una corrección pendiente en el registro no se ofrece Corregir hasta resolverla.
- Relleno por horario: el 2026-11-15 se agregaron por SQL 24 entradas y salidas faltantes del 9 al 14 de noviembre (David Rodríguez, Rigoberto Barocio y Verónica Velasco) como correcciones aprobadas con el motivo «Rellenado por el dueño según el horario». No son checadas reales y así quedan en el historial.
- Probado con la interfaz simulada (jsdom) y la lógica pura. **Sin probar:** en un navegador con datos reales.

## Fase 8: kárdex por empleado (versión 2.1.0)
Pestaña **Kárdex** (`#/kardex?empleado=ID`) con el expediente de cada trabajador.
- Categorías: historia laboral, incidencias y ausencias, notas y sanciones, documentos. Línea de tiempo con filtros, resumen anual de incidencias y «Mostrar anulados». La lógica pura (`armarKardex`, `validarEventoKardex`, `resumenKardex`) está en `docs/panel/logic.js`, con pruebas.
- Permisos: dueño, admin y supervisor (de sus sedes) ven y agregan; solo dueño y admin anulan, con motivo. Eventos inmutables por trigger; bitácora en cada cambio. Documentos en el bucket privado `kardex`.
- Migración `supabase/migrations/20261120000100_kardex_empleado.sql`: el SQL se validó en la base real dentro de una transacción que se revirtió (restricciones, trigger de inmutabilidad y políticas). Aplicada en la base real el 2026-11-20 (sin filas, bucket `kardex` creado, sin avisos nuevos de seguridad).
- Probado con jsdom (ver, agregar incidencia, subir documento, anular, enlace desde Equipo). **Sin probar:** en un navegador con datos reales, ni la subida real a Storage.
- Ideas para después: saldo de vacaciones por antigüedad (LFT), exportar el kárdex a PDF, avisos de documentos por vencer, borrado automático por política de retención.

## Fase 9: ajustes de uso (versiones 2.1.1 a 2.1.5)
- **2.1.1–2.1.2:** subir documentos del kárdex con foto; la cámara se abre dentro de la página (`getUserMedia`) porque Chrome de escritorio ignora `capture`. Sin probar en hardware real.
- **2.1.3–2.1.4:** Historial (y Kárdex en pantallas anchas) con una fila horizontal por registro; en el celular el Historial también ocupa una sola fila y «Corregir» es solo el icono.
- **2.1.5:** Administrar → Lugares: el dueño o administrador decide si se pide y guarda la selfie (empresa y, por sede, «Igual que la empresa», «Sí» o «No»). El servidor ya soportaba `selfie_requerida` en empresa, sede y empleado; falta la opción por empleado en el panel.

## Decisiones pendientes
1. ~~RH~~ Resuelto: RH = administrador de la empresa. Falta decidir quién será administrador de la plataforma (ver Fase 2).
2. ~~Registro sin internet~~ Resuelto por defecto: cuenta como registro con señal y corrección pendiente (ver Fase 4). Se puede cambiar si prefieres que solo quede como aviso.
3. Aviso de alta por WhatsApp: el código ya está listo; falta solicitar la plantilla a Meta (pasos en la Fase 4). Mientras tanto funciona el mensaje desde el teléfono del dueño.
