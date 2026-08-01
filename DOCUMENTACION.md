# AgriTech ERP — Documentación del proyecto

> ERP de gestión ganadera (bovinos doble propósito / carne / leche) pensado para el
> mercado andino (Colombia, Ecuador, Perú, México). Monorepo TypeScript con API NestJS
> y web React, multi-tenant, con soporte offline (PWA) para uso en campo.

---

## 1. Vista general

| Capa | Tecnología |
|------|------------|
| Monorepo | pnpm 9 workspaces (`apps/*`, `packages/*`) |
| Backend (`apps/api`) | NestJS + Prisma ORM + PostgreSQL + Redis |
| Frontend (`apps/web`) | Vite + React + React Router + TanStack Query + Zustand + Tailwind |
| Código compartido (`packages/shared`) | enums, tipos y catálogo de países |
| Despliegue | PM2 (sin Docker en prod): API `:3000`, Web `:4173` en `89.117.146.226` |
| Auth | JWT access (header) + refresh token (cookie httpOnly), MFA TOTP opcional |
| Multi-tenancy | `organizationId` resuelto desde el JWT, filtrado en cada query |

### Estructura de carpetas

```
agrotech/
├── apps/
│   ├── api/          # Backend NestJS
│   │   ├── prisma/   # schema.prisma (modelo de dominio completo)
│   │   └── src/
│   │       ├── common/    # guards, decorators, filtros, storage, i18n
│   │       ├── config/    # Redis
│   │       └── modules/   # 27 módulos de negocio
│   └── web/          # Frontend React
│       └── src/
│           ├── pages/       # 26 páginas (una por módulo)
│           ├── hooks/       # 1 hook de datos por módulo (TanStack Query)
│           ├── components/  # ui/ (design-system), layout, peritajes, genealogy...
│           ├── lib/         # api-client, offline-queue, export, query-persister
│           └── store/       # auth.store (Zustand)
├── packages/shared/  # enums + tipos + COUNTRIES
├── ecosystem.config.cjs   # PM2
├── serve-web.js           # servidor estático del build web
├── docker/, k8s/          # manifiestos (referencia, no usados en prod actual)
└── uploads/peritajes/     # archivos servidos como estáticos
```

---

## 2. Conceptos transversales

### Multi-tenancy (organizaciones)
Todo dato pertenece a una **Organization** (la empresa/finca cliente). El `organizationId`
viaja dentro del JWT (`JwtPayload`) y cada servicio lo recibe vía el decorador
`@CurrentUser()` y lo aplica como filtro en Prisma. No hay header `x-organization`: el
tenant es el que está firmado en el token. Una organización agrupa varias **Farms** (fincas).

### Autenticación y roles
- **Access token** JWT corto, extraído del header `Authorization: Bearer`. Se guarda en
  memoria en el frontend (no en localStorage).
- **Refresh token** en cookie `httpOnly`; el `api-client` lo usa para renovar
  automáticamente ante un `401` (con cola de requests en vuelo).
- **MFA TOTP** opcional por usuario (`mfa/setup`, `mfa/enable`, `mfa/disable`).
- **Roles** (`UserRole`): `OWNER`, `VETERINARIAN`, `FOREMAN`, `WORKER`, `ACCOUNTANT`,
  `READ_ONLY`. Se aplican con `@Roles(...)` + `RolesGuard`.

### Offline-first (PWA)
El frontend encola escrituras (`offline-queue.ts` sobre IndexedDB) cuando no hay
conexión y las reenvía al recuperarla, con reintentos e invalidación de queries.
Las lecturas se persisten con `query-persister`. El modelo `AnimalEvent` es
*append-only* y sirve de base para el sync de eventos del ganado.

### Convenciones de la API
- Prefijo global `/api`, versionado por URI → casi todo cuelga de **`/api/v1/...`**.
- Excepción: `/metrics` (Prometheus) es *version-neutral* y sin prefijo.
- Respuestas envueltas por `TransformInterceptor` (`{ data: ... }`) y errores
  normalizados por `HttpExceptionFilter`.
- `ValidationPipe` global con whitelist estricta (DTOs con `class-validator`).
- Seguridad: `helmet`, CORS restringido a `FRONTEND_URL`, throttling 100 req/min.
- Swagger disponible fuera de producción.

### Localización (i18n fiscal)
`packages/shared/countries.ts` define `COUNTRIES` (CO/EC/PE/MX): moneda, locale,
etiqueta y ejemplo de documento tributario (NIT/RUC/RFC), autoridad sanitaria
(ICA/AGROCALIDAD/SENASA/SENASICA) y autoridad tributaria. La UI no se traduce
(todos hispanohablantes); lo que cambia es moneda, formato y validación del documento.

---

## 3. Modelo de dominio (Prisma / PostgreSQL)

Entidades principales agrupadas por área (`apps/api/prisma/schema.prisma`):

- **Multi-tenancy:** `Organization`, `OrganizationUser` (rol por org), `User`, `RefreshToken`.
- **Fincas y ganado:** `Farm`, `Animal` (con sexo, estado reproductivo macho/hembra,
  padres `sire`/`dam`, pesos, periodos de retiro leche/carne), `AnimalEvent`
  (append-only, payload JSON por tipo), `AnimalPhoto`.
- **Potreros:** `Paddock` (geometría GeoJSON, área/centroide calculados en JS),
  `PaddockOccupation` (ocupaciones/rotación).
- **Insumos y nutrición:** `Supply`, `SupplyTransaction` (entradas/salidas),
  `FeedIngredient` (composición nutricional para balanceo de raciones).
- **Personal:** `Worker`, `WorkLog` (horas regular/extra/festivo), `Task` (kanban).
- **Finanzas:** `FinancialMovement` (ingreso/egreso por centro de costo),
  `Counterparty` (clientes/proveedores), `Sale` + `SaleItem` (leche/ganado/canal).
- **Cumplimiento:** `MovementGuide` (GSMI — guía de movilización sanitaria).
- **Peritajes:** `PeritajeSchema` (formularios dinámicos por secciones JSON),
  `Peritaje` (respuestas flat, fotos, firma, estados DRAFT→COMPLETED→SIGNED).
- **BI / socios:** `FarmKpiSnapshot` (KPIs recalculados por job nocturno),
  `Partner`, `ProfitDistribution` + `ProfitDistributionShare`.
- **Mensajería:** `MessageLog` (WhatsApp/SMS, hoy en modo STUB).
- **Notificaciones:** `Notification` (con `dedupeKey`, severidad, tipos de alerta).

---

## 4. Módulos del backend (`apps/api/src/modules`)

> Cada módulo es un módulo NestJS con su controller + service + DTOs. Las rutas
> mostradas asumen el prefijo `/api/v1`.

### Infraestructura / soporte
| Módulo | Para qué sirve |
|--------|----------------|
| **auth** | Registro, login, refresh, logout y MFA TOTP. Emite JWT (access + refresh cookie). `POST /auth/{register,login,refresh,logout}`, `GET/POST /auth/mfa/...`. |
| **organizations** | Alta y consulta de organizaciones (tenants). `POST/GET /organizations`, `GET /organizations/:id`. |
| **email** | Envío de correo vía SMTP (nodemailer). Servicio inyectado por otros módulos (p.ej. alertas). |
| **storage** (common) | Guarda archivos subidos en filesystem (`uploads/`), servidos como estáticos. Migración desde base64. |
| **messaging** | Canal WhatsApp/SMS. Hoy **stub** (registra en `MessageLog`). `GET /messaging/status`, `GET /messaging/logs`, `POST /messaging/send`. |
| **notifications** | Bandeja de alertas in-app + generador diario (`alerts.generator`, cron 06:00): vacunas vencidas, fin de carencias, diagnósticos de preñez, partos esperados, stock bajo, insumos por vencer, sobrepastoreo, tareas vencidas. `GET /notifications`, `PATCH /:id/read`, `PATCH /read-all`, `POST /recompute`. |
| **health** (módulo NestJS de salud del sistema) | Healthcheck del servicio. *(Ojo: distinto del módulo de sanidad animal — ver abajo.)* |
| **metrics** | Endpoint Prometheus `GET /metrics` (sin versión). |

### Núcleo ganadero
| Módulo | Para qué sirve |
|--------|----------------|
| **farms** | CRUD de fincas dentro de una organización. `POST/GET /organizations/:orgId/farms`, `GET/PATCH .../:id`. Incluye tipo de finca (doble propósito/carne/leche), hectáreas y geolocalización. |
| **animals** | Inventario de ganado por finca. CRUD + soft delete. `POST/GET /farms/:farmId/animals`, `GET/PATCH/DELETE .../:id`. Maneja chapetas oficial (SINIGÁN) y privada, raza, sexo, estado reproductivo, padres, peso actual y GMD, periodos de retiro. |
| **health** (sanidad animal) — rutas `/health` | Vacunaciones y tratamientos; calcula periodos de carencia (retiro de leche/carne). `POST /health/vaccinations`, `POST /health/treatments`, `GET /health/animals/:animalId/history`, `GET /health/withhold-alerts`. |
| **weights** | Registro de pesajes e historial; calcula la **GMD** (ganancia media diaria). `POST /weights`, `GET /weights/animals/:animalId/history`, `GET /weights/farms/:farmId/gmd-summary`. |
| **reproduction** | Eventos reproductivos (celo, inseminación, monta, diagnóstico de preñez, parto, secado) y KPIs reproductivos por finca. `POST /reproduction/events`, `GET /reproduction/animals/:animalId/history`, `GET /reproduction/farms/:farmId/kpis`. |
| **genealogy** | Árbol genealógico (pedigree) y cálculo del **coeficiente de consanguinidad de Wright (F)** a partir de `sire`/`dam`. `GET /genealogy/animals/:animalId/pedigree`, `GET /genealogy/animals/:animalId/inbreeding`. |

### Operación de campo
| Módulo | Para qué sirve |
|--------|----------------|
| **paddocks** | Potreros y rotación de pastoreo: CRUD, ocupaciones, estado (disponible/ocupado/descanso/cerrado) y resumen. `GET/POST /farms/:farmId/paddocks`, `GET /summary`, `PATCH /:id/available`, `POST /occupations`, `PATCH /occupations/:id/end`. |
| **supplies** | Inventario de insumos (medicamentos, alimento, sal mineral, fertilizantes…): stock, mínimos, vencimientos, transacciones de entrada/salida. `GET/POST /supplies`, `GET /summary`, `POST /transactions`. |
| **nutrition** | Balanceo de raciones: catálogo de requerimientos nutricionales por categoría animal, ingredientes con composición (MS, TND, PC, Ca, P, costo) y **optimizador de mezcla** (`ration-balancer`). `GET /nutrition/requirements`, `GET/POST/PATCH/DELETE /nutrition/ingredients`, `POST /nutrition/balance`. |
| **workforce** | Trabajadores, registro de jornadas (`work-logs`), **nómina** por mes y **tareas** (kanban) por finca. `GET/POST /workers`, `GET/POST /work-logs`, `GET /work-logs/payroll/:year/:month`, `GET/POST /farms/:farmId/tasks`, `PATCH/DELETE /tasks/:id`. |
| **geo** | Mapa de la finca: ubicación, geometría de potreros (GeoJSON, sin PostGIS), y **clima** vía API Open-Meteo. `GET /geo/farms/:farmId/map`, `PUT /location`, `PUT/DELETE /paddocks/:paddockId/geometry`, `GET /geo/farms/:farmId/weather`. |

### Comercial y financiero
| Módulo | Para qué sirve |
|--------|----------------|
| **finance** | Movimientos financieros (ingresos/egresos), flujo de caja anual y resumen por categoría. `GET/POST /finance/movements`, `PATCH/DELETE /movements/:id`, `GET /cashflow/:year`, `GET /categories/summary`. |
| **counterparties** | Clientes y proveedores (CRUD). `GET/POST /counterparties`, `GET/PATCH/DELETE /:id`. |
| **sales** | Ventas de leche, ganado en pie, animal reproductor o canal, con ítems por animal; análisis de **rentabilidad**. `GET/POST /sales`, `GET /sales/profitability`, `GET/DELETE /:id`. |
| **partners** | Socios/inversores con porcentaje de participación y **distribución de utilidades** por periodo. `GET/POST/PATCH/DELETE /partners`, `GET /distributions/all`, `POST/DELETE /distributions`. |

### Cumplimiento, peritajes y BI
| Módulo | Para qué sirve |
|--------|----------------|
| **compliance** | Reportes regulatorios: padrón **SINIGÁN**, reporte de vacunación y **guías de movilización (GSMI)** con numeración consecutiva. `GET /compliance/sinigan`, `GET /vaccination-report`, `GET/POST /movement-guides`, `GET /movement-guides/next-number`. |
| **peritajes** | Dictámenes técnicos con **formularios dinámicos**: esquemas configurables (secciones/campos JSON), peritajes con respuestas, fotos, firma en canvas y estados (borrador→completado→firmado), exportable a PDF. `GET/POST/PATCH /peritajes/schemas`, `GET/POST /peritajes`, `GET /next-number`, `GET/PATCH/DELETE /:id`. |
| **analytics** | Tablero de BI: dashboard de KPIs, tendencias, indicadores reproductivos y productivos, comparación entre fincas. Recalcula `FarmKpiSnapshot` con un **job nocturno (cron 02:00)** y bajo demanda. `GET /analytics/dashboard`, `GET /trend`, `GET /reproductive`, `GET /productive`, `GET /comparison`, `POST /recompute`. |

---

## 5. Frontend (`apps/web`)

SPA React con `createBrowserRouter`. Dos niveles de guardas:
- `RequireAuth` → exige sesión (si no, redirige a `/login`).
- `RequireOrganization` → exige org activa (si no, a `/onboarding`).

### Rutas
- Públicas: `/login`, `/register`.
- `/onboarding` (con sesión, sin org).
- Bajo `AppLayout` (con org): `/dashboard`, `/analytics`, y a nivel organización
  `/farms`, `/partners`, `/supplies`, `/nutrition`, `/security`, `/workers`,
  `/finance`, `/counterparties`, `/sales`, `/compliance`, `/peritajes(/:id)`.
- **Farm-scoped** (`/farms/:farmId/...`): `animals` (+`new`,`:id`,`edit`), `health`,
  `weights`, `reproduction`, `paddocks`, `map`, `tasks`.

### Capas del frontend
- **`pages/`** — una página por módulo (26). `SalesPage.tsx` es la **referencia canónica** de estilo.
- **`hooks/`** — un hook por módulo (`useAnimals`, `useFinance`, …) que encapsula
  las llamadas con TanStack Query; `useOfflineQueue`/`useOnlineStatus` para el modo campo.
- **`components/ui/`** — design-system con tokens: `page` (PageContainer/PageHeader),
  `card`, `stat-card`, `badge`, `button`, `input`, `empty-state`, `dropdown-menu`,
  `separator`, `tooltip`. Todas las páginas usan ancho único centrado (`max-w-7xl`).
- **`components/`** — `layout` (AppLayout + TopBar), `peritajes` (formularios dinámicos
  + firma), `genealogy` (árbol), `pwa`, `theme`, `auth`.
- **`lib/`** — `api-client` (axios + refresh automático), `offline-queue` (IndexedDB),
  `query-persister`, `export` (CSV/PDF), `utils`.
- **`store/auth.store.ts`** — estado de sesión y org actual (Zustand).

---

## 6. Operación / despliegue

- **Procesos PM2** (`ecosystem.config.cjs`):
  - `agrotech-api` → `dist/main.js` en `:3000` (`NODE_ENV=production`).
  - `agrotech-web` → `serve-web.js` sirviendo el build en `:4173`.
- **Postgres y Redis nativos** en el host (no Docker en la operación actual).
- **Variables de entorno** (`.env`, ver `.env.example`): `DATABASE_URL` (+ shadow),
  `REDIS_URL`, `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` (+ expiraciones), `SMTP_*`,
  `MINIO_*` (referencia), `UPLOADS_DIR`, `FRONTEND_URL`.
- **Jobs programados** (`@nestjs/schedule`): alertas diarias 06:00, recálculo de KPIs 02:00.

### Comandos útiles
```bash
pnpm dev          # API + web en paralelo
pnpm build        # build de packages y luego apps
pnpm test         # tests (jest) recursivos
pnpm lint / type-check
```

---

## 7. Notas y estado conocido

- **Sin PostGIS**: la geometría de potreros se maneja como GeoJSON y el área/centroide
  se calcula en JavaScript.
- **Mensajería WhatsApp/SMS** está en modo *stub* (registra intención en `MessageLog`).
- **Facturación electrónica** (DIAN/SRI/etc.) está en stub; la localización fiscal por
  país sí está modelada en `COUNTRIES`.
- **Peritajes**: las firmas/fotos migraron de base64 a filesystem (`uploads/peritajes`).
- Hay manifiestos en `docker/` y `k8s/` como referencia; la operación real corre en PM2.
```
