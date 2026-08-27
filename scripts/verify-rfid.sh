#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Verificación end-to-end del módulo RFID contra el servidor CORRIENDO.
#
# Qué prueba: todo el camino del software, desde que un lector entrega un EPC
# hasta que el animal queda identificado, pesado y contado en la analítica.
#
# Qué NO prueba, y hay que decirlo: que un lector FÍSICO de una marca concreta
# entregue el EPC en el formato que su adaptador espera. Eso solo se sabe con
# el equipo en la mano. Este script simula la carga útil documentada de cada
# fabricante; si el equipo real difiere, se ajusta el adaptador.
#
#   ./scripts/verify-rfid.sh                     # contra localhost
#   API=http://otro:3000/api/v1 ./scripts/verify-rfid.sh
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail
cd "$(dirname "$0")/.."

API="${API:-http://127.0.0.1:3000/api/v1}"
EMAIL="${DEMO_EMAIL:-demo@agrotech.co}"
PASSWORD="${DEMO_PASSWORD:-Demo2026!}"

OK=0; FAIL=0
green() { printf '\033[0;32m%s\033[0m\n' "$1"; }
red()   { printf '\033[0;31m%s\033[0m\n' "$1"; }
head2() { printf '\n\033[1m── %s\033[0m\n' "$1"; }

# check <descripción> <valor obtenido> <valor esperado>
check() {
  if [[ "$2" == "$3" ]]; then green "  ✓ $1"; OK=$((OK+1))
  else red "  ✗ $1"; red "      esperado: $3"; red "      obtenido: $2"; FAIL=$((FAIL+1)); fi
}
# contains <descripción> <texto> <fragmento esperado>
contains() {
  if [[ "$2" == *"$3"* ]]; then green "  ✓ $1"; OK=$((OK+1))
  else red "  ✗ $1"; red "      no contiene: $3"; red "      obtenido: ${2:0:200}"; FAIL=$((FAIL+1)); fi
}
jqp() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null || echo "__ERR__"; }

# ── Sesión ───────────────────────────────────────────────────────────────────
head2 "Sesión"
TOKEN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jqp "d['data']['accessToken']")
if [[ "$TOKEN" == "__ERR__" || -z "$TOKEN" ]]; then
  red "No se pudo iniciar sesión con $EMAIL. ¿Está el API arriba y sembrado el demo?"; exit 1
fi
AUTH="Authorization: Bearer $TOKEN"
JSON="Content-Type: application/json"
green "  ✓ sesión iniciada como $EMAIL"

# La organización sale del propio token: el script no depende de la base.
ORG=$(python3 - "$TOKEN" <<'PYEOF'
import base64, json, sys
payload = sys.argv[1].split('.')[1]
payload += '=' * (-len(payload) % 4)
print(json.loads(base64.urlsafe_b64decode(payload)).get('organizationId', ''))
PYEOF
)
check "el token trae la organización" "$([[ -n $ORG ]] && echo sí)" "sí"

post() { curl -s -X POST "$API$1" -H "$AUTH" -H "$JSON" -d "$2"; }
get()  { curl -s "$API$1" -H "$AUTH"; }

# EPC único por corrida: correr dos veces no debe chocar con la anterior.
STAMP=$(date +%s)
mk_epc() { printf '170%012d' "$1"; }   # país 170 (Colombia) + 12 dígitos = 15
EPC=$(mk_epc "$STAMP")
EPC_NUEVO=$(mk_epc $((STAMP + 1)))
EPC_DESCONOCIDO=$(mk_epc $((STAMP + 999)))

# ── Preparación: finca, animal, ubicación y lector ───────────────────────────
head2 "Preparación"
FARM=$(get "/organizations/$ORG/farms" | jqp "(d['data']['data'] if isinstance(d['data'],dict) else d['data'])[0]['id']")
check "hay una finca en la organización" "$([[ -n $FARM && $FARM != __ERR__ ]] && echo sí)" "sí"

ANIMAL_TAG="RFIDTEST-${STAMP: -6}"
ANIMAL=$(post "/farms/$FARM/animals" "{\"privateTag\":\"$ANIMAL_TAG\",\"sex\":\"FEMALE\",\"birthDate\":\"2024-03-15\",\"breed\":\"Brahman\"}" | jqp "d['data']['id']")
check "se crea el animal de prueba" "$([[ $ANIMAL != __ERR__ && -n $ANIMAL ]] && echo sí)" "sí"

LOC=$(post "/rfid/locations" "{\"farmId\":\"$FARM\",\"name\":\"Báscula corral 1 (prueba)\",\"purpose\":\"SCALE\"}" | jqp "d['data']['id']")
check "se crea la ubicación de báscula" "$([[ $LOC != __ERR__ && -n $LOC ]] && echo sí)" "sí"

READER=$(post "/rfid/readers" "{\"name\":\"Lector báscula (prueba)\",\"vendor\":\"ALLFLEX\",\"captureMethod\":\"FIXED\",\"mountType\":\"SCALE\",\"locationId\":\"$LOC\",\"serialNumber\":\"TEST-$STAMP\"}" | jqp "d['data']['id']")
check "se registra el lector fijo" "$([[ $READER != __ERR__ && -n $READER ]] && echo sí)" "sí"

if [[ $FAIL -gt 0 ]]; then
  red "\n  La preparación falló: sin animal ni lector, el resto de las pruebas"
  red "  no significarían nada. Se corta aquí."
  exit 1
fi

# ── 1. Asignación de chapeta electrónica ─────────────────────────────────────
head2 "1 · Asignar la chapeta al animal"
R=$(post "/rfid/tags/assign" "{\"epc\":\"$EPC\",\"animalId\":\"$ANIMAL\",\"tagType\":\"EAR_ELECTRONIC\",\"tagClass\":\"PASSIVE\",\"manufacturer\":\"Allflex\"}")
TAG_ID=$(echo "$R" | jqp "d['data'].get('tag',{}).get('id') or d['data'].get('tagId') or d['data'].get('id')")
check "el tag queda asignado" "$([[ $TAG_ID != __ERR__ && -n $TAG_ID ]] && echo sí)" "sí"

TAGS=$(get "/rfid/animals/$ANIMAL/tags")
contains "el animal reporta su tag activo" "$TAGS" "$EPC"

# El mismo EPC en otro animal es un clon: no puede permitirse en silencio.
OTRO=$(post "/farms/$FARM/animals" "{\"privateTag\":\"RFIDDUP-${STAMP: -6}\",\"sex\":\"MALE\",\"birthDate\":\"2024-05-01\"}" | jqp "d['data']['id']")
DUP=$(post "/rfid/tags/assign" "{\"epc\":\"$EPC\",\"animalId\":\"$OTRO\",\"tagType\":\"EAR_ELECTRONIC\"}")
DUP_MSG=$(echo "$DUP" | jqp "str(d.get('message',''))")
contains "rechaza poner la MISMA chapeta en otro animal" "$DUP_MSG" "ya está asignada"
# Y el traslado explícito sí debe pasar, devolviendo el tag al animal correcto.
FORCE=$(post "/rfid/tags/assign" "{\"epc\":\"$EPC\",\"animalId\":\"$OTRO\",\"tagType\":\"EAR_ELECTRONIC\",\"reassign\":true}")
check "con reassign=true sí traslada" "$(echo "$FORCE" | jqp "str(d['data']['assignment']['animalId'])")" "$OTRO"
# Se devuelve al animal original para que el resto del guion siga teniendo sentido.
post "/rfid/tags/assign" "{\"epc\":\"$EPC\",\"animalId\":\"$ANIMAL\",\"tagType\":\"EAR_ELECTRONIC\",\"reassign\":true}" > /dev/null
sleep 1

# ── 2. Camino caliente: escáner USB-HID resuelve EPC → animal ────────────────
head2 "2 · Escáner de mano: EPC → animal"
R=$(post "/rfid/resolve" "{\"epc\":\"$EPC\"}")
OUTCOME=$(echo "$R" | jqp "d['data'].get('outcome')")
GOT_ANIMAL=$(echo "$R" | jqp "str((d['data'].get('animal') or {}).get('id') or d['data'].get('animalId'))")
check "la lectura resuelve" "$OUTCOME" "RESOLVED"
check "resuelve al animal correcto" "$GOT_ANIMAL" "$ANIMAL"

# Segunda pasada: debe salir de caché, no volver a la base.
T0=$(date +%s%N)
post "/rfid/resolve" "{\"epc\":\"$EPC\"}" > /dev/null
T1=$(date +%s%N)
MS=$(( (T1 - T0) / 1000000 ))
green "  · segunda resolución en ${MS} ms (caché Redis)"

# ── 3. Lectura desde lector fijo ─────────────────────────────────────────────
head2 "3 · Lector fijo en la manga"
R=$(post "/rfid/reads" "{\"epc\":\"$EPC\",\"readerId\":\"$READER\",\"source\":\"FIXED\",\"operation\":\"PADDOCK_IO\"}")
check "el lector fijo registra la lectura" "$(echo "$R" | jqp "d['data'].get('outcome')")" "RESOLVED"

# ── 4. Báscula: la lectura trae peso y debe crear el pesaje ──────────────────
head2 "4 · Báscula: leer y pesar en un solo gesto"
# Escenario REAL de manga: el lector detecta al animal al entrar y la báscula
# estabiliza y manda el peso un par de segundos después, DENTRO de la ventana
# de antirrebote. Ese peso no se puede perder.
ANTES=$(get "/weights/animals/$ANIMAL/history" | jqp "len(d['data']['data'] if isinstance(d['data'],dict) else d['data'])")
post "/rfid/reads" "{\"epc\":\"$EPC\",\"readerId\":\"$READER\",\"source\":\"FIXED\",\"operation\":\"PADDOCK_IO\"}" > /dev/null
sleep 2
R=$(post "/rfid/reads" "{\"epc\":\"$EPC\",\"readerId\":\"$READER\",\"source\":\"FIXED\",\"operation\":\"WEIGHING\",\"weightKg\":387.5}")
check "el peso NO se pierde por el antirrebote" "$(echo "$R" | jqp "d['data'].get('outcome')")" "RESOLVED"
contains "el pesaje se registra como efecto de la lectura" "$(echo "$R" | jqp "str(d['data'].get('sideEffects'))")" "weight:registered"
sleep 1
DESPUES=$(get "/weights/animals/$ANIMAL/history" | jqp "len(d['data']['data'] if isinstance(d['data'],dict) else d['data'])")
check "quedó registrado el pesaje del animal" "$DESPUES" "$((ANTES + 1))"

# ── 5. Webhook de fabricante (formato Zebra) ─────────────────────────────────
head2 "5 · Webhook de fabricante"
# Un portal Zebra es un lector DISTINTO del de la báscula: si se reusara el
# mismo, la lectura caería en su ventana de antirrebote y la prueba mediría el
# rebote en vez de medir el adaptador.
ZLOC=$(post "/rfid/locations" "{\"farmId\":\"$FARM\",\"name\":\"Portal salida $STAMP\",\"purpose\":\"GATE\"}" | jqp "d['data']['id']")
ZREADER=$(post "/rfid/readers" "{\"name\":\"Portal Zebra (prueba)\",\"vendor\":\"ZEBRA\",\"captureMethod\":\"VENDOR_API\",\"mountType\":\"GATE\",\"locationId\":\"$ZLOC\"}" | jqp "d['data']['id']")
ZEBRA=$(curl -s -X POST "$API/rfid/webhooks/ZEBRA/$ZREADER" -H "$AUTH" -H "$JSON" \
  -d "{\"data\":[{\"epc\":\"$EPC\",\"peakRssi\":-52,\"firstSeenTimestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}]}")
check "el adaptador Zebra extrae el EPC de su propio formato" "$(echo "$ZEBRA" | jqp "d['data']['results'][0]['outcome']")" "RESOLVED"
check "y lo asocia al animal correcto" "$(echo "$ZEBRA" | jqp "str(d['data']['results'][0].get('animalId'))")" "$ANIMAL"

# Un formato que el adaptador NO entiende debe quedar como inválido, no como
# una lectura fantasma resuelta a cualquier animal.
BASURA=$(curl -s -X POST "$API/rfid/webhooks/ZEBRA/$ZREADER" -H "$AUTH" -H "$JSON" \
  -d '{"data":[{"noEsUnEpc":"cualquier cosa"}]}')
BAS_OUT=$(echo "$BASURA" | jqp "str(d.get('data',{}).get('results') or d.get('message'))")
if [[ "$BAS_OUT" == *"RESOLVED"* ]]; then
  red "  ✗ una carga útil sin EPC produjo una lectura RESUELTA"; FAIL=$((FAIL+1))
else
  green "  ✓ una carga útil que no entiende no inventa una lectura"; OK=$((OK+1))
fi

# ── 6. Sincronización offline por lotes, con idempotencia ────────────────────
head2 "6 · Sync offline: el lote no puede duplicar"
CID="lote-$STAMP"
B1=$(post "/rfid/reads/batch" "{\"reads\":[{\"epc\":\"$EPC\",\"source\":\"BLUETOOTH\",\"clientReadId\":\"$CID-1\"},{\"epc\":\"$EPC\",\"source\":\"BLUETOOTH\",\"clientReadId\":\"$CID-2\"}]}")
green "  · primer envío del lote: $(echo "$B1" | jqp "str(d['data'])[:90]")"
B2=$(post "/rfid/reads/batch" "{\"reads\":[{\"epc\":\"$EPC\",\"source\":\"BLUETOOTH\",\"clientReadId\":\"$CID-1\"},{\"epc\":\"$EPC\",\"source\":\"BLUETOOTH\",\"clientReadId\":\"$CID-2\"}]}")
DEDUP=$(echo "$B2" | jqp "str(d['data']['results'][0].get('sideEffects'))")
contains "reenviar el MISMO lote no vuelve a contar las lecturas" "$DEDUP" "dedup:clientReadId"

# ── 7. Chapeta desconocida ───────────────────────────────────────────────────
head2 "7 · Chapeta que nadie registró"
R=$(post "/rfid/resolve" "{\"epc\":\"$EPC_DESCONOCIDO\"}")
check "la marca como desconocida en vez de inventar un animal" "$(echo "$R" | jqp "d['data'].get('outcome')")" "UNKNOWN_TAG"
sleep 1
ALERTS=$(get "/rfid/alerts?type=UNKNOWN_TAG&limit=100")
contains "genera alerta de chapeta desconocida" "$ALERTS" "$EPC_DESCONOCIDO"

# ── 8. Reemplazo de chapeta (se cayó / se dañó) ──────────────────────────────
head2 "8 · Reemplazar una chapeta perdida"
if [[ -n "$TAG_ID" && "$TAG_ID" != "__ERR__" ]]; then
  post "/rfid/tags/$TAG_ID/replace" "{\"epc\":\"$EPC_NUEVO\",\"animalId\":\"$ANIMAL\",\"tagType\":\"EAR_ELECTRONIC\"}" > /dev/null
  sleep 1
  R=$(post "/rfid/resolve" "{\"epc\":\"$EPC_NUEVO\"}")
  check "la chapeta nueva resuelve al mismo animal" "$(echo "$R" | jqp "str((d['data'].get('animal') or {}).get('id') or d['data'].get('animalId'))")" "$ANIMAL"
  # La vieja NO puede seguir resolviendo: esa es la trampa de la caché.
  R=$(post "/rfid/resolve" "{\"epc\":\"$EPC\"}")
  OUT=$(echo "$R" | jqp "d['data'].get('outcome')")
  if [[ "$OUT" == "RESOLVED" ]]; then
    red "  ✗ la chapeta VIEJA sigue resolviendo: la caché quedó obsoleta"; FAIL=$((FAIL+1))
  else
    green "  ✓ la chapeta vieja deja de resolver ($OUT)"; OK=$((OK+1))
  fi
else
  red "  ✗ sin tagId no se pudo probar el reemplazo"; FAIL=$((FAIL+1))
fi

# ── 9. Heartbeat y lector caído ──────────────────────────────────────────────
head2 "9 · Salud del lector"
HB=$(post "/rfid/readers/$READER/heartbeat" '{"firmware":"1.4.2","status":"ONLINE","uptimeSeconds":86400,"rssi":-48}')
contains "el lector reporta latido" "$HB" "ONLINE"
READERS=$(get "/rfid/readers")
contains "el lector aparece en el listado" "$READERS" "Lector báscula (prueba)"

# ── 10. Analítica ────────────────────────────────────────────────────────────
head2 "10 · La analítica refleja lo leído"
SUM=$(get "/rfid/analytics/summary")
TOTAL=$(echo "$SUM" | jqp "d['data'].get('reads24h', 0)")
if [[ "$TOTAL" != "__ERR__" && "$TOTAL" -gt 0 ]]; then
  green "  ✓ el resumen cuenta $TOTAL lecturas en 24 h"; OK=$((OK+1))
else
  red "  ✗ el resumen no refleja las lecturas"; FAIL=$((FAIL+1))
fi
contains "hay lecturas por día" "$(get '/rfid/analytics/reads-per-day')" "["
contains "hay lecturas por lector" "$(get '/rfid/analytics/reads-per-reader')" "["

# ── 11. Aislamiento entre organizaciones ─────────────────────────────────────
head2 "11 · Una organización no ve las chapetas de otra"
OTRO_TOKEN=$(curl -s -X POST "$API/auth/login" -H "$JSON" \
  -d '{"email":"owner@agrotech.co","password":"'"${OTHER_PASSWORD:-noexiste}"'"}' | jqp "d['data']['accessToken']")
if [[ "$OTRO_TOKEN" != "__ERR__" && -n "$OTRO_TOKEN" ]]; then
  R=$(curl -s -X POST "$API/rfid/resolve" -H "Authorization: Bearer $OTRO_TOKEN" -H "$JSON" -d "{\"epc\":\"$EPC_NUEVO\"}")
  OUT=$(echo "$R" | jqp "d['data'].get('outcome')")
  if [[ "$OUT" == "RESOLVED" ]]; then
    red "  ✗ FUGA: otra organización resolvió una chapeta ajena"; FAIL=$((FAIL+1))
  else
    green "  ✓ otra organización NO resuelve la chapeta ($OUT)"; OK=$((OK+1))
  fi
else
  printf '  · omitido: no hay credenciales de una segunda organización\n'
fi

# ── Resultado ────────────────────────────────────────────────────────────────
printf '\n\033[1m─────────────────────────────────────────\033[0m\n'
if [[ $FAIL -eq 0 ]]; then
  green "  $OK comprobaciones pasaron · 0 fallaron"
else
  red   "  $OK pasaron · $FAIL FALLARON"
fi
printf '\033[1m─────────────────────────────────────────\033[0m\n'
printf '\n  Animal de prueba: %s (%s)\n  Chapeta final:    %s\n\n' "$ANIMAL_TAG" "${ANIMAL:0:8}" "$EPC_NUEVO"
printf '  \033[1mLo que este script NO puede probar:\033[0m\n'
printf '  que un lector físico de una marca concreta entregue el EPC en el\n'
printf '  formato que su adaptador espera. Eso exige el equipo en la mano.\n\n'

exit $(( FAIL > 0 ? 1 : 0 ))
