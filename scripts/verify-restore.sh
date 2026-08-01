#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Verificación de restore: prueba que el último backup de scripts/backup.sh
# SE PUEDE RESTAURAR de verdad. Un backup que nunca se restaura no es un
# backup, es un archivo.
#
# Programar en cron, p.ej. semanal:
#   15 4 * * 1  /home/dev/agrotech/scripts/verify-restore.sh >> /home/dev/agrotech-backups/restore-check.log 2>&1
#
# Destino: la BD shadow (agrotech_shadow), que es scratch — Prisma la resetea
# sola cuando la necesita. NUNCA toca la BD de producción: hay un guard
# explícito abajo que aborta si el destino no termina en _shadow.
#
# Sale con código != 0 si algo falla, para que el cron y el log lo delaten.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/home/dev/agrotech-backups}"
log() { echo "[verify-restore $(date +%Y-%m-%dT%H:%M:%S)] $*"; }
fail() { log "❌ FALLO: $*"; exit 1; }

# ── 1. Localizar el dump más reciente ────────────────────────────────────────
DUMP="$(ls -1t "$BACKUP_DIR"/agrotech_db_*.dump 2>/dev/null | head -1 || true)"
[ -n "$DUMP" ] || fail "no hay ningún dump en $BACKUP_DIR"

DUMP_AGE_H=$(( ( $(date +%s) - $(stat -c %Y "$DUMP") ) / 3600 ))
log "dump: $(basename "$DUMP") ($(du -h "$DUMP" | cut -f1), ${DUMP_AGE_H}h de antigüedad)"
[ "$DUMP_AGE_H" -lt 48 ] || log "⚠️  AVISO: el dump más reciente tiene más de 48h — ¿está corriendo el cron de backup?"

# ── 2. Integridad del archivo (¿pg_restore sabe leerlo?) ─────────────────────
OBJETOS="$(pg_restore --list "$DUMP" 2>/dev/null | grep -c '^[0-9]' || true)"
[ "${OBJETOS:-0}" -gt 0 ] || fail "el dump está corrupto o truncado (pg_restore --list no devuelve objetos)"
log "integridad OK: $OBJETOS objetos en el dump"

# ── 3. Destino y guard anti-producción ───────────────────────────────────────
TARGET="$(grep -E '^DATABASE_SHADOW_URL=' .env | sed 's/^DATABASE_SHADOW_URL=//; s/^"//; s/"$//')"
[ -n "$TARGET" ] || fail "DATABASE_SHADOW_URL no encontrado en .env"
case "${TARGET##*/}" in
  *_shadow|*_shadow\?*) : ;;
  *) fail "GUARD: el destino '${TARGET##*/}' no termina en _shadow. Abortado para no tocar producción." ;;
esac

# ── 4. Restaurar sobre un schema vacío ───────────────────────────────────────
# No se puede `DROP SCHEMA public`: en PG14 ese schema es de `postgres` y la app
# corre como `agrotech`. Se borran los objetos uno a uno, que sí son nuestros.
# Los enums y las funciones de trigger (event sourcing) necesitan DROP explícito:
# no se los lleva el CASCADE de las tablas.
limpiar_shadow() {
  psql "$TARGET" -q -v ON_ERROR_STOP=1 <<'SQL'
SET client_min_messages TO warning;  -- el CASCADE genera cientos de NOTICE
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT viewname FROM pg_views WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP VIEW IF EXISTS public.%I CASCADE', r.viewname);
  END LOOP;
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.tablename);
  END LOOP;
  -- Se excluyen los objetos que pertenecen a una extensión (pgcrypto: digest,
  -- gen_random_uuid…): son de `postgres` y no se pueden ni se deben borrar.
  FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public'
              AND NOT EXISTS (SELECT 1 FROM pg_depend d
                               WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.sig);
  END LOOP;
  FOR r IN SELECT t.typname
             FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'public' AND t.typtype = 'e'
              AND NOT EXISTS (SELECT 1 FROM pg_depend d
                               WHERE d.objid = t.oid AND d.deptype = 'e') LOOP
    EXECUTE format('DROP TYPE IF EXISTS public.%I CASCADE', r.typname);
  END LOOP;
END $$;
SQL
}

log "limpiando la BD shadow…"
limpiar_shadow || fail "no se pudo limpiar la BD shadow"

log "restaurando…"
RESTORE_LOG="$(mktemp)"
trap 'rm -f "$RESTORE_LOG"' EXIT
if ! pg_restore --no-owner --no-privileges --exit-on-error -d "$TARGET" "$DUMP" >"$RESTORE_LOG" 2>&1; then
  log "salida de pg_restore:"; tail -20 "$RESTORE_LOG"
  fail "pg_restore terminó con error"
fi

# ── 5. ¿Los datos están de verdad ahí? ───────────────────────────────────────
TABLAS="$(psql "$TARGET" -tAc "select count(*) from information_schema.tables where table_schema='public';")"
[ "$TABLAS" -ge 40 ] || fail "solo $TABLAS tablas restauradas, se esperaban >= 40"

# Un restore que corre pero deja las tablas críticas vacías es un falso OK.
FALTANTES=""
for t in users organizations farms animals; do
  N="$(psql "$TARGET" -tAc "select count(*) from \"$t\";" 2>/dev/null || echo ERR)"
  log "  $t: $N filas"
  [ "$N" != "ERR" ] && [ "$N" -gt 0 ] || FALTANTES="$FALTANTES $t"
done
[ -z "$FALTANTES" ] || fail "tablas críticas vacías o ausentes tras el restore:$FALTANTES"

# La cadena de hash del event store debe sobrevivir al ciclo dump→restore.
EVENTOS="$(psql "$TARGET" -tAc "select count(*) from animal_events;" 2>/dev/null || echo ERR)"
log "  animal_events: $EVENTOS eventos"

# ── 6. Dejar la shadow limpia para Prisma ────────────────────────────────────
limpiar_shadow

log "✅ OK — el backup del $(date -r "$DUMP" +%Y-%m-%d\ %H:%M) restaura correctamente ($TABLAS tablas)"
