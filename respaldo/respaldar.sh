#!/bin/sh
# Respaldo diario de RelojChecador al NAS (Synology con Container Manager).
#
# Qué respalda, cada día:
#   db/base-FECHA.dump     estructura y datos de los esquemas public y private (empleados, registros,
#                          correcciones, bitácora, reglas de seguridad...)
#   db/auth-FECHA.dump     solo los datos de auth.users y auth.identities (los usuarios del panel);
#                          se omite con SALTAR_AUTH=1 cuando se usa el usuario de solo lectura
#   db/auth-FECHA.json     (AUTH_MODO=funcion) lo mismo en JSON, vía private.respaldo_auth(), para el usuario de solo lectura
#   selfies/               copia del bucket privado «selfies» (solo agrega; nunca borra lo que ya bajó)
#   archivos/BUCKET/       copia de cualquier otro bucket (por ejemplo «kardex»), con BUCKETS=todos
#
# Cómo corre: el Programador de tareas de DSM lo ejecuta a diario como root. Todo se hace con
# contenedores (postgres para pg_dump y aws-cli para las selfies), así el NAS no necesita instalar nada.
# Si algo falla termina con código distinto de 0: DSM puede avisar por correo cuando eso pasa.
#
# Configuración: respaldo.env junto a este script (o la ruta en RC_CONFIG). Ver respaldo.env.ejemplo.

set -u

CONFIG="${RC_CONFIG:-$(dirname "$0")/respaldo.env}"
[ -f "$CONFIG" ] || { echo "Falta el archivo de configuración: $CONFIG" >&2; exit 2; }
# El archivo se lee como TEXTO (CLAVE=valor, una por línea), no se ejecuta: así una contraseña con
# caracteres como & $ # ? ! no se interpreta como código. Se aceptan comillas alrededor del valor.
CR=$(printf '\r')
while IFS= read -r linea || [ -n "$linea" ]; do
  linea=${linea%"$CR"}
  case "$linea" in ''|'#'*) continue ;; esac
  clave=${linea%%=*}; valor=${linea#*=}
  case "$clave" in ''|*[!A-Za-z0-9_]*) continue ;; esac
  case "$valor" in \'*\') valor=${valor#\'}; valor=${valor%\'} ;; \"*\") valor=${valor#\"}; valor=${valor%\"} ;; esac
  export "$clave=$valor"
done < "$CONFIG"

: "${DESTINO:?Falta DESTINO en $CONFIG}" "${SUPABASE_DB_URL:?Falta SUPABASE_DB_URL en $CONFIG}"
DOCKER="${DOCKER:-docker}"
IMAGEN_POSTGRES="${IMAGEN_POSTGRES:-postgres:17}"
IMAGEN_AWSCLI="${IMAGEN_AWSCLI:-amazon/aws-cli}"
BUCKET="${BUCKET:-selfies}"
DIAS_DIARIOS="${DIAS_DIARIOS:-30}"   # cuántos días se conservan todos los respaldos
MESES="${MESES:-12}"                 # cuántos respaldos del día 1 de cada mes se conservan
MIN_LIBRE_MB="${MIN_LIBRE_MB:-1024}" # espacio libre mínimo para empezar
TABLAS_CLAVE="${TABLAS_CLAVE:-empresas sedes empleados registros correcciones medios horarios bitacora}"

mkdir -p "$DESTINO/db" "$DESTINO/selfies" "$DESTINO/logs" || { echo "No pude crear $DESTINO" >&2; exit 2; }
LOG="$DESTINO/logs/respaldo-$(date +%Y-%m).log"
log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG"; }
fallar() { log "ERROR: $*"; printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# El archivo de configuración tiene contraseñas: que solo lo lea su dueño.
if [ -n "$(find "$CONFIG" -maxdepth 0 -perm -004 2>/dev/null)" ]; then
  log "AVISO: $CONFIG lo puede leer cualquier usuario del NAS; corre: chmod 600 $CONFIG"
fi

# Un solo respaldo a la vez. Un bloqueo de más de 6 horas es de un proceso que murió.
LOCK="$DESTINO/.respaldo.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +360 2>/dev/null)" ]; then
    rmdir "$LOCK" && mkdir "$LOCK" || fallar "no pude renovar el bloqueo viejo $LOCK"
  else
    fallar "ya hay un respaldo en curso (si no es así, borra la carpeta $LOCK)"
  fi
fi
trap 'rmdir "$LOCK" 2>/dev/null; rm -f "$DESTINO"/db/.tmp-* 2>/dev/null' EXIT

libre_mb=$(df -Pk "$DESTINO" | awk 'NR==2 { print int($4 / 1024) }')
[ "${libre_mb:-0}" -ge "$MIN_LIBRE_MB" ] || fallar "queda poco espacio en el NAS: ${libre_mb:-0} MB libres, se piden al menos $MIN_LIBRE_MB MB"

if [ -z "${S3_ENDPOINT:-}" ] && [ "${SALTAR_SELFIES:-0}" != "1" ]; then
  fallar "falta S3_ENDPOINT para respaldar las selfies (si no las quieres, pon SALTAR_SELFIES=1)"
fi

FECHA=$(date +%Y-%m-%d)
log "Inicio del respaldo $FECHA"

# --- Base de datos -----------------------------------------------------------
# dump NOMBRE "esquema:tabla ..." BYTES_MINIMOS argumentos-de-pg_dump
#   Las tablas indicadas deben aparecer en el respaldo; BYTES_MINIMOS descarta archivos casi vacíos
#   (cada volcado tiene el suyo: pocos usuarios pesan poco y aun así es un respaldo válido).
dump() {
  nombre=$1; requeridas=$2; minimo=$3; shift 3
  tmp_host="$DESTINO/db/.tmp-$nombre-$FECHA.dump"
  rm -f "$tmp_host"
  # La URL va por variable de entorno, no por argumentos: así no se ve en la lista de procesos.
  DBURL="$SUPABASE_DB_URL" "$DOCKER" run --rm -e DBURL -v "$DESTINO/db:/out" --entrypoint sh "$IMAGEN_POSTGRES" \
    -c 'out="$1"; shift; pg_dump "$DBURL" --format=custom --no-owner --file="$out" "$@"' \
    sh "/out/.tmp-$nombre-$FECHA.dump" "$@" >>"$LOG" 2>&1 || fallar "pg_dump falló en $nombre (detalles en $LOG)"

  [ -s "$tmp_host" ] || fallar "el respaldo $nombre quedó vacío"
  tamano=$(wc -c < "$tmp_host")
  [ "$tamano" -ge "$minimo" ] || fallar "el respaldo $nombre es sospechosamente chico ($tamano bytes; se esperaban al menos $minimo)"

  # Se comprueba que el archivo se pueda leer y que traiga las tablas importantes.
  listado=$("$DOCKER" run --rm -v "$DESTINO/db:/out:ro" --entrypoint sh "$IMAGEN_POSTGRES" \
    -c 'pg_restore --list "$1"' sh "/out/.tmp-$nombre-$FECHA.dump" 2>>"$LOG") || fallar "el respaldo $nombre no se puede leer con pg_restore"
  for t in $requeridas; do
    esquema=${t%%:*}; tabla=${t##*:}
    printf '%s\n' "$listado" | grep -Eq "TABLE DATA $esquema $tabla( |$)" || fallar "el respaldo $nombre no trae la tabla $esquema.$tabla"
  done

  mv -f "$tmp_host" "$DESTINO/db/$nombre-$FECHA.dump" || fallar "no pude guardar $nombre-$FECHA.dump"
  log "OK $nombre-$FECHA.dump ($tamano bytes)"
}

requeridas_public=""
for t in $TABLAS_CLAVE; do requeridas_public="$requeridas_public public:$t"; done
dump base "$requeridas_public" 20000 --schema=public --schema=private
# Usuarios del panel en JSON, con el usuario de solo lectura: la función private.respaldo_auth() (migración
# 20261211000300) pertenece a postgres y solo la puede ejecutar el rol «respaldo».
dump_auth_json() {
  tmp_host="$DESTINO/db/.tmp-auth-$FECHA.json"
  rm -f "$tmp_host"
  DBURL="$SUPABASE_DB_URL" "$DOCKER" run --rm -e DBURL -v "$DESTINO/db:/out" --entrypoint sh "$IMAGEN_POSTGRES" \
    -c 'out="$1"; psql "$DBURL" -X -A -t -v ON_ERROR_STOP=1 -c "select private.respaldo_auth()" > "$out"' \
    sh "/out/.tmp-auth-$FECHA.json" >>"$LOG" 2>&1 || fallar "no pude leer los usuarios del panel (detalles en $LOG)"
  [ -s "$tmp_host" ] || fallar "el respaldo de usuarios quedó vacío"
  tamano=$(wc -c < "$tmp_host")
  [ "$tamano" -ge 200 ] || fallar "el respaldo de usuarios es sospechosamente chico ($tamano bytes)"
  grep -Eq '"users": \[\{' "$tmp_host" || fallar "el respaldo de usuarios no trae ningún usuario"
  mv -f "$tmp_host" "$DESTINO/db/auth-$FECHA.json" || fallar "no pude guardar auth-$FECHA.json"
  log "OK auth-$FECHA.json ($tamano bytes)"
}

if [ "${SALTAR_AUTH:-0}" != "1" ]; then
  if [ "${AUTH_MODO:-pg_dump}" = "funcion" ]; then
    dump_auth_json
  else
    dump auth "auth:users auth:identities" 300 --data-only --table=auth.users --table=auth.identities
  fi
  estado_auth="respaldados"
else
  # El usuario de solo lectura de Supabase no puede leer el esquema auth (la plataforma no deja darle ese permiso).
  # Los usuarios del panel son pocos y se recrean desde Administrar con una clave temporal.
  estado_auth="omitidos"
  log "AVISO: usuarios del panel (auth) omitidos por configuración (SALTAR_AUTH=1)"
fi

# --- Archivos: selfies y cualquier otro bucket --------------------------------
# BUCKETS: lista separada por espacios, o «todos» para descubrirlos en Supabase. Por defecto solo BUCKET.
if [ "${SALTAR_SELFIES:-0}" != "1" ]; then
  : "${S3_ACCESS_KEY_ID:?Falta S3_ACCESS_KEY_ID en $CONFIG}" "${S3_SECRET_ACCESS_KEY:?Falta S3_SECRET_ACCESS_KEY en $CONFIG}"
  export AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION="${S3_REGION:-us-west-2}"
  lista_buckets="${BUCKETS:-$BUCKET}"
  if [ "$lista_buckets" = "todos" ]; then
    salida_s3=$("$DOCKER" run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION "$IMAGEN_AWSCLI" \
      --endpoint-url "$S3_ENDPOINT" s3 ls 2>>"$LOG") || fallar "no pude listar los buckets de Supabase (detalles en $LOG)"
    lista_buckets=$(printf '%s\n' "$salida_s3" | awk 'NF >= 3 { print $3 }' | tr '\n' ' ')
    [ -n "${lista_buckets%% }" ] || fallar "Supabase no devolvió ningún bucket"
  fi
  n_selfies=0
  resumen_archivos=""
  for b in $lista_buckets; do
    case "$b" in *[!A-Za-z0-9._-]*) fallar "nombre de bucket no válido: $b" ;; esac
    if [ "$b" = "selfies" ]; then carpeta="$DESTINO/selfies"; else carpeta="$DESTINO/archivos/$b"; fi
    mkdir -p "$carpeta" || fallar "no pude crear $carpeta"
    # sync solo agrega y actualiza: nunca borra del NAS un archivo que ya se bajó, aunque desaparezca de Supabase.
    "$DOCKER" run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION -v "$carpeta:/dest" "$IMAGEN_AWSCLI" \
      --endpoint-url "$S3_ENDPOINT" s3 sync "s3://$b" /dest --only-show-errors >>"$LOG" 2>&1 || fallar "no se pudieron respaldar los archivos de $b (detalles en $LOG)"
    n=$(find "$carpeta" -type f | wc -l | tr -d ' ')
    if [ "$b" = "selfies" ]; then n_selfies=$n; log "OK selfies: $n archivos en el NAS"; else log "OK archivos de $b: $n en el NAS"; fi
    resumen_archivos="$resumen_archivos $b:$n"
  done
  resumen_archivos=${resumen_archivos# }
else
  n_selfies="omitidas"
  resumen_archivos="omitidos"
  log "AVISO: selfies omitidas por configuración (SALTAR_SELFIES=1)"
fi

# --- Limpieza: todos los de los últimos N días y el del día 1 de cada mes ------
find "$DESTINO/db" -type f \( -name '*.dump' -o -name '*.json' \) ! -name '*-01.*' -mtime +"$DIAS_DIARIOS" -exec rm -f {} \;
find "$DESTINO/db" -type f \( -name '*-01.dump' -o -name '*-01.json' \) -mtime +"$((MESES * 31))" -exec rm -f {} \;

# --- Señal de vida: cuándo fue el último respaldo bueno -------------------------
{
  echo "ultimo_respaldo_ok=$(date '+%Y-%m-%d %H:%M:%S')"
  echo "fecha=$FECHA"
  echo "selfies=$n_selfies"
  echo "archivos=$resumen_archivos"
  echo "usuarios_panel=$estado_auth"
  echo "libre_mb_al_empezar=$libre_mb"
  ls -l "$DESTINO/db" | grep -E "(base|auth)-$FECHA\.(dump|json)"
} > "$DESTINO/ESTADO.txt.tmp" && mv -f "$DESTINO/ESTADO.txt.tmp" "$DESTINO/ESTADO.txt"

log "Respaldo terminado"
exit 0
