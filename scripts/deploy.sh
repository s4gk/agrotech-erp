#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Despliegue de AgriTech ERP. Un solo comando, y si algo sale mal se revierte.
#
# ── El orden importa y no es el obvio ────────────────────────────────────────
# La versión anterior migraba la base ANTES de compilar. Si el build fallaba, el
# esquema quedaba adelantado respecto al código en producción: la base con
# columnas que el código viejo no conoce. Aquí se compila TODO primero —si algo
# no compila, no se ha tocado nada— y solo entonces se migra y se recarga.
#
# ── Qué se puede revertir solo y qué no ──────────────────────────────────────
# El CÓDIGO sí: se guarda el commit anterior y se vuelve a él automáticamente.
# La BASE no, y no por pereza: las migraciones no son reversibles, y restaurar
# el respaldo borraría todo lo que se haya escrito entre la migración y el
# fallo. Si el despliegue falla DESPUÉS de migrar, el script revierte el código,
# deja la base como está y te dice exactamente qué mirar. Esa decisión es tuya.
#
#   ./scripts/deploy.sh              # completo, con verificación
#   ./scripts/deploy.sh --rapido     # sin la batería de verificación posterior
#   ./scripts/deploy.sh --sin-tests  # solo para una urgencia; queda avisado
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."
RAIZ="$(pwd)"

RAPIDO=0; SIN_TESTS=0
for arg in "$@"; do
  case "$arg" in
    --rapido) RAPIDO=1 ;;
    --sin-tests) SIN_TESTS=1 ;;
    *) echo "Opción desconocida: $arg" >&2; exit 2 ;;
  esac
done

paso()  { printf '\n\033[1m▶ %s\033[0m\n' "$1"; }
ok()    { printf '  \033[0;32m✓\033[0m %s\n' "$1"; }
mal()   { printf '  \033[0;31m✗\033[0m %s\n' "$1"; }
aviso() { printf '  \033[0;33m!\033[0m %s\n' "$1"; }

COMMIT_PREVIO="$(git rev-parse HEAD)"
MIGRO=0
INICIO=$(date +%s)
BITACORA="/tmp/agrotech-deploy-$(date +%Y%m%d_%H%M%S).log"

# ── Reversión ────────────────────────────────────────────────────────────────
revertir() {
  local motivo="$1"
  printf '\n\033[0;31m════ FALLÓ: %s ════\033[0m\n' "$motivo"
  printf '\033[1mRevirtiendo el código a %s…\033[0m\n' "${COMMIT_PREVIO:0:8}"

  git checkout -q "$COMMIT_PREVIO" -- . 2>/dev/null || true
  if corepack pnpm -C packages/shared build >>"$BITACORA" 2>&1 \
     && corepack pnpm -C apps/api build >>"$BITACORA" 2>&1 \
     && corepack pnpm -C apps/web build >>"$BITACORA" 2>&1; then
    pm2 reload ecosystem.config.cjs --update-env >>"$BITACORA" 2>&1
    sleep 6
    if curl -fsS http://localhost:3000/healthz >/dev/null 2>&1; then
      ok "revertido: la versión anterior está en pie"
    else
      mal "REVERTIDO PERO /healthz NO RESPONDE — hay que mirarlo a mano YA"
      echo "     pm2 logs agrotech-api --lines 50"
    fi
  else
    mal "no se pudo recompilar la versión anterior — intervención manual"
    echo "     bitácora: $BITACORA"
  fi

  if [ "$MIGRO" -eq 1 ]; then
    printf '\n\033[0;33m  ATENCIÓN: la base YA se había migrado cuando falló.\033[0m\n'
    echo   "  El código volvió atrás; el esquema NO. Suele ser inofensivo (las"
    echo   "  migraciones aquí son aditivas), pero hay que confirmarlo:"
    echo   "     cd apps/api && pnpm exec prisma migrate status"
    echo   "  Restaurar el respaldo BORRARÍA lo escrito desde la migración."
    echo   "  Último respaldo: $(ls -t "${BACKUP_DIR:-/home/dev/agrotech-backups}"/agrotech_db_*.dump 2>/dev/null | head -1)"
  fi

  printf '\n  Bitácora completa: %s\n\n' "$BITACORA"
  exit 1
}

printf '\033[1m═══ Despliegue AgriTech ═══\033[0m\n'
printf '  desde %s · bitácora %s\n' "${COMMIT_PREVIO:0:8}" "$BITACORA"

# ── 1. Chequeo previo ────────────────────────────────────────────────────────
paso "1/8 · Chequeo previo"
if ./scripts/preflight.sh >>"$BITACORA" 2>&1; then
  ok "el entorno está en condiciones"
else
  mal "el chequeo previo encontró bloqueos"
  ./scripts/preflight.sh 2>&1 | grep -E "✗" || true
  echo; echo "  Se aborta ANTES de tocar nada. Corrige y reintenta."
  exit 1
fi

# ── 2. Respaldo ──────────────────────────────────────────────────────────────
paso "2/8 · Respaldo de la base"
if ./scripts/backup.sh >>"$BITACORA" 2>&1; then
  ok "respaldo tomado antes de migrar"
else
  mal "no se pudo respaldar; no se sigue sin red de seguridad"
  exit 1
fi

# ── 3. Dependencias ──────────────────────────────────────────────────────────
paso "3/8 · Dependencias"
corepack pnpm install --frozen-lockfile >>"$BITACORA" 2>&1 || revertir "pnpm install"
ok "instaladas (lockfile congelado)"

# ── 4. Compilación — TODO antes de tocar la base ─────────────────────────────
paso "4/8 · Compilación"
# `shared` PRIMERO y siempre: la API importa sus tipos, y si no se recompila,
# tsc puede salir con 0 sin emitir y dejar un dist viejo. Es la trampa que ya
# rompió el CI una vez.
corepack pnpm -C packages/shared build >>"$BITACORA" 2>&1 || revertir "build de packages/shared"
ok "shared"
corepack pnpm -C apps/api exec prisma generate >>"$BITACORA" 2>&1 || revertir "prisma generate"
ok "cliente de Prisma"
corepack pnpm -C apps/api build >>"$BITACORA" 2>&1 || revertir "build del API"
ok "API"
corepack pnpm -C apps/web build >>"$BITACORA" 2>&1 || revertir "build del web"
ok "web"

# ── 5. Tests ─────────────────────────────────────────────────────────────────
paso "5/8 · Tests"
if [ "$SIN_TESTS" -eq 1 ]; then
  aviso "OMITIDOS por --sin-tests (se está desplegando código sin probar)"
else
  corepack pnpm -C apps/api test >>"$BITACORA" 2>&1 || revertir "los tests no pasan"
  ok "$(grep -oE 'Tests: +[0-9]+ passed' "$BITACORA" | tail -1 | grep -oE '[0-9]+') tests verdes"
fi

# ── 6. Migraciones ───────────────────────────────────────────────────────────
# A partir de aquí el fallo ya no es limpio: la base cambió.
paso "6/8 · Migraciones"
MIGRO=1
corepack pnpm -C apps/api exec prisma migrate deploy >>"$BITACORA" 2>&1 || revertir "migrate deploy"
ok "esquema al día"

# ── 7. Recarga ───────────────────────────────────────────────────────────────
paso "7/8 · Recarga de procesos"
pm2 reload ecosystem.config.cjs --update-env >>"$BITACORA" 2>&1 || revertir "pm2 reload"

# El API tarda en levantar; se espera a que responda en vez de dormir a ciegas.
LISTO=0
for i in $(seq 1 20); do
  if curl -fsS http://localhost:3000/healthz >/dev/null 2>&1; then LISTO=1; break; fi
  sleep 1
done
[ "$LISTO" -eq 1 ] || revertir "el API no respondió a /healthz en 20 s"

SALUD=$(curl -fsS http://localhost:3000/healthz)
echo "$SALUD" | grep -q '"db":"ok"'    || revertir "la base no responde tras recargar"
echo "$SALUD" | grep -q '"redis":"ok"' || aviso "Redis no responde (degradado, no fatal)"
ok "API en pie · $SALUD"

curl -fsS -o /dev/null http://localhost:4173/ || revertir "el web no responde"
ok "web en pie"

# ── 8. Verificación funcional ────────────────────────────────────────────────
paso "8/8 · Verificación funcional"
if [ "$RAPIDO" -eq 1 ]; then
  aviso "OMITIDA por --rapido"
else
  if ./scripts/verify-all.sh >>"$BITACORA" 2>&1; then
    ok "la batería de verificación pasó"
  else
    # Ojo: aquí NO se revierte automáticamente. El sistema está EN PIE y
    # respondiendo; revertir por un fallo funcional podría ser peor que el
    # fallo. Se avisa fuerte y decide una persona.
    mal "la verificación funcional FALLÓ (el sistema sigue en pie)"
    ./scripts/verify-all.sh 2>&1 | grep -E "✗|FALL" | head -12
    echo
    echo "  El despliegue quedó aplicado. Para volver atrás:"
    echo "     git checkout ${COMMIT_PREVIO:0:8} -- . && ./scripts/deploy.sh --rapido"
    echo "  Bitácora: $BITACORA"
    exit 1
  fi
fi

DURACION=$(( $(date +%s) - INICIO ))
printf '\n\033[0;32m═══ Desplegado en %d s ═══\033[0m\n' "$DURACION"
printf '  %s → %s\n' "${COMMIT_PREVIO:0:8}" "$(git rev-parse --short HEAD)"
printf '  Bitácora: %s\n\n' "$BITACORA"
