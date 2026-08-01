# Plan técnico de salida a producción — AgriTech ERP

**Modo de despliegue: single-tenant** (una sola instalación, un solo cliente).
Fecha del plan: 2026-08-01. Estado base verificado en servidor: API+web en PM2 (25 días
de uptime), `/healthz` → `db:ok, redis:ok`, 99 tests verdes en 12 suites.

Fuera de alcance por decisión: facturación/suscripciones SaaS, legal (habeas data, T&C),
soporte/SLA. La facturación electrónica DIAN va en track paralelo (ver Fase 8).

---

## Fase 0 — Red de seguridad (½ día) — SIN dependencias externas

Nada de esto toca código de aplicación. Es lo que hoy hace que un accidente sea irreversible.

| # | Tarea | Detalle |
|---|---|---|
| 0.1 | Sacar `admin_vestel.sql` del árbol | 1.4 GB de dump ajeno a este proyecto. Mover a `~/dumps/` |
| 0.2 | Ampliar `.gitignore` | añadir `.env.bak.*`, `*.sql`, `uploads/` (ya está), `apps/*/dist` |
| 0.3 | `git init` + primer commit | 497 archivos rastreables. Repo privado (GitHub o Gitea local) + `git push` |
| 0.4 | Cron de backup | `scripts/backup.sh` ya existe (pg_dump -Fc + uploads, retención 14 d) y **nunca se ha ejecutado**. Cron diario 03:00 |
| 0.5 | `scripts/verify-restore.sh` | restaurar el último dump en BD temporal, contar filas de 5 tablas clave, borrar. Cron semanal |

**Verificación:** `git log` con el commit inicial · clon limpio en `/tmp` que compila ·
backup manual ejecutado y restaurado con éxito una vez.

---

## Fase 1 — TLS y superficie de red (½ día) — BLOQUEADO POR: dominio

Hoy todo viaja en HTTP plano por IP y el API loguea el aviso `COOKIE_SECURE!=true`
en cada arranque. La API ya escucha solo en loopback (127.0.0.1:3000) ✅; el web sí está
expuesto en 0.0.0.0:4173.

| # | Tarea |
|---|---|
| 1.1 | DNS A → 89.117.146.226; instalar Caddy; `scripts/Caddyfile` ya está escrito, solo sustituir dominio y email |
| 1.2 | `COOKIE_SECURE=true` + `FORWARDED_PROTO=https` + `trust proxy` en Nest |
| 1.3 | Rebindear `serve-web.js` a 127.0.0.1 (`WEB_HOST` en `ecosystem.config.cjs`) |
| 1.4 | `ufw`: abrir 80/443, cerrar 3000/4173 al exterior |
| 1.5 | Reapuntar `FRONTEND_URL`, CORS y `WHATSAPP_WEBHOOK_BASE_URL` al dominio → esto **habilita el webhook real de Twilio** (exige HTTPS); el `TwilioSignatureGuard` ya está implementado |

**Verificación:** `curl -I https://dominio` → 200 + HSTS · cookie de sesión con flag
`Secure` · POST de prueba de Twilio → 200 con firma válida · `nmap` desde fuera: solo 80/443.

---

## Fase 2 — Consolidación single-tenant (1 día)

La BD de hoy es demo: 3 usuarios, 6 organizaciones, 11 animales.

| # | Tarea | Por qué |
|---|---|---|
| 2.1 | Cerrar `POST /auth/register` público | Hoy cualquiera con la URL crea usuario (solo hay throttle 5/min). En single-tenant el alta es por invitación del admin. Flag `ALLOW_PUBLIC_REGISTER=false` + endpoint de invitación |
| 2.2 | Consolidar a una organización real | Script idempotente: crear la org del cliente, purgar las 6 demo y sus datos |
| 2.3 | **No borrar** el scoping por `organizationId`/`farmId` | Se queda como defensa en profundidad (los guards y las 11 FKs ya están). Solo se oculta el selector de organización en la UI |
| 2.4 | Seed base idempotente | admin inicial, catálogos (razas, categorías, unidades, plan de cuentas) |

**Verificación:** `POST /auth/register` → 403 · `select count(*) from organizations` = 1 ·
login del admin y recorrido de las 5 páginas principales sin errores.

---

## Fase 3 — Observabilidad (1½ días)

Hoy no hay Sentry ni logging estructurado: la única forma de detectar un fallo es leer
`pm2 logs` a mano.

| # | Tarea |
|---|---|
| 3.1 | `nestjs-pino` con request-id, redacción de `authorization`/`password`/tokens, salida JSON |
| 3.2 | Error tracking: **GlitchTip self-hosted** (encaja con el resto on-prem) o Sentry SaaS. API + web, con tag de release |
| 3.3 | Watchdog de `/healthz`: cron cada 2 min; si falla 2 veces seguidas o PM2 reinicia, alerta por WhatsApp/email (Twilio y SMTP ya configurados) |
| 3.4 | `/metrics` ya está vivo → Prometheus + Grafana locales (los manifiestos existen en `k8s/`, hay que bajarlos a PM2/systemd). Dashboard: latencia p95, 5xx, conexiones Prisma, memoria |

**Verificación:** provocar un 500 y verlo llegar a GlitchTip · matar el API y recibir la alerta ·
dashboard de Grafana con tráfico real.

---

## Fase 4 — Log de auditoría (1 día)

50 modelos en el schema y ninguno de auditoría. Existe event sourcing con hash chain, pero
solo para `animal_events`: no hay rastro de quién cambió un precio, borró un trabajador o
tocó nómina.

| # | Tarea |
|---|---|
| 4.1 | Modelo `AuditLog` (actor, IP, user-agent, entidad, id, acción, diff antes/después, timestamp) |
| 4.2 | Interceptor global que capture toda mutación (POST/PATCH/PUT/DELETE), con lista de exclusión para endpoints ruidosos |
| 4.3 | Cobertura prioritaria: `finance`, `sales`, `workforce`, `supplies`, `auth` |
| 4.4 | Vista de consulta para admin (filtro por usuario, entidad y rango de fechas) |

**Verificación:** cambiar un precio y ver el diff exacto en la tabla · test que asegure que
el interceptor no registra contraseñas.

---

## Fase 5 — Deuda técnica de despliegue (½ día)

| # | Tarea | Por qué |
|---|---|---|
| 5.1 | Quitar `shadowDatabaseUrl` del `schema.prisma` | Prisma 7 ya no lo soporta; el proyecto corre 5.22 pero `npx prisma` baja 7.9 y revienta. Bomba para el próximo deploy |
| 5.2 | Usar siempre `pnpm prisma` (workspace), nunca `npx` | Y fijar la versión exacta en `package.json` |
| 5.3 | Endurecer `deploy.sh` | build → `migrate deploy` → `pm2 reload` → verificar `/healthz` → rollback automático si falla |
| 5.4 | Activar el CI ya escrito | `.github/workflows/ci.yml` existe pero nunca ha corrido (no había repo). Lint + type-check + tests en cada push |

---

## Fase 6 — Pruebas (2–3 días)

99 tests verdes pero solo 12 suites sobre ~30 módulos, todas unitarias. `finance` y
`workforce` (nómina) no tienen ni un test. Cero e2e, cero tests de frontend.

| # | Tarea |
|---|---|
| 6.1 | e2e con supertest + Postgres efímero: auth (login/refresh/forgot/reset/MFA), finance, sales, workforce, milk, batches |
| 6.2 | Test de regresión del scoping single-tenant (ningún endpoint devuelve datos de otra org) |
| 6.3 | Vitest + testing-library en las 5 páginas críticas del web |
| 6.4 | Un happy path con Playwright: login → registrar ordeño → ver en analytics |
| 6.5 | Todo corriendo en CI |

**Meta:** cobertura de líneas ≥ 60 % en los módulos con dinero de por medio.

---

## Fase 7 — Carga inicial de datos (2–3 días, depende de los archivos del cliente)

Es lo que más se estira en un go-live real.

| # | Tarea |
|---|---|
| 7.1 | Importador CSV/Excel con `dry-run`, idempotente y reporte de errores por fila |
| 7.2 | Entidades: hato (animales + genealogía), potreros, trabajadores, insumos, saldos contables iniciales |
| 7.3 | Mapeo de identificadores del cliente (chapetas/RFID) a `epc` del módulo RFID |
| 7.4 | Ensayo completo de carga sobre copia de la BD antes de tocar producción |

---

## Fase 8 — Facturación electrónica DIAN (track paralelo)

Se arranca desde ya porque la habilitación ante la DIAN es trámite y tarda 3–4 semanas
independientemente del código. Decisión previa: proveedor tecnológico (Factus/Alegra/Siigo)
vs. PT propio. El desarrollo (adaptador, firmado XML, envío, numeración, contingencia)
se hace mientras corre el trámite.

---

## Cronograma

| Fase | Fechas | Días | Bloqueos |
|---|---|---|---|
| 0 · Red de seguridad | 1–3 ago | 0.5 | — |
| 1 · TLS | 4 ago | 0.5 | **dominio** |
| 2 · Single-tenant | 5 ago | 1 | — |
| 3 · Observabilidad | 6–7 ago | 1.5 | — |
| 4 · Auditoría | 10–11 ago | 1 | — |
| 5 · Deuda de deploy | 11 ago | 0.5 | — |
| 6 · Pruebas | 12–14 ago | 2.5 | — |
| 7 · Carga de datos | 17–19 ago | 2.5 | archivos del cliente |
| **Listo técnicamente** | **~19–21 ago** | **~10 días hábiles** | |
| 8 · Facturación DIAN | en paralelo desde ya | — | trámite DIAN |

**Ruta crítica:** Fase 0 primero, siempre. Si el dominio no está listo, la Fase 1 se salta
y se retoma cuando llegue — nada más depende de ella salvo el webhook de WhatsApp.
