#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Recarga en vivo de la app en un iPhone, desde la Mac, sin publicar nada.
#
# ── Qué hace ─────────────────────────────────────────────────────────────────
# 1. Arranca (o reutiliza) el Vite de desarrollo de apps/web en este servidor.
# 2. Abre un túnel https de Cloudflare hacia él (iOS exige https: con http el
#    WebView no carga nada y no hay service worker).
# 3. Imprime los comandos EXACTOS para la Mac: con CAP_SERVER_URL apuntando al
#    túnel, `npx cap run ios` instala la app en el iPhone y esta carga la web
#    del Vite en vez del build empaquetado. Guardas un archivo aquí → el
#    iPhone se actualiza solo.
#
# ── Por qué así ──────────────────────────────────────────────────────────────
# Compilar el build web, copiarlo a Xcode y reinstalar por cada cambio son
# minutos por iteración. Con el túnel son segundos, y lo que se prueba es el
# WebView REAL de iOS (WKWebView), que no se comporta igual que Safari ni que
# Chrome: zonas seguras, teclado, cámara para el QR, IndexedDB.
#
# El API que se usa es el que tenga detrás el proxy de Vite (/api → :3000). En
# este servidor eso es PRODUCCIÓN: entra solo con la cuenta demo.
#
# ── Lo que NO es ─────────────────────────────────────────────────────────────
# No sirve para TestFlight ni la App Store: la app quedaría atada a un túnel
# que muere al cerrar esta terminal. Para eso, ver docs/APP_MOVIL.md.
#
#   ./scripts/ios-dev.sh              # Vite en :5191 + túnel
#   PUERTO=5195 ./scripts/ios-dev.sh  # otro puerto
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

PUERTO="${PUERTO:-5191}"
SALIDA="/tmp/agrotech-ios-dev-tunnel.log"
VITE_LOG="/tmp/agrotech-ios-dev-vite.log"

CF="${CLOUDFLARED:-cloudflared}"   # ruta al binario si no está en el PATH
command -v "$CF" >/dev/null || { echo "cloudflared no está instalado (o pasa CLOUDFLARED=/ruta/al/binario)." >&2; exit 1; }

# ── 1. Vite de desarrollo ────────────────────────────────────────────────────
# El túnel entra con Host *.trycloudflare.com; Vite (≥5.4.12) rechaza hosts
# que no conoce, de ahí VITE_ALLOWED_HOSTS. Y el websocket de recarga tiene
# que ir al 443 del túnel, no al puerto local (VITE_HMR_CLIENT_PORT). Las dos
# las lee vite.config.ts.
VITE_PID=""
if curl -fsS -o /dev/null "http://127.0.0.1:$PUERTO/" 2>/dev/null; then
  echo "Vite ya responde en :$PUERTO (se reutiliza; si no lo arrancó este script, la recarga"
  echo "en vivo puede no llegar al iPhone: ciérralo y vuelve a correr esto)."
else
  echo "Arrancando Vite en :$PUERTO…"
  # setsid: Vite queda en su propio grupo de procesos y al salir se cierra
  # entero (pnpm → node); matando solo a pnpm, el Vite quedaba huérfano.
  VITE_ALLOWED_HOSTS=".trycloudflare.com" VITE_HMR_CLIENT_PORT=443 \
    setsid pnpm --filter web dev --port "$PUERTO" --strictPort --host 127.0.0.1 >"$VITE_LOG" 2>&1 &
  VITE_PID=$!
  for _ in $(seq 1 40); do
    curl -fsS -o /dev/null "http://127.0.0.1:$PUERTO/" 2>/dev/null && break
    kill -0 "$VITE_PID" 2>/dev/null || { echo "Vite murió:"; tail -15 "$VITE_LOG"; exit 1; }
    sleep 1
  done
fi

# ── 2. Túnel ─────────────────────────────────────────────────────────────────
pkill -f "[t]unnel --no-autoupdate --protocol http2 --url http://127.0.0.1:$PUERTO" 2>/dev/null
: > "$SALIDA"
echo "Abriendo túnel hacia :$PUERTO…"
# 127.0.0.1 y no localhost: Vite escucha solo en IPv4 y "localhost" puede
# resolver a ::1, con lo que el túnel abría hacia un puerto cerrado.
# http2 y no QUIC: en este servidor QUIC (UDP) se corta a los pocos segundos.
"$CF" tunnel --no-autoupdate --protocol http2 --url "http://127.0.0.1:$PUERTO" >"$SALIDA" 2>&1 &
PID=$!

limpiar() {
  kill "$PID" 2>/dev/null
  [ -n "$VITE_PID" ] && kill -- "-$VITE_PID" 2>/dev/null
}
trap limpiar EXIT INT TERM

URL=""
for _ in $(seq 1 40); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$SALIDA" 2>/dev/null | head -1)
  [ -n "$URL" ] && break
  kill -0 "$PID" 2>/dev/null || { echo "cloudflared murió:"; tail -5 "$SALIDA"; exit 1; }
  sleep 1
done
[ -n "$URL" ] || { echo "No se obtuvo la URL en 40 s. Revisa $SALIDA" >&2; exit 1; }

# Comprobación real a través del túnel. Se resuelve contra 1.1.1.1 (el
# resolutor local tarda en ver el subdominio nuevo; ver scripts/tunnel.sh) y se
# reintenta: Cloudflare publica la URL unos segundos antes de que enrute.
HOST="${URL#https://}"
RESOLVE=()
CODIGO=000
for _ in $(seq 1 20); do
  IP=$(dig +short "@1.1.1.1" "$HOST" 2>/dev/null | grep -E '^[0-9]+\.' | head -1)
  RESOLVE=()
  [ -n "$IP" ] && RESOLVE=(--resolve "$HOST:443:$IP")
  CODIGO=$(curl -s "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' --max-time 10 "$URL/")
  [ "$CODIGO" = "200" ] && break
  sleep 3
done
API=$(curl -s "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' --max-time 25 "$URL/api/v1/servidor")

printf '\n\033[1m════════════════════════════════════════════\033[0m\n'
printf '  \033[1;32m%s\033[0m\n' "$URL"
printf '\033[1m════════════════════════════════════════════\033[0m\n'
printf '  web %s · api/servidor %s (404 = API anterior, sirve igual)\n\n' "$CODIGO" "$API"
[ "$CODIGO" = "200" ] || echo "⚠️  La web no respondió 200 por el túnel. Mira $VITE_LOG y $SALIDA" >&2

cat <<EOF
  ── En la Mac (una vez: Xcode, CocoaPods y el repo clonado) ──────────────

    cd agrotech/apps/web
    pnpm install
    pnpm build                     # la primera vez: Capacitor necesita dist/
    CAP_SERVER_URL=$URL npx cap sync ios
    CAP_SERVER_URL=$URL npx cap run ios
                                   # elige tu iPhone conectado por cable
                                   # (o: npx cap open ios → ▶ en Xcode)

  En el iPhone abre la app: carga la web del Vite de este servidor. Guarda un
  archivo en apps/web/src → el iPhone recarga solo.

  Entra con demo@agrotech.co / Demo2026!  (el API detrás es PRODUCCIÓN)

  ── Al terminar ─────────────────────────────────────────────────────────

    npx cap sync ios               # SIN CAP_SERVER_URL: quita la recarga en vivo

  Nunca subas a TestFlight una compilación hecha con CAP_SERVER_URL puesto.

  Túnel PID $PID · registro $SALIDA · Vite $VITE_LOG
  Ctrl+C cierra el túnel${VITE_PID:+ y el Vite}.
EOF

wait "$PID"
