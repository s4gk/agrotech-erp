#!/usr/bin/env bash
# Backup de Postgres (pg_dump) + carpeta uploads. Programar en cron, p.ej.:
#   0 3 * * *  /home/dev/agrotech/scripts/backup.sh >> /var/log/agrotech-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/home/dev/agrotech-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"

DBURL="$(grep -E '^DATABASE_URL=' .env | sed 's/^DATABASE_URL=//; s/^"//; s/"$//')"
if [ -z "$DBURL" ]; then echo "[backup] DATABASE_URL no encontrado en .env" >&2; exit 1; fi

echo "[backup] pg_dump -> agrotech_db_$STAMP.dump"
pg_dump "$DBURL" -Fc -f "$BACKUP_DIR/agrotech_db_$STAMP.dump"

UPLOADS_DIR="${UPLOADS_DIR:-$(pwd)/uploads}"
if [ -d "$UPLOADS_DIR" ]; then
  echo "[backup] uploads -> agrotech_uploads_$STAMP.tar.gz"
  tar czf "$BACKUP_DIR/agrotech_uploads_$STAMP.tar.gz" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"
fi

echo "[backup] retención: borrando backups > ${RETENTION_DAYS} días"
find "$BACKUP_DIR" -name 'agrotech_*' -mtime +"$RETENTION_DAYS" -delete

echo "[backup] OK -> $BACKUP_DIR"
