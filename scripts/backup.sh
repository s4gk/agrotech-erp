#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Respaldo de Postgres + uploads.
#
#   0 3 * * * /home/dev/agrotech/scripts/backup.sh >> /home/dev/agrotech-backups/backup.log 2>&1
#
# ── Por qué este script verifica lo que acaba de escribir ────────────────────
# La versión anterior pasaba DATABASE_URL tal cual a pg_dump. La URL lleva
# `?connection_limit=...` (parámetro de Prisma, no de libpq) y pg_dump lo
# rechaza. El script creaba el archivo, pg_dump fallaba, y quedaba un .dump de
# CERO BYTES con cara de respaldo. Corrió así 26 días: 17 respaldos vacíos
# seguidos, y ninguno sirve para restaurar nada.
#
# Por eso ahora: se limpia la URL, y sobre todo se COMPRUEBA el resultado. Un
# respaldo que no se verifica no es un respaldo, es un archivo.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/home/dev/agrotech-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
# Un dump de esta base sano pesa megas. Por debajo de esto algo salió mal aunque
# pg_dump haya devuelto 0.
MIN_BYTES="${MIN_BYTES:-51200}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
DESTINO="$BACKUP_DIR/agrotech_db_$STAMP.dump"

fallar() {
  echo "[backup] ❌ $1" >&2
  # El archivo a medias se borra: dejarlo ahí es lo que hizo creer durante 26
  # días que había respaldos.
  rm -f "$DESTINO"
  exit 1
}

DBURL="$(grep -E '^DATABASE_URL=' .env | sed 's/^DATABASE_URL=//; s/^"//; s/"$//')"
[ -n "$DBURL" ] || fallar "DATABASE_URL no encontrado en .env"

# libpq no entiende los parámetros que Prisma añade a la URL (connection_limit,
# pool_timeout, schema…). Se recortan.
PGURL="${DBURL%%\?*}"

echo "[backup] pg_dump -> $(basename "$DESTINO")"
pg_dump "$PGURL" -Fc -f "$DESTINO" || fallar "pg_dump falló"

# ── Verificación del respaldo recién hecho ───────────────────────────────────
[ -f "$DESTINO" ] || fallar "el archivo no existe tras pg_dump"

TAM=$(stat -c%s "$DESTINO")
[ "$TAM" -ge "$MIN_BYTES" ] || fallar "el dump pesa $TAM bytes (mínimo $MIN_BYTES): está vacío o truncado"

# El índice del archivo se lee UNA vez y se guarda. Aparte de ser más rápido que
# invocar pg_restore por cada tabla, evita una trampa fea: con `pipefail`, un
# `pg_restore --list | grep -q` devuelve error CUANDO ENCUENTRA la coincidencia,
# porque grep cierra la tubería, pg_restore recibe SIGPIPE y su código de salida
# contamina el pipeline. La comprobación fallaba justo al acertar.
INDICE=$(pg_restore --list "$DESTINO" 2>/dev/null) || fallar "el dump no se puede leer (corrupto)"

OBJETOS=$(printf '%s\n' "$INDICE" | grep -cE '^[0-9]+;' || true)
[ "${OBJETOS:-0}" -gt 20 ] || fallar "el dump solo declara ${OBJETOS:-0} objetos: corrupto"

# Que las tablas que importan estén DENTRO del dump, no solo que el archivo abra.
for tabla in animals sales purchases payments audit_logs; do
  case "$INDICE" in
    *" $tabla "*) ;;
    *) fallar "la tabla '$tabla' no está en el respaldo" ;;
  esac
done

echo "[backup] ✅ verificado: $((TAM / 1024)) KB, $OBJETOS objetos"

# ── Uploads ──────────────────────────────────────────────────────────────────
UPLOADS_DIR="${UPLOADS_DIR:-$(pwd)/uploads}"
if [ -d "$UPLOADS_DIR" ]; then
  TAR="$BACKUP_DIR/agrotech_uploads_$STAMP.tar.gz"
  tar czf "$TAR" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"
  tar tzf "$TAR" >/dev/null 2>&1 || fallar "el tar de uploads no se puede leer"
  echo "[backup] ✅ uploads: $(($(stat -c%s "$TAR") / 1024)) KB"
fi

# ── Retención ────────────────────────────────────────────────────────────────
# Se borran los viejos SOLO después de haber verificado el nuevo: si el de hoy
# hubiera fallado, ya se salió del script y los anteriores siguen ahí.
echo "[backup] retención: borrando respaldos de más de ${RETENTION_DAYS} días"
find "$BACKUP_DIR" -name 'agrotech_*' -mtime +"$RETENTION_DAYS" -delete

# Los vacíos que dejó la versión anterior no cuentan como respaldos.
VACIOS=$(find "$BACKUP_DIR" -name '*.dump' -size -1k | wc -l)
if [ "$VACIOS" -gt 0 ]; then
  echo "[backup] ⚠️  hay $VACIOS dump(s) vacíos de corridas anteriores; se borran"
  find "$BACKUP_DIR" -name '*.dump' -size -1k -delete
fi

SANOS=$(find "$BACKUP_DIR" -name '*.dump' -size +50k | wc -l)
echo "[backup] OK — $SANOS respaldo(s) utilizable(s) en $BACKUP_DIR"
