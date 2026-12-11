# Respaldo diario al NAS

Hasta ahora Supabase era el único lugar de los datos: su API no lista respaldos y no hay recuperación a un punto en el tiempo. Este respaldo copia cada día la base y las selfies a tu NAS Synology.

Archivos: [`respaldo/respaldar.sh`](../respaldo/respaldar.sh) (el script), [`respaldo/respaldo.env.ejemplo`](../respaldo/respaldo.env.ejemplo) (la configuración), [`respaldo/crear_usuario_respaldo.sql`](../respaldo/crear_usuario_respaldo.sql) (usuario de solo lectura). Prueba: `bash tests/respaldo/prueba.sh`.

## Cómo quedó instalado en este NAS (2026-11-15)
- **Usuario de la base:** `respaldo`, de solo lectura. Supabase no deja darle acceso al esquema `auth` (el rol `postgres` no tiene permiso para otorgarlo), así que **no se respaldan los usuarios del panel** (`SALTAR_AUTH=1`). Son pocos y se recrean desde Administrar con una clave temporal. Si algún día quieres respaldarlos, usa el usuario `postgres` en `SUPABASE_DB_URL` y quita `SALTAR_AUTH`.
- **Carpeta:** `/volume1/Docker/relojchecador-respaldos` (fuera del repositorio, permisos `700`). Ahí viven `respaldo.env` (con las contraseñas, `600`), `db/`, `selfies/`, `logs/` y `ESTADO.txt`. No está cifrada: si prefieres una carpeta compartida cifrada, cambia `DESTINO` y mueve el contenido.
- **El script corre desde el repositorio** (`respaldo/respaldar.sh`), así un `git pull` lo actualiza solo. La tarea de DSM lo llama con la configuración fuera del repositorio:
  ```
  RC_CONFIG=/volume1/Docker/relojchecador-respaldos/respaldo.env sh /volume1/Docker/relojchecadorwhatsapp/respaldo/respaldar.sh
  ```

## Respaldo por archivo, desde el panel
Además del respaldo diario al NAS, el dueño o administrador puede bajar un archivo cuando quiera y guardarlo en una computadora o en una USB. Está en **Administrar → Respaldo**.

**Descargar.** Un botón genera `respaldo_<empresa>_<fecha>.json` con: sedes, geocercas, horarios, días festivos, empleados, horario de cada empleado, consentimientos, registros de checada, correcciones y kárdex (solo el texto). **No incluye** las selfies, los documentos adjuntos del kárdex, los usuarios del panel ni la bitácora: para eso sirve el respaldo del NAS. El archivo trae una huella (SHA-256) que permite saber si se dañó o alguien lo modificó. Contiene datos personales: guárdalo como guardarías la nómina.

**Restaurar.** Se elige el archivo, el panel lo revisa (formato, empresa, huella) y muestra un resumen; solo entonces se puede pulsar **Restaurar**. Reglas:
- **Solo agrega lo que falta.** Si un registro, empleado o sede ya existe (mismo identificador), se deja como está. Nunca cambia ni borra, por eso se puede repetir sin riesgo y no duplica registros ni bitácora.
- Solo restaura en **la misma empresa** del archivo: uno de otra empresa se rechaza.
- Va por lotes de 500 filas, en el orden de las dependencias (sedes → empleados → registros → correcciones). Cada lote es todo o nada; si se interrumpe, se vuelve a pulsar y continúa donde quedó.
- Un usuario del panel que ya no exista (por ejemplo, quien creó un registro manual) se sustituye por quien restaura, y el original queda anotado en el motivo.
- Los datos de la tabla `registros` siguen siendo inmutables: restaurar solo inserta.

**Cuándo sirve y cuándo no.** Sirve para recuperar datos borrados por error o para tener una copia fuera de Supabase y del NAS. Si se perdiera todo el proyecto de Supabase, la recuperación completa sigue siendo el volcado del NAS (sección «Restaurar» de arriba): el archivo del panel solo restaura sobre una empresa que ya existe y tiene su dueño.

**Plazo de conservación.** Los registros de checada y salida deben conservarse durante el último año de la relación laboral y hasta un año después de que termine. Estos archivos son una copia, no sustituyen que la base los conserve.

**Técnico.** Función `public.importar_respaldo(p_empresa, p_tabla, p_filas)` (migración `20261211000200`), solo para dueño y administrador de la empresa; fuerza `empresa_id` a la empresa indicada y usa `on conflict do nothing`. Prueba: `cd tests/importar && node prueba.mjs` (9 comprobaciones contra un PostgreSQL real con PGlite: restaurar en una empresa vacía, repetir, usuarios inexistentes, otra empresa, permisos, lotes inválidos).

## Qué respalda

| Qué | Dónde queda en el NAS | Contenido |
|---|---|---|
| La base | `db/base-AAAA-MM-DD.dump` | Estructura y datos de los esquemas `public` y `private`: empresas, sedes, empleados, registros, correcciones, bitácora, horarios y las reglas de seguridad |
| Usuarios del panel | `db/auth-AAAA-MM-DD.dump` | Solo los datos de `auth.users` y `auth.identities`. **Se omite con `SALTAR_AUTH=1`** (el usuario de solo lectura no puede leerlos) |
| Selfies | `selfies/` | Copia del bucket privado. **Solo agrega:** si una selfie desaparece de Supabase, la copia del NAS se queda |
| Señal de vida | `ESTADO.txt` y `logs/` | Cuándo fue el último respaldo bueno y el detalle de cada corrida |

Se conservan **todos los respaldos de los últimos 30 días** y **el del día 1 de cada mes durante 12 meses**. Los valores se cambian en `respaldo.env`.

El script **verifica cada archivo antes de darlo por bueno**: que `pg_restore` lo pueda leer, que traiga las tablas importantes y que no esté casi vacío. Si algo falla, termina con error, no deja un respaldo falso y no actualiza `ESTADO.txt`.

## Lo que necesitas
- El NAS con **Container Manager** (DSM 7) y espacio libre. Por referencia, la base de hoy pesa poco; lo que crece son las selfies.
- Acceso de administrador a DSM y a tu proyecto de Supabase.
- Unos 30 minutos la primera vez.

## Paso a paso

### 1. Usuario de solo lectura en Supabase
Así, si alguien roba la contraseña guardada en el NAS, puede leer pero no cambiar ni borrar nada.
1. Abre [`respaldo/crear_usuario_respaldo.sql`](../respaldo/crear_usuario_respaldo.sql) y cambia `PON_AQUI_UNA_CONTRASENA_LARGA` por una contraseña larga de **solo letras y números**. Guárdala: la usarás en el paso 3.
2. Pégalo completo en el **SQL Editor** de Supabase y córrelo. Al final debe mostrar `respaldo | t`.
3. Si el primer comando da error por `BYPASSRLS`, no te quedes sin respaldo: usa el usuario `postgres` (con su contraseña) en el paso 3. Tiene más permisos, pero el respaldo es el mismo.

### 2. Llaves S3 para las selfies
En Supabase: **Project Settings > Storage > S3 Connection > New access key**. Copia el *Access key ID* y el *Secret access key* (el secreto solo se muestra una vez) y el *Endpoint*.

### 3. La cadena de conexión
En Supabase, botón **Connect** > **Session pooler** > URI. Reemplaza la contraseña por la del usuario `respaldo` (el usuario tiene la forma `respaldo.bclmvyifdxalnfxzjmyj`). Usa el pooler porque funciona por IPv4; la conexión directa puede requerir IPv6.

### 4. Preparar el NAS
1. **Panel de control > Carpeta compartida > Crear** una carpeta `respaldos`. Conviene **cifrarla** (opción al crearla): los respaldos tienen datos personales y contraseñas cifradas de los usuarios.
2. Dentro, crea la carpeta `relojchecador`. Copia ahí (File Station) `respaldar.sh` y `respaldo.env.ejemplo`; renombra este último a `respaldo.env`.
3. Edita `respaldo.env` con tus valores. **Sin comillas.** Si tu carpeta no está en `/volume1`, cambia `DESTINO`.
4. Por SSH, o desde una tarea de DSM, protege el archivo: `chmod 600 /volume1/respaldos/relojchecador/respaldo.env`. **Nunca lo subas a GitHub**: el repositorio es público.
5. En **Container Manager > Registro**, busca y descarga las imágenes `postgres` (etiqueta `17`) y `amazon/aws-cli`.

### 5. Probarlo a mano
**Panel de control > Programador de tareas > Crear > Tarea programada > Script definido por el usuario.** Usuario `root`, sin programación (o desactivada) y como comando:
```
sh /volume1/respaldos/relojchecador/respaldar.sh
```
Selecciónala y toca **Ejecutar**. Después revisa:
- `ESTADO.txt` debe tener la fecha de hoy y la línea `selfies=` con un número;
- `db/` debe tener `base-HOY.dump` y `auth-HOY.dump`;
- `logs/respaldo-AAAA-MM.log` debe terminar con «Respaldo terminado».

La primera vez tarda más porque baja todas las selfies. Si falla, el log dice por qué (contraseña mala, imagen sin descargar, sin espacio...).

### 6. Programarlo cada día
En esa tarea: **Programar > Diariamente** a una hora tranquila (por ejemplo 03:00). En **Configuración de la tarea**, marca **Enviar detalles de la ejecución por correo** y **Enviar solo cuando el script termine de forma anormal**; para eso DSM necesita tener el correo configurado en **Panel de control > Notificación**. El script termina con error siempre que algo falla, así que ese aviso es tu alarma.

### 7. Saber que sigue funcionando
Abre `ESTADO.txt` de vez en cuando: debe decir la fecha de ayer o de hoy. Si el NAS estuvo apagado o el correo no llega, esta es la señal de que algo se detuvo.

## Restaurar
Los comandos son de un equipo con Docker (puede ser el mismo NAS por SSH). Sustituye las fechas.

**Para consultar o recuperar datos** (por ejemplo una inspección): levanta un Postgres temporal y restaura ahí. No toques tu Supabase.
```
docker run -d --name rc-restaurada -e POSTGRES_PASSWORD=temporal -v /volume1/respaldos/relojchecador/db:/db:ro postgres:17
docker exec rc-restaurada psql -U postgres -c "create schema auth; create schema extensions; create extension btree_gist schema extensions; create table auth.users (id uuid primary key default gen_random_uuid(), aud text, role text, email text, raw_user_meta_data jsonb); create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id), provider text); create function auth.uid() returns uuid language sql stable as \$\$ select null::uuid \$\$; create role anon nologin; create role authenticated nologin; create role service_role nologin;"
docker exec rc-restaurada pg_restore -U postgres -d postgres --data-only --no-owner /db/auth-AAAA-MM-DD.dump
docker exec rc-restaurada pg_restore -U postgres -d postgres --no-owner /db/base-AAAA-MM-DD.dump
```
El único mensaje de error esperado es `schema "public" already exists`: es inofensivo. **No restaures solo los datos sobre una estructura ya creada:** los disparadores de la base volverían a escribir la bitácora y la duplicarían; el volcado completo los crea *después* de cargar los datos.

**Si Supabase se perdiera por completo:** se crea un proyecto nuevo, se restaura igual que arriba (sus usuarios `anon`, `authenticated` y `service_role` ya existen), se aplican las migraciones de Storage (`20261016000100`) y se vuelven a subir las selfies de `selfies/` al bucket. Esto **no se ha ensayado contra Supabase**: practícalo una vez con un proyecto de prueba, antes de necesitarlo.

## Seguridad y límites
- **Contraseñas:** `respaldo.env` solo lo lee su dueño (`chmod 600`); la URL de la base no aparece en los logs ni en la lista de procesos.
- **El NAS es ahora una pieza crítica:** si se rompe o se roba, se van los respaldos. Haz una segunda copia fuera de ahí (Hyper Backup hacia la nube o un disco USB que guardes en otro lugar).
- Los respaldos contienen datos personales de los empleados y las selfies: cifra la carpeta compartida y limita quién tiene acceso.
- Un respaldo que nunca se restauró no es de fiar: restaura uno cada tres meses en un Postgres temporal.

## Qué está probado y qué no
- **Probado** (`bash tests/respaldo/prueba.sh`, 29 comprobaciones): contra un PostgreSQL 16 real con las migraciones del repositorio y un `docker` simulado. Cubre el respaldo, la verificación, que se pueda **restaurar en una base vacía con los mismos datos** (empleados, empresas, usuarios, bitácora sin duplicados, funciones de seguridad, inmutabilidad de registros), que no borre selfies ya respaldadas, la limpieza (30 días y uno por mes), el bloqueo contra dos corridas a la vez y los fallos (base o selfies inaccesibles, S3 sin configurar).
- **Sin probar:** Docker real y el NAS, el Session pooler de Supabase con el usuario `respaldo` y la sincronización S3 con llaves reales. El protocolo S3 de tu proyecto sí responde (`Missing signature`). Por eso el primer paso a mano (paso 5) es obligatorio.
