#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# rotate-secrets.sh — Genera nuevos secretos JWT para AgriTech ERP.
#
# Qué hace:
#   - Genera JWT_ACCESS_SECRET y JWT_REFRESH_SECRET nuevos y DISTINTOS
#     (`openssl rand -base64 48` cada uno).
#   - Los escribe a un archivo .env.new (NO toca tu .env actual: revisa y aplica
#     manualmente). No lee ni imprime los secretos actuales.
#
# ⚠️ Rotar los secretos JWT INVALIDA TODAS LAS SESIONES ACTIVAS: los tokens de
#    acceso y de refresh emitidos con los secretos viejos dejan de ser válidos;
#    todos los usuarios tendrán que volver a iniciar sesión.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# Raíz del repo (este script vive en scripts/)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_FILE="$ROOT_DIR/.env.new"

command -v openssl >/dev/null 2>&1 || { echo "ERROR: openssl no está instalado." >&2; exit 1; }

if [[ -e "$OUT_FILE" ]]; then
  echo "ERROR: $OUT_FILE ya existe. Bórralo o muévelo antes de regenerar." >&2
  exit 1
fi

# Dos secretos independientes de 48 bytes en base64 (≥ 64 chars).
NEW_ACCESS="$(openssl rand -base64 48)"
NEW_REFRESH="$(openssl rand -base64 48)"

# Salvaguarda: en el caso (astronómicamente improbable) de colisión, reintenta.
while [[ "$NEW_ACCESS" == "$NEW_REFRESH" ]]; do
  NEW_REFRESH="$(openssl rand -base64 48)"
done

umask 077  # el archivo nace solo legible por el dueño
cat > "$OUT_FILE" <<EOF
# Generado por scripts/rotate-secrets.sh — $(date -u +%Y-%m-%dT%H:%M:%SZ)
# Copia estas dos líneas a tu .env real (reemplazando las anteriores) y reinicia.
JWT_ACCESS_SECRET=$NEW_ACCESS
JWT_REFRESH_SECRET=$NEW_REFRESH
EOF

echo "OK: nuevos secretos JWT escritos en: $OUT_FILE (permisos 600)"
echo
echo "─────────────────────────────────────────────────────────────────────────"
echo "PASOS MANUALES RESTANTES (hazlos tú, este script NO los automatiza):"
echo
echo "  1) Revisa $OUT_FILE y copia JWT_ACCESS_SECRET / JWT_REFRESH_SECRET a tu"
echo "     .env de producción (NO sobrescribe tu .env: lo haces a mano)."
echo "  2) Cambia la PASSWORD de Postgres:"
echo "       ALTER USER agrotech WITH PASSWORD '<nueva>';"
echo "     y actualiza DATABASE_URL (y DATABASE_SHADOW_URL) en el .env."
echo "  3) Rota las claves de MinIO/almacenamiento (MINIO_ROOT_USER /"
echo "     MINIO_ROOT_PASSWORD) y cualquier credencial S3 derivada."
echo "  4) Reinicia los procesos para cargar el nuevo .env:"
echo "       pm2 restart agrotech-api agrotech-web --update-env"
echo "  5) Borra $OUT_FILE cuando hayas aplicado los valores."
echo
echo "  ⚠️ Al aplicar los nuevos JWT, TODAS las sesiones activas se invalidan:"
echo "     los usuarios deberán volver a iniciar sesión."
echo "─────────────────────────────────────────────────────────────────────────"
