#!/usr/bin/env bash
# Siembra los usuarios/roles de prueba para los E2E visuales en una org desechable.
# Idempotente: re-ejecutar no duplica (registro ignora 409; org/membresías con upsert).
# Requiere: API viva en API_URL y DATABASE_URL (se lee del .env raíz si no está exportada).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
API_URL="${API_URL:-http://127.0.0.1:3000/api/v1}"
if [ -z "${DATABASE_URL:-}" ]; then set -a; . "$ROOT/.env"; set +a; fi

for u in "e2e-owner@test.local:Owner12345" "e2e-acct@test.local:Acct12345" "e2e-view@test.local:View12345"; do
  email="${u%%:*}"; pass="${u##*:}"
  curl -s -X POST "$API_URL/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"firstName\":\"E2E\",\"lastName\":\"Test\",\"password\":\"$pass\"}" \
    -o /dev/null -w "register $email -> %{http_code}\n" || true
done

psql "$DATABASE_URL" <<'SQL'
DO $$
DECLARE org_id uuid;
BEGIN
  SELECT id INTO org_id FROM organizations WHERE name = 'E2E Visual Test SAS';
  IF org_id IS NULL THEN
    INSERT INTO organizations(name, country, currency, updated_at)
      VALUES ('E2E Visual Test SAS', 'CO', 'COP', now()) RETURNING id INTO org_id;
  END IF;
  INSERT INTO organization_users(organization_id, user_id, role)
    SELECT org_id, id, 'OWNER'::"UserRole" FROM users WHERE email='e2e-owner@test.local'
    ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role;
  INSERT INTO organization_users(organization_id, user_id, role)
    SELECT org_id, id, 'ACCOUNTANT'::"UserRole" FROM users WHERE email='e2e-acct@test.local'
    ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role;
  INSERT INTO organization_users(organization_id, user_id, role)
    SELECT org_id, id, 'READ_ONLY'::"UserRole" FROM users WHERE email='e2e-view@test.local'
    ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role;
END $$;
SQL
echo "✓ Usuarios E2E sembrados (org 'E2E Visual Test SAS')."
