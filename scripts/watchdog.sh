#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Vigilante del sistema. Corre por cron y AVISA cuando algo se rompe.
#
#   */5 * * * *  /home/dev/agrotech/scripts/watchdog.sh
#
# ── Por qué existe ───────────────────────────────────────────────────────────
# El respaldo llevaba 26 días fallando. El verificador de restauración lo
# DETECTÓ el 23 de agosto y escribió "❌ FALLO: el dump está corrupto" en
# /home/dev/agrotech-backups/restore-check.log.
#
# Nadie lo leyó.
#
# Una comprobación que solo escribe en un archivo no es una comprobación: es un
# archivo. Este script existe para que el fallo SALGA de la máquina y llegue a
# un teléfono.
#
# ── Cómo avisa ───────────────────────────────────────────────────────────────
# Por WhatsApp si Twilio está configurado, por correo si hay SMTP, y siempre al
# log. Si no hay ningún canal, lo dice en voz alta al ejecutarse a mano, para
# que no se repita la historia de creer que alguien vigila.
#
# No repite el mismo aviso más de una vez por hora: un vigilante que manda
# cincuenta mensajes por el mismo problema se silencia, y entonces deja de
# vigilar.
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

ESTADO_DIR="${ESTADO_DIR:-/tmp/agrotech-watchdog}"
SILENCIO_MIN="${SILENCIO_MIN:-60}"
BACKUP_DIR="${BACKUP_DIR:-/home/dev/agrotech-backups}"
mkdir -p "$ESTADO_DIR"

[ -f .env ] && { set -a; . ./.env; set +a; }

PROBLEMAS=()

# ── Envío del aviso ──────────────────────────────────────────────────────────
avisar() {
  local clave="$1" texto="$2"
  local marca="$ESTADO_DIR/$clave"

  # Anti-repetición: si ya se avisó de esto hace poco, se calla.
  if [ -f "$marca" ]; then
    local edad_min=$(( ($(date +%s) - $(stat -c %Y "$marca")) / 60 ))
    [ "$edad_min" -lt "$SILENCIO_MIN" ] && return 0
  fi
  touch "$marca"

  echo "[watchdog $(date '+%F %T')] 🔴 $texto"
  local enviado=0

  if [ -n "${TWILIO_ACCOUNT_SID:-}" ] && [ -n "${TWILIO_AUTH_TOKEN:-}" ] && [ -n "${ALERTA_WHATSAPP:-}" ]; then
    curl -s -X POST "https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID/Messages.json" \
      -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN" \
      --data-urlencode "From=${TWILIO_WHATSAPP_FROM}" \
      --data-urlencode "To=whatsapp:${ALERTA_WHATSAPP}" \
      --data-urlencode "Body=🔴 AgriTech: $texto" >/dev/null 2>&1 && enviado=1
  fi

  if [ "$enviado" -eq 0 ] && [ -n "${ALERTA_EMAIL:-}" ] && command -v mail >/dev/null 2>&1; then
    echo "$texto" | mail -s "🔴 AgriTech: $clave" "$ALERTA_EMAIL" && enviado=1
  fi

  [ "$enviado" -eq 0 ] && echo "   (sin canal de aviso configurado: define ALERTA_WHATSAPP o ALERTA_EMAIL en .env)"
  PROBLEMAS+=("$texto")
}

resuelto() { rm -f "$ESTADO_DIR/$1"; }

# ── 1. El API responde ───────────────────────────────────────────────────────
SALUD=$(curl -fsS --max-time 10 http://127.0.0.1:3000/healthz 2>/dev/null)
if [ -z "$SALUD" ]; then
  avisar "api-caida" "el API no responde a /healthz"
else
  resuelto "api-caida"
  echo "$SALUD" | grep -q '"db":"ok"' || avisar "db-caida" "el API responde pero la base NO"
  echo "$SALUD" | grep -q '"db":"ok"' && resuelto "db-caida"
fi

# ── 2. El web responde ───────────────────────────────────────────────────────
if curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:4173/ 2>/dev/null; then
  resuelto "web-caido"
else
  avisar "web-caido" "el sitio web no responde"
fi

# ── 3. Reinicios en bucle ────────────────────────────────────────────────────
# Un proceso que reinicia solo se ve "online" en pm2 list: hay que mirar el
# contador de reinicios y el tiempo en pie, no el estado.
for app in agrotech-api agrotech-web; do
  INFO=$(pm2 jlist 2>/dev/null | python3 -c "
import sys, json
try:
    for p in json.load(sys.stdin):
        if p['name'] == '$app':
            print(p['pm2_env'].get('restart_time', 0), int(p['pm2_env'].get('pm_uptime', 0)))
            break
except Exception:
    pass
" 2>/dev/null)
  if [ -n "$INFO" ]; then
    REINICIOS=$(echo "$INFO" | awk '{print $1}')
    UPTIME_MS=$(echo "$INFO" | awk '{print $2}')
    UPTIME_MIN=$(( ($(date +%s%3N) - UPTIME_MS) / 60000 ))
    CONTADOR="$ESTADO_DIR/reinicios-$app"
    PREVIO=$(cat "$CONTADOR" 2>/dev/null || echo "$REINICIOS")
    echo "$REINICIOS" > "$CONTADOR"

    NUEVOS=$(( REINICIOS - PREVIO ))
    if [ "$NUEVOS" -ge 2 ] && [ "$UPTIME_MIN" -lt 5 ]; then
      # Dos o más reinicios entre corridas Y sigue recién levantado: eso sí es
      # un bucle, no un despliegue.
      avisar "reinicio-$app" "$app reinició ${NUEVOS} veces en los últimos minutos: está en bucle"
    else
      resuelto "reinicio-$app"
    fi
  fi
done

# ── 4. Respaldo utilizable ───────────────────────────────────────────────────
# Se cuentan los que TIENEN CONTENIDO. Este es el chequeo que faltaba.
ULTIMO=$(find "$BACKUP_DIR" -name 'agrotech_db_*.dump' -size +50k -printf '%T@ %p\n' 2>/dev/null \
         | sort -rn | head -1 | cut -d' ' -f2-)
if [ -z "$ULTIMO" ]; then
  avisar "sin-respaldo" "NO hay ningún respaldo utilizable: el cron de backup está fallando"
else
  EDAD_H=$(( ($(date +%s) - $(stat -c %Y "$ULTIMO")) / 3600 ))
  if [ "$EDAD_H" -gt 30 ]; then
    avisar "respaldo-viejo" "el respaldo utilizable más reciente tiene ${EDAD_H} h: el cron está fallando"
  else
    resuelto "sin-respaldo"; resuelto "respaldo-viejo"
  fi
fi

# ── 5. Disco ─────────────────────────────────────────────────────────────────
LIBRE_MB=$(df -Pm . | awk 'NR==2{print $4}')
if [ "$LIBRE_MB" -lt 1024 ]; then
  avisar "disco-lleno" "quedan ${LIBRE_MB} MB de disco: los respaldos y los builds van a fallar"
else
  resuelto "disco-lleno"
fi

# ── 6. Errores recientes ─────────────────────────────────────────────────────
ERRORES=$(pm2 logs agrotech-api --lines 200 --nostream 2>/dev/null \
          | grep -c "ERROR \[HttpException\].*-> 5[0-9][0-9]" || true)
if [ "${ERRORES:-0}" -gt 20 ]; then
  avisar "muchos-500" "hay ${ERRORES} respuestas 5xx en los últimos registros"
else
  resuelto "muchos-500"
fi

# ── Resultado ────────────────────────────────────────────────────────────────
if [ ${#PROBLEMAS[@]} -eq 0 ]; then
  echo "[watchdog $(date '+%F %T')] ✅ todo en orden"
  exit 0
fi
exit 1
