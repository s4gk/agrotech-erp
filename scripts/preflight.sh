#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Chequeo previo al despliegue. NO toca nada: solo mira y decide si vale la pena
# intentarlo.
#
# Existe porque casi todos los despliegues que fallan, fallan por algo que se
# podía saber antes de empezar: no queda disco, la base no responde, hay
# cambios sin commitear que se van a perder, falta una variable. Descubrirlo a
# mitad del despliegue es lo que deja el sistema a medias.
#
#   ./scripts/preflight.sh          # informa y devuelve 0 o 1
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

FALLOS=0
AVISOS=0
ok()    { printf '  \033[0;32m✓\033[0m %s\n' "$1"; }
mal()   { printf '  \033[0;31m✗\033[0m %s\n' "$1"; FALLOS=$((FALLOS+1)); }
aviso() { printf '  \033[0;33m!\033[0m %s\n' "$1"; AVISOS=$((AVISOS+1)); }
titulo(){ printf '\n\033[1m%s\033[0m\n' "$1"; }

[ -f .env ] || { echo "No hay .env; no se puede seguir." >&2; exit 1; }
set -a; . ./.env; set +a
PGURL="${DATABASE_URL%%\?*}"

titulo "Entorno"
# No se duplica aquí la lista de variables requeridas: se ejecuta LA MISMA
# validación que corre el API al arrancar. Mantener dos listas garantiza que un
# día divergan y el preflight dé verde sobre un arranque que va a fallar.
# Se usa el JS ya compilado: cargar el .ts desde aquí exigiría ts-node y un
# transpilado que puede fallar por razones ajenas a las variables.
VALIDACION=$(node -e "
  const { validateEnv } = require('./apps/api/dist/config/env.validation.js');
  try { validateEnv(process.env); console.log('OK'); }
  catch (e) { console.log(e.message.replace(/\n/g, ' | ')); }
" 2>/dev/null)
if [ "$VALIDACION" = "OK" ]; then
  ok "variables requeridas (misma validación que usa el API al arrancar)"
elif [ -z "$VALIDACION" ]; then
  # Si no se pudo ejecutar la validación real, se cae a una comprobación mínima
  # en vez de dar por bueno lo que no se pudo verificar.
  aviso "no se pudo ejecutar la validación del API; se comprueba lo mínimo"
  for v in DATABASE_URL JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
    [ -n "${!v:-}" ] && ok "$v definida" || mal "$v vacía o ausente"
  done
else
  mal "la validación de entorno del API falla:"
  printf '      %s\n' "$VALIDACION"
fi
# Estas no impiden desplegar, pero apagan funciones enteras y conviene saberlo.
[ -n "${OPENAI_API_KEY:-}" ] && ok "OPENAI_API_KEY definida" \
  || aviso "OPENAI_API_KEY vacía: el agente de WhatsApp quedará apagado"
[ "${COOKIE_SECURE:-}" = "true" ] && ok "COOKIE_SECURE=true" \
  || aviso "COOKIE_SECURE!=true: las cookies viajan sin flag Secure (falta TLS)"

titulo "Recursos de la máquina"
LIBRE_MB=$(df -Pm . | awk 'NR==2{print $4}')
if [ "$LIBRE_MB" -gt 2048 ]; then ok "disco libre: ${LIBRE_MB} MB"
elif [ "$LIBRE_MB" -gt 512 ]; then aviso "disco libre bajo: ${LIBRE_MB} MB"
else mal "disco libre insuficiente: ${LIBRE_MB} MB (el build necesita ~1 GB)"; fi

MEM_MB=$(free -m | awk '/^Mem:/{print $7}')
[ "$MEM_MB" -gt 400 ] && ok "memoria disponible: ${MEM_MB} MB" \
  || aviso "memoria disponible baja: ${MEM_MB} MB (el build de Vite puede morir)"

titulo "Servicios"
if pg_isready -d "$PGURL" >/dev/null 2>&1; then ok "Postgres responde"
else mal "Postgres NO responde"; fi

if redis-cli ${REDIS_URL:+-u "$REDIS_URL"} ping >/dev/null 2>&1; then ok "Redis responde"
else aviso "Redis no responde (sesiones del bot y caché RFID quedarán degradadas)"; fi

titulo "Estado del repositorio"
if [ -z "$(git status --porcelain)" ]; then
  ok "árbol limpio"
else
  # No es fatal: se despliega lo que hay en disco. Pero un rollback vuelve al
  # último commit, así que lo no commiteado se perdería sin avisar.
  aviso "hay cambios sin commitear ($(git status --porcelain | wc -l) archivos)"
  aviso "  un rollback volvería al último commit y esos cambios se perderían"
fi
ok "commit actual: $(git rev-parse --short HEAD) — $(git log -1 --format=%s | cut -c1-54)"

titulo "Migraciones"
PEND=$(cd apps/api && npx --no-install prisma migrate status 2>/dev/null | grep -c "not yet been applied" || true)
if [ "${PEND:-0}" -gt 0 ]; then
  aviso "hay migraciones pendientes: se aplicarán en este despliegue"
else
  ok "sin migraciones pendientes"
fi

titulo "Respaldos"
BACKUP_DIR="${BACKUP_DIR:-/home/dev/agrotech-backups}"
# Solo se cuentan los respaldos con CONTENIDO. Mirar únicamente la fecha fue lo
# que dejó pasar 26 días de dumps de 0 bytes: el cron creaba el archivo puntual
# cada noche y el chequeo lo daba por bueno.
ULTIMO=$(find "$BACKUP_DIR" -name 'agrotech_db_*.dump' -size +50k -printf '%T@ %p\n' 2>/dev/null \
         | sort -rn | head -1 | cut -d' ' -f2-)
VACIOS=$(find "$BACKUP_DIR" -name 'agrotech_db_*.dump' -size -1k 2>/dev/null | wc -l)

if [ -n "$ULTIMO" ]; then
  EDAD_H=$(( ($(date +%s) - $(stat -c %Y "$ULTIMO")) / 3600 ))
  TAM_KB=$(( $(stat -c%s "$ULTIMO") / 1024 ))
  if [ "$EDAD_H" -lt 26 ]; then ok "último respaldo utilizable: hace ${EDAD_H} h (${TAM_KB} KB)"
  else mal "el respaldo utilizable más reciente tiene ${EDAD_H} h — el cron está fallando"; fi
else
  mal "NO hay ningún respaldo utilizable en $BACKUP_DIR (solo archivos vacíos)"
fi
[ "$VACIOS" -eq 0 ] || aviso "hay $VACIOS dump(s) de 0 bytes: señal de que el cron falla"

printf '\n\033[1m─────────────────────────────────────────\033[0m\n'
if [ $FALLOS -eq 0 ] && [ $AVISOS -eq 0 ]; then
  printf '  \033[0;32mTodo en orden. Se puede desplegar.\033[0m\n'
elif [ $FALLOS -eq 0 ]; then
  printf '  \033[0;33m%d aviso(s), ningún bloqueo. Se puede desplegar.\033[0m\n' "$AVISOS"
else
  printf '  \033[0;31m%d bloqueo(s) y %d aviso(s). NO desplegar.\033[0m\n' "$FALLOS" "$AVISOS"
fi
printf '\033[1m─────────────────────────────────────────\033[0m\n\n'

exit $(( FALLOS > 0 ? 1 : 0 ))
