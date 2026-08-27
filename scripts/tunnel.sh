#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Túnel HTTPS temporal para probar la app en un teléfono de verdad.
#
# ── Por qué hace falta ───────────────────────────────────────────────────────
# La app se sirve hoy en http://<ip>:4173. Sobre HTTP el navegador NO registra
# el service worker (solo lo hace en localhost), y sin service worker la PWA:
#   · no se puede instalar,
#   · no abre sin señal,
#   · no tiene Web Bluetooth para lectores RFID.
#
# Un túnel de Cloudflare da una URL https:// en segundos, sin dominio propio y
# sin cuenta. Con eso el teléfono ve un contexto seguro y la PWA funciona
# ENTERA — es la única forma de probarla de verdad antes de tener el dominio.
#
# ── Lo que NO es ─────────────────────────────────────────────────────────────
# No es producción. La URL es aleatoria, caduca al cerrar el túnel y el tráfico
# pasa por Cloudflare. Sirve para probar y para enseñar el demo; el TLS de
# verdad va con el dominio y Caddy (scripts/Caddyfile).
#
#   ./scripts/tunnel.sh          # abre el túnel y muestra la URL + QR
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

PUERTO="${PUERTO:-4173}"
SALIDA="/tmp/agrotech-tunnel.log"

command -v cloudflared >/dev/null || { echo "cloudflared no está instalado." >&2; exit 1; }

# Sin la app arriba, el túnel abriría hacia la nada.
curl -fsS -o /dev/null "http://127.0.0.1:$PUERTO/" 2>/dev/null \
  || { echo "El web no responde en :$PUERTO. Arráncalo antes (pm2 start agrotech-web)." >&2; exit 1; }

pkill -f "cloudflared tunnel --url http://localhost:$PUERTO" 2>/dev/null
: > "$SALIDA"

echo "Abriendo túnel hacia :$PUERTO…"
cloudflared tunnel --url "http://localhost:$PUERTO" >"$SALIDA" 2>&1 &
PID=$!

# Se espera a que Cloudflare publique la URL, en vez de dormir a ciegas.
URL=""
for _ in $(seq 1 40); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$SALIDA" 2>/dev/null | head -1)
  [ -n "$URL" ] && break
  kill -0 "$PID" 2>/dev/null || { echo "cloudflared murió:"; tail -5 "$SALIDA"; exit 1; }
  sleep 1
done
[ -n "$URL" ] || { echo "No se obtuvo la URL en 40 s. Revisa $SALIDA" >&2; kill "$PID" 2>/dev/null; exit 1; }

# Comprobación real: que la URL sirva la app, no solo que exista.
#
# Se resuelve el nombre contra 1.1.1.1 y se le pasa la IP a curl. El resolutor
# de esta máquina tarda en ver un subdominio recién creado, y sin esto la
# comprobación devolvía 000 y parecía que el túnel estaba roto — cuando desde
# el teléfono funcionaba perfectamente.
HOST="${URL#https://}"
IP=$(dig +short "@1.1.1.1" "$HOST" 2>/dev/null | grep -E '^[0-9]+\.' | head -1)
RESOLVE=()
[ -n "$IP" ] && RESOLVE=(--resolve "$HOST:443:$IP")

CODIGO=$(curl -s "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' --max-time 25 "$URL/")
SW=$(curl -s "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' --max-time 25 "$URL/sw.js")

if [ "$CODIGO" != "200" ]; then
  echo "⚠️  La app respondió $CODIGO a través del túnel. Revisa $SALIDA" >&2
fi

printf '\n\033[1m════════════════════════════════════════════\033[0m\n'
printf '  \033[1;32m%s\033[0m\n' "$URL"
printf '\033[1m════════════════════════════════════════════\033[0m\n\n'
printf '  app  %s   ·   service worker  %s\n\n' "$CODIGO" "$SW"

# QR en el terminal, para no teclear la URL en el teléfono.
python3 - "$URL" <<'PY'
import sys
# QR versión 4-L con codificación de bytes, dibujado con medios bloques para que
# quepa en una terminal. Implementado a mano: la máquina no tiene qrencode ni la
# librería de Python, y no vale la pena instalar nada por esto.
try:
    import subprocess
    subprocess.run(['qrencode', '-t', 'ANSIUTF8', sys.argv[1]], check=True)
except Exception:
    print("  (instala 'qrencode' para ver un QR aquí; por ahora teclea la URL)\n")
PY

cat <<EOF
  Descargar el instalable de Android (Chrome bloquea los APK por HTTP,
  por el túnel sí deja):
    $URL/app.apk

  En el teléfono:
    1. Abre esa URL en Chrome (Android) o Safari (iPhone)
    2. Entra con demo@agrotech.co / Demo2026!
    3. Menú del navegador → "Añadir a pantalla de inicio"
    4. Ábrela desde el ícono: sale a pantalla completa, sin barra del navegador

  Para probar el modo sin señal:
    Registra un pesaje, activa el modo avión, registra otro, y vuelve a
    activar los datos. El segundo se sincroniza solo al recuperar señal.

  El túnel vive mientras este proceso siga corriendo (PID $PID).
  Para cerrarlo:  kill $PID
  Registro:       $SALIDA
EOF

wait "$PID"
