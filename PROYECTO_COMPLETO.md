# AgriTech ERP — Documentación completa del proyecto

> **ERP de gestión ganadera** para bovinos de doble propósito / carne / leche, orientado
> al mercado andino (Colombia, Ecuador, Perú, México). Monorepo TypeScript con backend
> NestJS y frontend React, **multi-tenant**, con **soporte offline (PWA)** para uso en
> campo, **event sourcing** del historial animal y módulos avanzados de leche, lotes,
> RFID, peritajes, nutrición y trazabilidad.

> Documento generado el **2026-06-02**. Refleja el estado del código en `/home/dev/agrotech`.
> Para la guía resumida ver [`DOCUMENTACION.md`](./DOCUMENTACION.md); para el reporte de
> estado ver [`REPORTE_PROYECTO.md`](./REPORTE_PROYECTO.md); para contribuir ver
> [`CONTRIBUTING.md`](./CONTRIBUTING.md).

---

## Tabla de contenidos

1. [Vista general](#1-vista-general)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Estructura del repositorio](#3-estructura-del-repositorio)
4. [Configuración y variables de entorno](#4-configuración-y-variables-de-entorno)
5. [Arquitectura transversal (cross-cutting)](#5-arquitectura-transversal-cross-cutting)
6. [Modelo de datos (Prisma)](#6-modelo-de-datos-prisma)
7. [Backend — módulos de negocio (`apps/api`)](#7-backend--módulos-de-negocio-appsapi)
8. [Frontend (`apps/web`)](#8-frontend-appsweb)
9. [Paquete compartido (`packages/shared`)](#9-paquete-compartido-packagesshared)
10. [Despliegue y operaciones](#10-despliegue-y-operaciones)
11. [Observabilidad y monitoreo](#11-observabilidad-y-monitoreo)
12. [Flujo de desarrollo y comandos](#12-flujo-de-desarrollo-y-comandos)
13. [Testing](#13-testing)
14. [Seguridad — notas clave](#14-seguridad--notas-clave)

---

## 1. Vista general

AgriTech ERP es un sistema integral para administrar una operación ganadera completa:
inventario animal, salud y reproducción, producción de leche, nutrición, potreros,
lotes (batches), trazabilidad, ventas, finanzas, cumplimiento normativo (SINIGAN / guías
de movilización), peritajes (avalúos de semovientes), RFID, mano de obra y analítica.

| Característica | Detalle |
|----------------|---------|
| Dominio | Ganadería bovina (doble propósito, carne, leche) |
| Multi-tenancy | `organizationId` resuelto desde el JWT y filtrado en cada query |
| Modelo de cuentas | `Organization` → `OrganizationUser` (rol por org) → `User` |
| Auth | JWT access (header `Bearer`) + refresh token (cookie `httpOnly`), MFA TOTP opcional |
| Offline | PWA con cola de operaciones (`offline-queue`) y persistencia de caché de queries |
| Historial animal | **Event sourcing** inmutable (`AnimalEvent`) con snapshots y verificación de cadena |
| Despliegue prod | **PM2 nativo** (sin Docker): API `:3000` (loopback), Web `:4173` |
| Idioma | Código y dominio en español; soporte de catálogo de países andinos |

### Capas

```
┌─────────────────────────────────────────────────────────────┐
│  apps/web  — React + Vite (PWA, offline-first)               │
│  TanStack Query · Zustand · Tailwind · React Router · Leaflet │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS (mismo origen vía reverse proxy)
                            │ /api/v1/...
┌───────────────────────────▼─────────────────────────────────┐
│  apps/api  — NestJS (28 módulos de negocio)                  │
│  Auth · Guards · Interceptors · Throttler · Swagger          │
└───────────────────────────┬─────────────────────────────────┘
              ┌─────────────┼──────────────┐
              ▼             ▼              ▼
        PostgreSQL       Redis        Filesystem
        (Prisma ORM)   (ioredis)    (uploads: fotos/firmas)
```

```
packages/shared  — enums, tipos y catálogo de países (consumido por api y web)
```

---

## 2. Stack tecnológico

### Monorepo

- **pnpm 9 workspaces** — paquetes en `apps/*` y `packages/*` (`pnpm-workspace.yaml`).
- **Node ≥ 20**, **TypeScript 5.5**, ESLint 9 + Prettier.
- `tsconfig.base.json` compartido por todos los paquetes.
- Sin Turborepo: los scripts root orquestan con `pnpm --filter` / `--recursive`.

### Backend (`@agrotech/api`)

| Área | Librería |
|------|----------|
| Framework | NestJS 10 (`@nestjs/common`, `core`, `platform-express`) |
| ORM / DB | Prisma 5 + PostgreSQL |
| Cache / colas | Redis vía `ioredis` |
| Auth | `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `argon2` (hash), `otplib` (MFA TOTP) |
| Validación | `class-validator` + `class-transformer`, `ValidationPipe` global (whitelist) |
| Seguridad | `helmet`, `cookie-parser`, `@nestjs/throttler` (rate limit global) |
| Docs | `@nestjs/swagger` (solo dev/staging, en `/api/docs`) |
| Tareas programadas | `@nestjs/schedule` (cron jobs: snapshots, heartbeats RFID, alertas) |
| Métricas | `prom-client` (endpoint `/metrics` protegido por token) |
| Mensajería | `nodemailer` (email), `twilio` (SMS/WhatsApp) |
| Cálculo | `javascript-lp-solver` (balanceo de raciones nutricionales), `qrcode` |

### Frontend (`@agrotech/web`)

| Área | Librería |
|------|----------|
| Build | Vite 5 + `@vitejs/plugin-react`, `vite-plugin-pwa` |
| UI | React 18, Tailwind 3, Radix UI (primitives), `lucide-react` (iconos), `class-variance-authority` |
| Estado servidor | TanStack Query 5 (+ persistencia offline con `idb-keyval`) |
| Estado cliente | Zustand 5 (`auth.store`) |
| Routing | React Router 6 (lazy-loading por página) |
| Formularios | `react-hook-form` + `zod` (`@hookform/resolvers`) |
| Datos / HTTP | `axios` (cliente con refresh automático) |
| Visualización | `recharts` (gráficas), `leaflet` + `react-leaflet` (mapas/potreros) |
| Interacción | `@dnd-kit` (drag & drop), `@tanstack/react-virtual` (listas virtualizadas) |

---

## 3. Estructura del repositorio

```
agrotech/
├── apps/
│   ├── api/                      # Backend NestJS
│   │   ├── prisma/
│   │   │   ├── schema.prisma     # Modelo de dominio completo (~1.567 líneas)
│   │   │   ├── migrations/       # 10 migraciones versionadas
│   │   │   └── backfill-peritaje-media.ts
│   │   └── src/
│   │       ├── main.ts           # Bootstrap (helmet, CORS, versioning, swagger)
│   │       ├── app.module.ts     # Registro de los 28 módulos + ThrottlerGuard global
│   │       ├── common/           # Infra transversal (guards, filtros, storage, i18n...)
│   │       ├── config/           # env.validation + redis.module
│   │       ├── prisma/           # PrismaModule / PrismaService
│   │       └── modules/          # 28 módulos de negocio
│   └── web/                      # Frontend React
│       └── src/
│           ├── pages/            # 26 páginas (una por área de negocio)
│           ├── hooks/            # 1+ hook de datos por módulo (TanStack Query)
│           ├── components/       # ui/ (design system), layout, auth, peritajes...
│           ├── lib/              # api-client, offline-queue, export, query-persister
│           ├── routes/           # index.tsx (mapa de rutas con lazy-loading)
│           ├── store/            # auth.store (Zustand)
│           └── types/            # tipos de dominio del front
├── packages/
│   └── shared/                   # enums + tipos + COUNTRIES (consumido por api y web)
├── docker/                       # docker-compose dev + stack de monitoreo
├── k8s/                          # Manifiestos de REFERENCIA (no es el deploy real)
├── scripts/                      # deploy.sh, backup.sh, rotate-secrets.sh, Caddyfile
├── uploads/                      # fotos/firmas de peritajes (PII, servidas vía API)
├── ecosystem.config.cjs          # Configuración PM2 (api + web)
├── serve-web.js                  # Servidor estático del build web (SPA + proxy)
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── package.json                  # Scripts root del monorepo
```

### Scripts root (`package.json`)

| Script | Acción |
|--------|--------|
| `pnpm dev` | Levanta todas las apps en paralelo (`--filter './apps/*' dev`) |
| `pnpm build` | Compila primero `packages/*`, luego `apps/*` |
| `pnpm lint` | ESLint recursivo |
| `pnpm type-check` | `tsc --noEmit` recursivo |
| `pnpm test` | Tests recursivos |
| `pnpm format` | Prettier sobre todo el repo |

`pnpm.overrides` fuerza `multer >= 2.1.0` y `lodash >= 4.17.21` (parches de seguridad).

---

## 4. Configuración y variables de entorno

El boot **valida el entorno** (`src/config/env.validation.ts`) y **falla rápido** si faltan
secretos, son cortos (< 32 chars) o los dos secretos JWT son iguales. El `.env` vive en la
raíz del repo (`envFilePath: '../../.env'`).

| Variable | Descripción |
|----------|-------------|
| `DATABASE_URL` | Cadena de conexión PostgreSQL |
| `DATABASE_SHADOW_URL` | DB shadow para migraciones de Prisma |
| `REDIS_URL` | Conexión Redis (`ioredis`) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Secretos **distintos** y **≥ 32 chars** (`openssl rand -base64 48`) |
| `JWT_ACCESS_EXPIRES_IN` | Vida del access token (def. `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | Vida del refresh token (def. `7d`) |
| `COOKIE_SECURE` | `true` solo con TLS delante; si no, la cookie de sesión no se setea |
| `FORWARDED_PROTO` | Proto que `serve-web.js` anuncia al backend (`http`/`https`) |
| `METRICS_TOKEN` | Token del scraper de Prometheus; **vacío ⇒ `/metrics` cerrado** |
| `MFA_ENC_KEY` | (Opcional) clave dedicada para cifrar secretos MFA; si falta, se deriva de `JWT_ACCESS_SECRET` |
| `NODE_ENV` | `development` / `production` (Swagger solo fuera de prod) |
| `API_PORT` | Puerto de la API (def. `3000`) |
| `FRONTEND_URL` | Origen permitido por CORS |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Configuración de email (`nodemailer`) |
| `UPLOADS_DIR` | Directorio absoluto de uploads (fotos/firmas); def. `<cwd>/uploads` |

> En `main.ts` se monkey-patchea `BigInt.prototype.toJSON` para serializar los `BigInt`
> (p. ej. `globalPosition` del event store) como string en las respuestas JSON.

---

## 5. Arquitectura transversal (cross-cutting)

### 5.1 Bootstrap (`main.ts`)

- **Helmet** + **cookie-parser** activos globalmente.
- **CORS** restringido a `FRONTEND_URL`, con `credentials: true` (necesario para la cookie de refresh).
- **Versionado por URI** (`/api/v1/...`) y prefijo global `api` (excepto `metrics` y `healthz`).
- **`ValidationPipe` global**: `whitelist`, `forbidNonWhitelisted`, `transform`, conversión implícita.
- **Filtro** `HttpExceptionFilter` y **interceptor** `TransformInterceptor` globales.
- La API hace `listen` solo en **`127.0.0.1`** (loopback): nunca queda expuesta en `0.0.0.0`;
  el acceso externo pasa por el reverse proxy.

### 5.2 Infraestructura común (`src/common/`)

| Archivo | Rol |
|---------|-----|
| `decorators/current-user.decorator.ts` | `@CurrentUser()` — inyecta el usuario del JWT |
| `decorators/public.decorator.ts` | `@Public()` — marca rutas sin auth |
| `decorators/roles.decorator.ts` | `@Roles(...)` — restricción por `UserRole` |
| `guards/roles.guard.ts` | Verifica el rol del usuario contra `@Roles` |
| `filters/http-exception.filter.ts` | Formato uniforme de errores |
| `interceptors/transform.interceptor.ts` | Envuelve respuestas en formato estándar |
| `pagination/paginate.util.ts` | Helper de paginación reutilizable |
| `health/health-check.{controller,module}.ts` | `GET /healthz` — chequea DB + Redis (para probes) |
| `storage/storage.service.ts` | Guarda/lee archivos en filesystem (reemplaza base64 en DB) |
| `storage/data-url.util.ts` | Parseo/validación de data-URLs (con spec) |
| `i18n/tax-id.*` | Validación de identificadores fiscales por país (con spec) |

### 5.3 Config (`src/config/`)

- `env.validation.ts` — validación estricta de variables de entorno al boot.
- `redis.module.ts` — provee el cliente `ioredis` como dependencia inyectable.

### 5.4 Autenticación y multi-tenancy (módulo `auth`)

- **Estrategia JWT** (`strategies/jwt.strategy.ts`) + `JwtAuthGuard` (`guards/jwt-auth.guard.ts`).
- **Payload** (`interfaces/jwt-payload.interface.ts`) incluye el `organizationId` ⇒ cada
  servicio filtra por tenant a partir del usuario autenticado.
- **MFA TOTP** (`mfa.util.ts`): setup/enable/disable, secretos cifrados (clave `MFA_ENC_KEY`).
- **Refresh tokens** persistidos (`RefreshToken`) y entregados como cookie `httpOnly`.
- Hash de contraseñas con **argon2**.

### 5.5 Event sourcing del historial animal (módulo `traceability`)

El corazón del dominio: el historial de cada animal es un **log inmutable de eventos**.

- `event-store.service.ts` — append-only de `AnimalEvent` con `globalPosition` monotónica
  y encadenamiento (hash) para verificación de integridad.
- `apply-animal-event.ts` — reductor puro que proyecta los eventos al estado del animal
  (`AnimalSnapshot`) — con tests (`apply-animal-event.spec.ts`).
- `event-presenter.ts` — formatea eventos para la línea de tiempo del front.
- Correcciones se modelan como nuevos eventos (`EVENT_CORRECTED`), nunca borrando historia.
- Endpoints de **verificación de cadena**, **estado en un instante** (`state-at`),
  **reconciliación** snapshot vs. eventos, y **auditoría**.

### 5.6 Offline-first (frontend)

- `lib/offline-queue.ts` — encola mutaciones cuando no hay red y las reenvía al recuperar conexión.
- `lib/query-persister.ts` + `idb-keyval` — persiste la caché de TanStack Query en IndexedDB.
- `hooks/useOnlineStatus.ts`, `hooks/useOfflineQueue.ts` — estado de conectividad y drenado de cola.
- PWA configurada con `vite-plugin-pwa` (instalable, service worker).

---

## 6. Modelo de datos (Prisma)

El `schema.prisma` (~1.567 líneas) define el dominio completo. Resumen por áreas
(modelos en **negrita**, enums asociados entre paréntesis):

### Núcleo / tenancy
- **Organization**, **OrganizationUser**, **User** (`UserRole`), **RefreshToken**
- **Farm** (`FarmType`)

### Inventario animal y eventos
- **Animal** (`AnimalSex`, `FemaleAnimalStatus`, `MaleAnimalStatus`)
- **AnimalEvent** (`AnimalEventType`, `EventSource`) — log inmutable
- **AnimalSnapshot** — proyección del estado actual
- **AnimalPhoto**

`AnimalEventType` cubre todo el ciclo de vida: `WEIGHT`, `VACCINATION`, `TREATMENT`,
`HEAT`, `INSEMINATION`, `NATURAL_MATING`, `PREGNANCY_DIAGNOSIS`, `BIRTH`, `DRYING`,
`MILK_YIELD`, `CALVING_LACTATION`, `TRANSFER`, `SALE`, `DEATH`, `NOTE`, `ACQUISITION`,
`DISEASE`, `BATCH_CHANGE`, `EVENT_CORRECTED`.

### Notificaciones
- **Notification** (`NotificationType`, `NotificationSeverity`)

### Potreros / pastoreo
- **Paddock** (`PaddockStatus`), **PaddockOccupation**

### Insumos / nutrición
- **Supply** (`SupplyCategory`), **SupplyTransaction** (`SupplyTransactionType`)
- **FeedIngredient**, **MessageLog**

### Mano de obra
- **Worker**, **WorkLog** (`WorkLogKind`), **Task** (`TaskStatus`, `TaskPriority`)

### Finanzas / comercial
- **FinancialMovement** (`FinancialMovementType`)
- **Counterparty** (`CounterpartyKind`)
- **Sale**, **SaleItem** (`SaleType`)
- **MovementGuide** (`MovementGuideStatus`) — guías de movilización (cumplimiento)

### Peritajes (avalúos)
- **PeritajeSchema** (esquemas dinámicos de formulario), **Peritaje** (`PeritajeStatus`)

### Analítica / sociedades
- **FarmKpiSnapshot** — KPIs precalculados por finca
- **Partner**, **ProfitDistribution**, **ProfitDistributionShare** — sociedades y reparto de utilidades

### Producción de leche
- **MilkingSession** (`MilkingShift`, `MilkingMethod`, `MilkingSessionStatus`)
- **MilkYieldRecord**, **Lactation** (`LactationStatus`), **MilkDiscardReason**
- **MilkTank**, **BulkTankReading**, **MilkQualityTest**
- **MilkDailyByAnimal**, **MilkDailyByFarm** — agregados diarios
- **MilkPricingRule** — reglas de precio por calidad

### Lotes (batches)
- **AnimalBatch** (`BatchType`, `BatchStatus`), **BatchMembership**
- **BatchEvent** (`BatchEventType`, `BatchMoveReason`)

### RFID / identificación electrónica
- **RfidTag** (`RfidTagClass`, `RfidTagType`, `RfidTagStatus`, `RfidVendor`, `RfidMountType`)
- **RfidAssignment** (`RfidAssignmentEndReason`)
- **RfidReaderLocation** (`RfidLocationPurpose`), **RfidReaderGroup**, **RfidReader** (`RfidReaderStatus`)
- **RfidReadEvent** (`RfidCaptureMethod`, `RfidReadOutcome`, `RfidOperation`)
- **RfidAlert** (`RfidAlertType`, `RfidAlertSeverity`), **RfidDeviceLog** (`RfidLogLevel`)

### Migraciones (orden cronológico)
1. `0_init`
2. `20260528014600_fase3_compliance_sales`
3. `20260528021247_fase3_peritajes`
4. `20260601120233_milk_production_and_batches`
5. `20260601123854_milk_pricing_rules`
6. `20260601130611_event_sourcing_envelope`
7. `20260601131314_animal_events_immutable`
8. `20260601133912_rfid_module`
9. `20260601140000_hardening_audit`
10. `20260602141500_farm_id_foreign_keys`

> La migración `animal_events_immutable` y `event_sourcing_envelope` introdujeron la
> inmutabilidad y el sobre (envelope) del event store. El deploy usa `prisma migrate deploy`
> (no `migrate dev`) por el drift histórico; las migraciones con SQL crudo se versionan a mano.

---

## 7. Backend — módulos de negocio (`apps/api`)

Cada módulo sigue el patrón NestJS: `*.module.ts` (registro), `*.controller.ts` (rutas
HTTP), `*.service.ts` (lógica), `dto/` (validación de entrada). Todas las rutas cuelgan de
`/api/v1` salvo indicación contraria. A continuación, **cada uno de los 28 módulos**.

---

### 7.1 `auth` — Autenticación, MFA, sesiones
**Base:** `/api/v1/auth`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/register` | Registro de organización + usuario owner |
| POST | `/login` | Login (devuelve access token + setea cookie refresh) |
| GET | `/mfa/status` | Estado del MFA del usuario |
| POST | `/mfa/setup` | Genera secreto/QR TOTP |
| POST | `/mfa/enable` | Activa MFA validando código |
| POST | `/mfa/disable` | Desactiva MFA |
| POST | `/refresh` | Renueva el access token usando la cookie de refresh |
| POST | `/logout` | Revoca el refresh token y limpia la cookie |

Componentes: `strategies/jwt.strategy.ts`, `guards/jwt-auth.guard.ts`,
`interfaces/jwt-payload.interface.ts`, `mfa.util.ts`, DTOs `login`/`register`.
Tiene tests (`auth.service.spec.ts`).

---

### 7.2 `organizations` — Tenancy
**Base:** `/api/v1/organizations`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/` | Crear organización |
| GET | `/` | Listar organizaciones del usuario |
| GET | `/:id` | Detalle de organización |

Raíz del modelo multi-tenant; cada `User` pertenece a una org vía `OrganizationUser` con rol.

---

### 7.3 `farms` — Fincas
**Base:** `/api/v1/organizations/:orgId/farms`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/` | Crear finca |
| GET | `/` | Listar fincas de la organización |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Actualizar |

Tipos de finca: `DUAL_PURPOSE`, `BEEF`, `DAIRY`. Es el contenedor de animales, potreros, etc.

---

### 7.4 `animals` — Inventario animal
**Base:** `/api/v1/farms/:farmId/animals`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/` | Alta de animal |
| GET | `/` | Listado (paginado/filtrado) |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Actualizar |
| DELETE | `/:id` | Baja |

Núcleo del dominio. Estados diferenciados por sexo (`FemaleAnimalStatus` /
`MaleAnimalStatus`). El historial real se gobierna por `traceability` (event sourcing).

---

### 7.5 `traceability` — Event sourcing / auditoría
**Base:** `/api/v1/traceability`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/events` | Registrar un evento animal (append-only) |
| GET | `/animals/:animalId/timeline` | Línea de tiempo completa |
| GET | `/animals/:animalId/clinical-history` | Historia clínica derivada |
| GET | `/animals/:animalId/state-at` | Estado del animal en un instante dado |
| GET | `/animals/:animalId/verify-chain` | Verifica integridad de la cadena de eventos |
| POST | `/animals/:animalId/snapshot` | Materializa un snapshot |
| GET | `/animals/:animalId/reconcile` | Reconcilia snapshot vs. eventos |
| POST | `/events/:eventId/correct` | Corrige un evento (genera `EVENT_CORRECTED`) |
| GET | `/audit` | Auditoría general |

Internos: `event-store.service.ts`, `apply-animal-event.ts` (+ spec), `event-presenter.ts`.

---

### 7.6 `health` — Salud (vacunaciones y tratamientos)
**Base:** `/api/v1/health`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/vaccinations` | Registrar vacunación |
| POST | `/treatments` | Registrar tratamiento |
| GET | `/animals/:animalId/history` | Historial sanitario del animal |
| GET | `/withhold-alerts` | Alertas de período de retiro (carne/leche tras medicación) |

---

### 7.7 `weights` — Pesajes y ganancia de peso
**Base:** `/api/v1/weights`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/` | Registrar pesaje |
| GET | `/animals/:animalId/history` | Historial de pesos |
| GET | `/farms/:farmId/gmd-summary` | Resumen de **GMD** (ganancia media diaria) por finca |

---

### 7.8 `reproduction` — Reproducción
**Base:** `/api/v1/reproduction`

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/events` | Registrar evento reproductivo (celo, IA, monta, dx preñez, parto…) |
| GET | `/animals/:animalId/history` | Historial reproductivo |
| GET | `/farms/:farmId/kpis` | KPIs reproductivos (intervalos, tasas) |

---

### 7.9 `genealogy` — Genealogía y consanguinidad
**Base:** `/api/v1/genealogy`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/animals/:animalId/pedigree` | Árbol genealógico (pedigrí) |
| GET | `/animals/:animalId/inbreeding` | Coeficiente de consanguinidad |

Frontend con componentes dedicados en `components/genealogy/`.

---

### 7.10 `milk` — Producción de leche (módulo extenso)
**Base:** `/api/v1/milk`

Servicios: `milk.service.ts`, `lactation.service.ts`, `pricing.service.ts`,
`quality.service.ts`, `milk-snapshot.service.ts`.
Librería: `lib/lactation-curve.ts` (curva de lactancia + forecast, con spec) y
`lib/quality-pricing.ts` (precio por calidad, con spec).

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/sessions` | Abrir sesión de ordeño |
| POST | `/sessions/:id/records` | Cargar registros de producción individual |
| POST | `/sessions/:id/close` | Cerrar sesión |
| GET | `/sessions/:id` | Detalle de sesión |
| GET | `/farms/:farmId/sessions` | Sesiones por finca |
| GET | `/animals/:animalId/history` | Historial de producción del animal |
| GET | `/animals/:animalId/lactations` | Lactancias del animal |
| GET | `/farms/:farmId/production` | Producción agregada por finca |
| GET | `/farms/:farmId/by-milker` | Producción por ordeñador |
| GET | `/farms/:farmId/by-batch` | Producción por lote |
| GET | `/farms/:farmId/tank` | Estado del tanque |
| GET | `/farms/:farmId/lactation-status` | Estado de lactancias |
| POST | `/lactations` | Crear lactancia |
| POST | `/animals/:animalId/dry-off` | Secado (drying) |
| GET | `/lactations/:id/curve` | Curva de lactancia |
| GET | `/lactations/:id/forecast` | Proyección de producción |
| POST | `/lactations/:id/recompute` | Recalcular |
| POST | `/quality/tank` | Registrar lectura de calidad del tanque |
| POST | `/quality/tests` | Registrar test de calidad |
| POST | `/quality/settle` | Liquidación por calidad |
| GET / PUT | `/pricing-rules` | Consultar/definir reglas de precio |
| GET | `/farms/:farmId/kpis` | KPIs de leche |
| POST | `/snapshot/run` | Ejecutar agregación de snapshots diarios |
| GET | `/farms/:farmId/quality/trend` | Tendencia de calidad |

---

### 7.11 `nutrition` — Nutrición y balanceo de raciones
**Base:** `/api/v1/nutrition`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/requirements` | Requerimientos nutricionales (por categoría animal) |
| GET | `/ingredients` | Catálogo de ingredientes |
| POST | `/ingredients` | Crear ingrediente |
| PATCH | `/ingredients/:id` | Editar |
| DELETE | `/ingredients/:id` | Eliminar |
| POST | `/balance` | **Balanceo de ración** (optimización lineal de costo) |

Internos: `ration-balancer.ts` (usa `javascript-lp-solver`) y `requirements.ts` (tablas de requerimientos).

---

### 7.12 `paddocks` — Potreros y ocupaciones (pastoreo)
**Base:** `/api/v1/farms/:farmId/paddocks`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar potreros |
| GET | `/summary` | Resumen (estado/ocupación) |
| POST | `/` | Crear potrero |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Actualizar |
| PATCH | `/:id/available` | Marcar disponible |
| DELETE | `/:id` | Eliminar |
| POST | `/occupations` | Iniciar ocupación (rotación de pastoreo) |
| PATCH | `/occupations/:id/end` | Finalizar ocupación |

Geometría de potreros gestionada por el módulo `geo`.

---

### 7.13 `geo` — Geolocalización y clima
**Base:** `/api/v1/geo`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/farms/:farmId/map` | Datos para el mapa de la finca |
| PUT | `/farms/:farmId/location` | Fijar ubicación de la finca |
| PUT | `/paddocks/:paddockId/geometry` | Dibujar/editar polígono del potrero |
| DELETE | `/paddocks/:paddockId/geometry` | Borrar geometría |
| GET | `/farms/:farmId/weather` | Clima de la finca |

Frontend: página `map/` con Leaflet.

---

### 7.14 `supplies` — Insumos e inventario
**Base:** `/api/v1/supplies`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar insumos |
| GET | `/summary` | Resumen de inventario (stock, valor) |
| POST | `/` | Crear insumo |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Editar |
| DELETE | `/:id` | Eliminar |
| POST | `/transactions` | Movimiento de inventario (entrada/salida/ajuste) |

Categorías (`SupplyCategory`) y tipos de transacción (`SupplyTransactionType`).

---

### 7.15 `workforce` — Mano de obra, jornales y tareas
**Base:** `/api/v1` (rutas sin prefijo de recurso)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/workers` | Listar trabajadores |
| POST | `/workers` | Crear |
| PATCH | `/workers/:id` | Editar |
| DELETE | `/workers/:id` | Eliminar |
| GET | `/work-logs` | Registros de jornal |
| POST | `/work-logs` | Registrar jornal |
| GET | `/work-logs/payroll/:year/:month` | Nómina mensual |
| GET | `/farms/:farmId/tasks` | Tareas de la finca |
| POST | `/farms/:farmId/tasks` | Crear tarea |
| PATCH | `/tasks/:id` | Actualizar tarea |
| DELETE | `/tasks/:id` | Eliminar |

Estados/prioridades de tarea: `TaskStatus`, `TaskPriority`; tipo de jornal: `WorkLogKind`.
Frontend: páginas `workers/` y `tasks/` (esta última con tablero drag & drop vía `@dnd-kit`).

---

### 7.16 `finance` — Finanzas
**Base:** `/api/v1/finance`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/movements` | Listar movimientos (ingresos/egresos) |
| POST | `/movements` | Crear movimiento |
| PATCH | `/movements/:id` | Editar |
| DELETE | `/movements/:id` | Eliminar |
| GET | `/cashflow/:year` | Flujo de caja anual |
| GET | `/categories/summary` | Resumen por categoría |

Tipos: `FinancialMovementType`.

---

### 7.17 `counterparties` — Terceros (clientes/proveedores)
**Base:** `/api/v1/counterparties`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar |
| POST | `/` | Crear |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Editar |
| DELETE | `/:id` | Eliminar |

Clasificación por `CounterpartyKind`. Validación de identificador fiscal por país (`common/i18n/tax-id`).

---

### 7.18 `sales` — Ventas
**Base:** `/api/v1/sales`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar ventas |
| GET | `/profitability` | Análisis de rentabilidad |
| POST | `/` | Registrar venta (con ítems) |
| GET | `/:id` | Detalle |
| DELETE | `/:id` | Anular |

Tipos de venta `SaleType`; ventas con `SaleItem`. Tiene tests (`sales.service.spec.ts`).

---

### 7.19 `compliance` — Cumplimiento normativo (SINIGAN / guías)
**Base:** `/api/v1/compliance`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/sinigan` | Reporte SINIGAN (sistema de identificación nacional) |
| GET | `/vaccination-report` | Reporte de vacunación oficial |
| GET | `/movement-guides` | Listar guías de movilización |
| GET | `/movement-guides/next-number` | Siguiente número correlativo |
| POST | `/movement-guides` | Emitir guía |
| GET | `/movement-guides/:id` | Detalle de guía |

Estados de guía: `MovementGuideStatus`.

---

### 7.20 `peritajes` — Peritajes / avalúos de semovientes
**Base:** `/api/v1/peritajes`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/schemas` | Esquemas de formulario disponibles |
| POST | `/schemas` | Crear esquema dinámico |
| GET | `/schemas/:id` | Detalle de esquema |
| PATCH | `/schemas/:id` | Editar esquema |
| GET | `/` | Listar peritajes |
| GET | `/next-number` | Siguiente correlativo |
| POST | `/` | Crear peritaje |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Editar |
| DELETE | `/:id` | Eliminar |
| GET | `/:id/files/:kind/:filename` | **Descarga aislada por tenant** de fotos/firmas (PII) |

> **Seguridad PII:** los archivos ya **no se sirven como estáticos** bajo `/uploads`. Se
> entregan por este endpoint autenticado y aislado por organización (`FileAccessGuard` en
> `guards/`), evitando que un usuario lea archivos de otra organización conociendo el path.
> Esquemas dinámicos permiten formularios de avalúo configurables. Frontend con
> componentes propios en `components/peritajes/`.

---

### 7.21 `analytics` — Analítica y KPIs
**Base:** `/api/v1/analytics`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/dashboard` | KPIs para el dashboard principal |
| GET | `/trend` | Tendencias temporales |
| GET | `/reproductive` | Indicadores reproductivos |
| GET | `/productive` | Indicadores productivos |
| GET | `/comparison` | Comparativas (entre fincas/periodos) |
| POST | `/recompute` | Forzar recálculo de KPIs |

Se apoya en `FarmKpiSnapshot` (KPIs precalculados). Tiene tests (`analytics.service.spec.ts`).

---

### 7.22 `partners` — Sociedades y reparto de utilidades
**Base:** `/api/v1/partners`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar socios |
| POST | `/` | Crear socio |
| PATCH | `/:id` | Editar |
| DELETE | `/:id` | Eliminar |
| GET | `/distributions/all` | Listar distribuciones de utilidades |
| POST | `/distributions` | Crear distribución |
| DELETE | `/distributions/:id` | Eliminar |

Modelos `Partner`, `ProfitDistribution`, `ProfitDistributionShare` (participación por socio).

---

### 7.23 `notifications` — Notificaciones y alertas
**Base:** `/api/v1/notifications`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/` | Listar notificaciones |
| PATCH | `/:id/read` | Marcar como leída |
| PATCH | `/read-all` | Marcar todas |
| POST | `/recompute` | Regenerar alertas |

Generadores: `alerts.generator.ts` (alertas generales) y `milk-batch-alerts.generator.ts`
(alertas de leche/lotes). Severidades en `NotificationSeverity`, tipos en `NotificationType`.

---

### 7.24 `messaging` — Mensajería saliente (SMS/WhatsApp/Email log)
**Base:** `/api/v1/messaging`

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/status` | Estado del proveedor de mensajería |
| GET | `/logs` | Histórico de mensajes (`MessageLog`) |
| POST | `/send` | Enviar mensaje |

Integra **Twilio**. Complementado por el módulo `email` (nodemailer).

---

### 7.25 `email` — Envío de correos
Sin controlador HTTP: provee `EmailService` (basado en `nodemailer`/SMTP) consumido por
otros módulos (p. ej. notificaciones, auth). Config vía `SMTP_*`.

---

### 7.26 `batches` — Lotes de animales
**Base:** `/api/v1/batches`

Servicios: `batches.service.ts`, `batch-operations.service.ts`, `batch-metrics.service.ts`.

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/` | Crear lote |
| GET | `/` | Listar lotes |
| GET | `/farms/:farmId/dashboard` | Dashboard de lotes por finca |
| GET | `/:id` | Detalle |
| PATCH | `/:id` | Editar |
| POST | `/:id/close` | Cerrar lote |
| GET | `/:id/history` | Historial de eventos del lote |
| GET | `/:id/metrics` | Métricas del lote |
| POST | `/:id/intake` | Ingreso de animales al lote |
| POST | `/:id/transfer` | Transferir animales |
| POST | `/:id/remove` | Retirar animales |
| POST | `/:id/split` | Dividir lote |
| POST | `/merge` | Fusionar lotes |
| POST | `/:id/weighing` | Pesaje grupal |
| POST | `/:id/vaccination` | Vacunación grupal |
| POST | `/:id/status-change` | Cambio de estado |
| POST | `/:id/move-paddock` | Mover lote de potrero |

Tipos/estados: `BatchType`, `BatchStatus`, `BatchEventType`, `BatchMoveReason`.

---

### 7.27 `rfid` — Identificación electrónica (módulo extenso)
**Base:** `/api/v1/rfid`

Arquitectura por servicios especializados (`services/`):
`rfid-resolver.service.ts`, `rfid-ingest.service.ts`, `rfid-assignment.service.ts`,
`rfid-reader.service.ts`, `rfid-alert.service.ts`, `rfid-analytics.service.ts`.
Adaptadores de vendedor (`adapters/reader-adapter.interface.ts`, `vendor-adapters.ts`),
job programado (`jobs/rfid-heartbeat.job.ts`) y utilidades EPC (`lib/epc.ts` + spec).

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/resolve` | Resolver tag → animal |
| POST | `/reads` | Ingerir una lectura |
| POST | `/reads/batch` | Ingerir lecturas en lote |
| POST | `/tags/assign` | Asignar tag a animal |
| POST | `/tags/:tagId/remove` | Retirar tag |
| POST | `/tags/:tagId/replace` | Reemplazar tag |
| GET | `/animals/:animalId/tags` | Tags de un animal |
| POST | `/readers` | Registrar lector |
| GET | `/readers` | Listar lectores |
| POST | `/locations` | Crear ubicación de lector |
| POST | `/readers/:readerId/heartbeat` | Heartbeat del lector |
| POST | `/webhooks/:vendor/:readerId` | **Webhook** de ingesta por vendedor |
| GET | `/alerts` | Alertas RFID |
| GET | `/analytics/summary` | Resumen analítico |
| GET | `/analytics/reads-per-day` | Lecturas por día |
| GET | `/analytics/reads-per-reader` | Lecturas por lector |
| GET | `/analytics/most-detected` | Animales más detectados |
| GET | `/analytics/missing-animals` | Animales no detectados (posibles faltantes) |

Frontend: páginas `rfid/` (scan con `useHidScanner` para lectores HID, y dashboard).

---

### 7.28 `metrics` — Métricas Prometheus
**Base:** `/metrics` (sin prefijo `api`, version-neutral)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/metrics` | Exposición Prometheus (protegida por `MetricsTokenGuard`) |

Componentes: `metrics.service.ts` (registro `prom-client`), `metrics.interceptor.ts`
(instrumenta requests), `metrics-token.guard.ts` (exige `METRICS_TOKEN`; si está vacío el
endpoint queda cerrado).

> Adicional al módulo: `common/health` expone `GET /healthz` (chequea DB + Redis) para los
> liveness/readiness probes.

---

## 8. Frontend (`apps/web`)

SPA React + Vite, **PWA offline-first**. Estructura por capas:

### 8.1 Páginas (`src/pages/`)
26 áreas, una por módulo de negocio: `dashboard`, `analytics`, `animals`, `health`,
`reproduction`, `weights`, `milk`, `nutrition`, `paddocks`, `map`, `supplies`, `workers`,
`tasks`, `finance`, `counterparties`, `sales`, `compliance`, `peritajes`, `partners`,
`batches`, `rfid`, `farms`, `traceability`, `onboarding`, `settings`, `auth`.

### 8.2 Routing (`src/routes/index.tsx`)
- **Lazy-loading** de cada página con `React.lazy` + `Suspense`.
- Rutas protegidas envueltas en un Outlet con guard de sesión.
- Páginas destacadas: Dashboard, Analytics, Health, Reproduction, Finance, Compliance,
  Peritajes (+ detalle), Partners, Farm Map, Security (MFA), Milk Production, Animal Timeline,
  RFID Scan / Dashboard, Weights.

### 8.3 Hooks de datos (`src/hooks/`)
Un hook por módulo, todos sobre **TanStack Query**: `useAnimals`, `useHealth`,
`useReproduction`, `useWeights`, `useMilk`, `useNutrition`, `usePaddocks`, `useGeo`,
`useSupplies`, `useWorkforce`, `useFinance`, `useCounterparties`, `useSales`,
`useCompliance`, `usePeritajes`, `usePartners`, `useBatches`, `useRfid`, `useAnalytics`,
`useGenealogy`, `useTraceability`, `useNotifications`, `useFarms`, `useOrganizations`.

Hooks de infraestructura:
- `useOnlineStatus` / `useOfflineQueue` — conectividad y drenado de cola offline.
- `useMfa` — flujo MFA.
- `useCountry` — selección de país (formatos fiscales, etc.).
- `useHidScanner` — captura de lectores RFID/HID por teclado.

### 8.4 Librerías cliente (`src/lib/`)
| Archivo | Rol |
|---------|-----|
| `api-client.ts` | Cliente axios; inyecta `Bearer`, refresca token automáticamente al 401 |
| `offline-queue.ts` | Cola de mutaciones para trabajar sin red |
| `query-persister.ts` | Persiste caché de TanStack Query en IndexedDB (`idb-keyval`) |
| `export.ts` | Exportación de datos (CSV/descargas) |
| `dates.ts` | Utilidades de fechas |
| `utils.ts` | Helpers generales (`cn`, etc.) |

### 8.5 Componentes (`src/components/`)
- `ui/` — **design system** sobre Radix + CVA: `button`, `input`, `card`, `badge`,
  `dropdown-menu`, `separator`, `switch`/`tooltip`, `stat-card`, `empty-state`,
  `error-state`, `page` (layout de página).
- `layout/` — shell de la app (sidebar, header).
- `auth/` — guards/formularios de sesión.
- `theme/` — tema claro/oscuro.
- `pwa/` — prompt de instalación / actualización del service worker.
- `genealogy/`, `peritajes/` — componentes específicos de esos dominios.

### 8.6 Estado (`src/store/`)
- `auth.store.ts` — Zustand: usuario, tokens, organización activa, acciones de login/logout.

---

## 9. Paquete compartido (`packages/shared`)

Consumido por API y Web (`workspace:*`). Compila a `dist/` con `tsc`.

```
src/
├── index.ts            # re-exporta enums, types y countries
├── countries.ts        # catálogo COUNTRIES (Colombia, Ecuador, Perú, México…)
├── enums/
│   ├── animal.enums.ts  # sexo, estados, tipos de evento
│   ├── farm.enums.ts    # tipo de finca
│   ├── user.enums.ts    # roles
│   ├── milk.enums.ts    # turnos, métodos, estados de lactancia
│   ├── batch.enums.ts   # tipos/estados de lote
│   └── rfid.enums.ts    # clases/tipos/estados de tags y lectores
└── types/
    ├── api.types.ts        # contratos de respuesta API
    └── pagination.types.ts # tipos de paginación
```

Centralizar enums/tipos garantiza que backend y frontend hablen el mismo lenguaje de dominio.

---

## 10. Despliegue y operaciones

### 10.1 Producción: PM2 nativo (sin Docker)

Definido en `ecosystem.config.cjs`:

| Proceso | Detalle |
|---------|---------|
| `agrotech-api` | `dist/main.js`, `NODE_ENV=production`, puerto `3000`, `max_memory_restart: 512M` |
| `agrotech-web` | `serve-web.js`, puerto `4173`, host `0.0.0.0`, `max_memory_restart: 256M` |

`serve-web.js` sirve el build estático de la SPA (con fallback SPA) y reenvía `/api` al
backend en loopback, anunciando `X-Forwarded-Proto` según `FORWARDED_PROTO`.

### 10.2 Script de despliegue (`scripts/deploy.sh`)

Idempotente, 6 pasos:
1. `pnpm install --frozen-lockfile`
2. `prisma generate` + `prisma migrate deploy` (solo migraciones pendientes; no `migrate dev`)
3. Build API
4. Build Web
5. `pm2 reload ecosystem.config.cjs --update-env`
6. Healthcheck

Otros scripts: `backup.sh` (respaldos), `rotate-secrets.sh` (rotación de secretos),
`Caddyfile` (config de reverse proxy/TLS de referencia).

### 10.3 Docker — solo desarrollo

`docker/docker-compose.dev.yml` levanta el entorno local: **PostgreSQL, Redis, MinIO,
mailpit**. `docker/postgres/init.sql` inicializa la DB. **No es para producción.**

### 10.4 Kubernetes — referencia, NO el deploy real

`k8s/agrotech.yaml` + `k8s/README.md` son una **referencia arquitectónica**. No aplicar tal
cual: faltan imágenes en registry, nombres de variables incorrectos (`JWT_SECRET` vs.
`JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`), secretos placeholder, probes apuntando a
`/metrics` en vez de `/healthz`, y falta de TLS/volúmenes persistentes para uploads.

---

## 11. Observabilidad y monitoreo

`docker/monitoring/docker-compose.monitoring.yml` define el stack:

- **Prometheus** (`prometheus.yml`) — scrapea `/metrics` (requiere `METRICS_TOKEN`).
- **Grafana** (`grafana/provisioning/datasources/datasources.yml`) — dashboards.
- **Loki** (`loki-config.yml`) + **Promtail** (`promtail-config.yml`) — agregación de logs.

Instrumentación de la app:
- `prom-client` en el módulo `metrics` + `metrics.interceptor.ts` (latencia/conteo de requests).
- `GET /healthz` (DB + Redis) para probes.
- Ver `docker/monitoring/README.md` para puesta en marcha.

---

## 12. Flujo de desarrollo y comandos

### Arranque local
```bash
# 1. Servicios de soporte (Postgres, Redis, MinIO, mailpit)
docker compose -f docker/docker-compose.dev.yml up -d

# 2. Dependencias + variables
pnpm install
cp .env.example .env   # editar secretos JWT (>=32 chars, distintos)

# 3. Base de datos
pnpm --filter @agrotech/api db:generate
pnpm --filter @agrotech/api db:migrate
pnpm --filter @agrotech/api db:seed   # opcional

# 4. Desarrollo (API + Web en paralelo)
pnpm dev
```

### Comandos de la API (`apps/api`)
| Script | Acción |
|--------|--------|
| `dev` | `nest start --watch` |
| `build` | `nest build` |
| `start` | `node dist/main` |
| `db:migrate` | `prisma migrate dev` |
| `db:migrate:deploy` | `prisma migrate deploy` (prod) |
| `db:generate` | `prisma generate` |
| `db:seed` | Semilla de datos (`prisma/seed.ts`) |
| `db:studio` | Prisma Studio |
| `test` | Jest |

### Comandos de la Web (`apps/web`)
| Script | Acción |
|--------|--------|
| `dev` | `vite` (puerto 5173) |
| `build` | `tsc -b && vite build` |
| `preview` | `vite preview` |

### URLs útiles (dev)
- API: `http://localhost:3000/api`
- Swagger: `http://localhost:3000/api/docs` (solo si `NODE_ENV != production`)
- Web: `http://localhost:5173`

---

## 13. Testing

Tests unitarios con **Jest** (`ts-jest`) en el backend. Specs existentes:
- `auth.service.spec.ts`
- `sales.service.spec.ts`
- `analytics.service.spec.ts`
- `traceability/apply-animal-event.spec.ts` (reductor de eventos)
- `milk/lib/lactation-curve.spec.ts`, `milk/lib/quality-pricing.spec.ts`
- `rfid/lib/epc.spec.ts`
- `common/storage/data-url.util.spec.ts`, `common/i18n/tax-id.spec.ts`

Ejecutar: `pnpm test` (root, recursivo) o `pnpm --filter @agrotech/api test`.
La cobertura se concentra en la **lógica pura crítica** (event sourcing, curvas de
lactancia, pricing, EPC RFID, validación fiscal) — el enfoque correcto para tests unitarios.

---

## 14. Seguridad — notas clave

- **API en loopback** (`127.0.0.1`): nunca expuesta en `0.0.0.0`; el acceso pasa por proxy.
- **Validación de entorno al boot**: secretos JWT obligatorios, ≥ 32 chars y distintos.
- **JWT access (header) + refresh (cookie httpOnly)**; `COOKIE_SECURE` exige TLS.
- **MFA TOTP** con secretos cifrados (`MFA_ENC_KEY`).
- **Rate limiting global** (`ThrottlerGuard`, 100 req/60s) anti brute-force.
- **Helmet** para cabeceras de seguridad; **CORS** restringido a `FRONTEND_URL`.
- **Aislamiento por tenant** en cada query (`organizationId` del JWT).
- **Archivos PII** (fotos/firmas de peritajes) servidos solo por endpoint autenticado y
  aislado por organización (`FileAccessGuard`), **no como estáticos**.
- **`/metrics` cerrado** salvo `METRICS_TOKEN` configurado.
- **Event store inmutable** con verificación de cadena para auditoría no repudiable.
- `pnpm.overrides` fuerza versiones parcheadas de `multer` y `lodash`.

---

> **Mantenimiento de este documento:** al añadir un módulo nuevo, registrar (1) su entrada en
> `app.module.ts`, (2) su sección en §7 con la tabla de endpoints, (3) su modelo en §6 si
> toca el schema, y (4) su hook/página en §8 si tiene frontend.
