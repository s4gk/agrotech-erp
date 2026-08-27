#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Batería completa de verificación contra el sistema CORRIENDO.
#
# La diferencia con los tests: los tests dicen que las piezas funcionan aisladas.
# Esto dice que el sistema desplegado, con su base y su Redis reales, hace lo que
# promete. Es lo que se ejecuta después de cada despliegue.
#
#   ./scripts/verify-all.sh
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

API="${API:-http://127.0.0.1:3000/api/v1}"
WEB="${WEB:-http://127.0.0.1:4173}"
EMAIL="${DEMO_EMAIL:-demo@agrotech.co}"
PASSWORD="${DEMO_PASSWORD:-Demo2026!}"

FALLOS=0
ok()    { printf '  \033[0;32m✓\033[0m %s\n' "$1"; }
mal()   { printf '  \033[0;31m✗\033[0m %s\n' "$1"; FALLOS=$((FALLOS+1)); }
aviso() { printf '  \033[0;33m!\033[0m %s\n' "$1"; }
titulo(){ printf '\n\033[1m── %s\033[0m\n' "$1"; }
jqp()   { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null || echo "__ERR__"; }

# ── Salud ────────────────────────────────────────────────────────────────────
titulo "Salud de los procesos"
SALUD=$(curl -fsS "http://127.0.0.1:3000/healthz" 2>/dev/null)
echo "$SALUD" | grep -q '"db":"ok"' && ok "base de datos" || mal "base de datos"
echo "$SALUD" | grep -q '"redis":"ok"' && ok "Redis" || aviso "Redis degradado"
curl -fsS -o /dev/null "$WEB/" && ok "web responde" || mal "web no responde"
curl -fsS -o /dev/null "$WEB/sw.js" && ok "service worker servido" || aviso "sw.js no se sirve"

# ── Sesión ───────────────────────────────────────────────────────────────────
titulo "Autenticación"
TOKEN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jqp "d['data']['accessToken']")
if [ "$TOKEN" = "__ERR__" ] || [ -z "$TOKEN" ]; then
  mal "no se pudo iniciar sesión: el resto no se puede verificar"
  echo; printf '\033[0;31m  %d fallo(s)\033[0m\n\n' "$FALLOS"; exit 1
fi
ok "login"
AUTH="Authorization: Bearer $TOKEN"

# Un endpoint protegido sin credenciales tiene que negarse.
CODIGO=$(curl -s -o /dev/null -w '%{http_code}' "$API/receivables/summary")
[ "$CODIGO" = "401" ] && ok "los endpoints protegidos exigen sesión" \
  || mal "un endpoint protegido devolvió $CODIGO sin token"

# ── Dinero ───────────────────────────────────────────────────────────────────
# Se comprueba que los números CUADREN entre sí, no solo que respondan 200. Un
# endpoint que devuelve cifras incoherentes responde 200 igual.
titulo "Coherencia del dinero"
CARTERA=$(curl -s "$API/receivables/summary" -H "$AUTH")
python3 - "$CARTERA" <<'PY'
import sys, json
d = json.loads(sys.argv[1])['data']
r, p = d['receivable'], d['payable']
fallos = []
# Los tramos por edades tienen que sumar el total: si no, el reporte miente.
suma = round(r['current'] + r['d1_30'] + r['d31_60'] + r['d61_90'] + r['d90Plus'], 2)
if abs(suma - round(r['total'], 2)) > 0.01:
    fallos.append(f"los tramos suman {suma} y el total dice {r['total']}")
if abs(round(r['total'] - r['current'], 2) - round(r['overdue'], 2)) > 0.01:
    fallos.append("el vencido no cuadra con total menos corriente")
if abs(round(r['total'] - p['total'], 2) - round(d['workingCapital'], 2)) > 0.01:
    fallos.append("el capital de trabajo no es por cobrar menos por pagar")
for f in fallos:
    print(f"  \033[0;31m✗\033[0m {f}")
if not fallos:
    print(f"  \033[0;32m✓\033[0m cartera cuadra: ${r['total']:,.0f} por cobrar, {r['overduePercent']}% vencido")
sys.exit(1 if fallos else 0)
PY
[ $? -eq 0 ] || FALLOS=$((FALLOS+1))

IVA=$(curl -s "$API/reports/tax-summary?from=2026-01-01&to=2026-12-31" -H "$AUTH")
python3 - "$IVA" <<'PY'
import sys, json
d = json.loads(sys.argv[1])['data']
esperado = round(d['generated']['tax'] - d['deductible']['tax'], 2)
if abs(esperado - round(d['balance'], 2)) > 0.01:
    print(f"  \033[0;31m✗\033[0m el saldo de IVA no es generado menos descontable")
    sys.exit(1)
print(f"  \033[0;32m✓\033[0m IVA cuadra: {d['balanceLabel'].lower()} ${abs(d['balance']):,.0f}")
PY
[ $? -eq 0 ] || FALLOS=$((FALLOS+1))

# ── Reportes descargables ────────────────────────────────────────────────────
titulo "Reportes exportables"
TMP=$(mktemp -d)
for f in xlsx pdf; do
  curl -s "$API/reports/income-statement/export?format=$f" -H "$AUTH" -o "$TMP/r.$f"
  TAM=$(stat -c%s "$TMP/r.$f" 2>/dev/null || echo 0)
  TIPO=$(file -b "$TMP/r.$f" 2>/dev/null)
  VALIDO=0
  case "$f" in
    pdf)  [[ "$TIPO" == PDF* ]] && VALIDO=1 ;;
    xlsx) [[ "$TIPO" == *Excel* || "$TIPO" == *"Zip archive"* ]] && VALIDO=1 ;;
  esac
  if [ "$TAM" -gt 1000 ] && [ "$VALIDO" -eq 1 ]; then
    ok "estado de resultados en $f (${TAM} bytes)"
  else
    mal "el $f no es un archivo válido (${TAM} bytes, $TIPO)"
  fi
done
rm -rf "$TMP"

# ── Aislamiento entre organizaciones ─────────────────────────────────────────
titulo "Aislamiento de datos"
AJENA=$(python3 -c "
import subprocess, json, os
url = os.environ.get('PGURL','')
" 2>/dev/null; set -a; . ./.env; set +a; psql "${DATABASE_URL%%\?*}" -t -A -c \
  "select id from organizations where tax_id is distinct from 'DEMO-900123456' limit 1;" 2>/dev/null)
if [ -n "$AJENA" ]; then
  CODIGO=$(curl -s -o /dev/null -w '%{http_code}' "$API/organizations/$AJENA/farms" -H "$AUTH")
  { [ "$CODIGO" = "403" ] || [ "$CODIGO" = "404" ]; } \
    && ok "no se ven las fincas de otra organización ($CODIGO)" \
    || mal "FUGA: se accedió a otra organización (HTTP $CODIGO)"
else
  aviso "no hay una segunda organización con la cual probar el aislamiento"
fi

# ── Módulos verticales ───────────────────────────────────────────────────────
titulo "RFID (28 comprobaciones)"
if ./scripts/verify-rfid.sh >/tmp/agrotech-rfid.log 2>&1; then
  ok "$(grep -oE '[0-9]+ comprobaciones pasaron' /tmp/agrotech-rfid.log | tail -1)"
else
  mal "la verificación de RFID falló"
  grep -E "✗" /tmp/agrotech-rfid.log | head -5
fi

titulo "Usable en teléfono"
CHROME_BIN="${CHROME:-$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux64/chrome 2>/dev/null | tail -1)}"
if [ -x "$CHROME_BIN" ]; then
  if CHROME="$CHROME_BIN" node scripts/audit-mobile.mjs >/tmp/agrotech-mobile.log 2>&1; then
    ok "$(grep -oE '[0-9]+/[0-9]+ páginas se pueden usar.*' /tmp/agrotech-mobile.log | tail -1)"
  else
    mal "hay páginas que no se pueden usar a 390px"
    grep -E "✗" /tmp/agrotech-mobile.log | head -6
  fi
else
  aviso "sin Chromium disponible: no se auditó el móvil"
fi

# ── Resultado ────────────────────────────────────────────────────────────────
printf '\n\033[1m─────────────────────────────────────────\033[0m\n'
if [ $FALLOS -eq 0 ]; then
  printf '  \033[0;32mTodo verificado.\033[0m\n'
else
  printf '  \033[0;31m%d verificación(es) fallaron.\033[0m\n' "$FALLOS"
fi
printf '\033[1m─────────────────────────────────────────\033[0m\n\n'
exit $(( FALLOS > 0 ? 1 : 0 ))
