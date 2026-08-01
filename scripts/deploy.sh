#!/usr/bin/env bash
# Despliegue idempotente de AgriTech ERP (PM2 nativo).
# Uso: ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "[deploy] 1/6 pnpm install..."
corepack pnpm install --frozen-lockfile

echo "[deploy] 2/6 prisma generate + migraciones..."
corepack pnpm -C apps/api exec prisma generate
# Aplica solo migraciones pendientes registradas (no usa migrate dev por el drift
# histórico). Las migraciones con SQL crudo se versionan en prisma/migrations.
corepack pnpm -C apps/api exec prisma migrate deploy

echo "[deploy] 3/6 build API..."
corepack pnpm -C apps/api build

echo "[deploy] 4/6 build web..."
corepack pnpm -C apps/web build

echo "[deploy] 5/6 reload PM2..."
pm2 reload ecosystem.config.cjs --update-env

echo "[deploy] 6/6 healthcheck..."
sleep 4
if curl -fsS http://localhost:3000/healthz >/dev/null; then
  echo "[deploy] OK — healthz responde."
else
  echo "[deploy] ERROR — /healthz no responde. Revisa 'pm2 logs agrotech-api'." >&2
  exit 1
fi
