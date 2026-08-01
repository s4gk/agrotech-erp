#!/usr/bin/env bash
# Elimina los datos de prueba de los E2E visuales (org desechable + 3 usuarios).
# La org en cascada borra sus membresías; luego se borran los usuarios.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
if [ -z "${DATABASE_URL:-}" ]; then set -a; . "$ROOT/.env"; set +a; fi

psql "$DATABASE_URL" <<'SQL'
DELETE FROM organizations WHERE name = 'E2E Visual Test SAS';
DELETE FROM users WHERE email IN ('e2e-owner@test.local','e2e-acct@test.local','e2e-view@test.local');
SQL
echo "✓ Datos E2E eliminados."
