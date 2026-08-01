# Reporte del Proyecto — AgriTech ERP

> ERP de gestión ganadera para bovinos (doble propósito / carne / leche), orientado al
> mercado andino (Colombia, Ecuador, Perú, México). Monorepo TypeScript: API **NestJS**
> + web **React**, multi-tenant, con soporte **offline (PWA)** para trabajo en campo.
>
> Reporte generado el 2026-06-01 a partir del código fuente real del repositorio.

---

## 1. Resumen ejecutivo

AgriTech ERP es una plataforma integral para administrar fincas ganaderas: inventario
animal, salud, reproducción, pesajes, potreros, nutrición, insumos, finanzas, ventas,
cumplimiento normativo (guías de movilización / vacunación), peritajes técnicos y
analítica con KPIs. Es **multi-tenant** (varias organizaciones aisladas por
`organizationId`), con autenticación JWT + refresh token + MFA TOTP opcional, y un
frontend que funciona **offline** encolando escrituras y sincronizándolas al recuperar
conexión.

| Capa | Tecnología |
|------|------------|
| Monorepo | pnpm 9 workspaces (`apps/*`, `packages/*`), Node ≥ 20 |
| Backend (`apps/api`) | NestJS + Prisma ORM + PostgreSQL + Redis |
| Frontend (`apps/web`) | Vite + React + React Router + TanStack Query + Zustand + Tailwind |
| Compartido (`packages/shared`) | enums, tipos y catálogo de países (`COUNTRIES`) |
| Auth | JWT access (header) + refresh token (cookie httpOnly) + MFA TOTP |
| Multi-tenancy | `organizationId` resuelto desde el JWT, filtrado en cada query |
| Despliegue | PM2 (API `:3000`, Web `:4173`); `docker/` y `k8s/` como referencia |
| Observabilidad | Endpoint `/metrics` (Prometheus) vía interceptor |

---

## 2. Estructura del monorepo

```
agrotech/
├── apps/
│   ├── api/                  # Backend NestJS
│   │   ├── prisma/           # schema.prisma — modelo de dominio completo
│   │   └── src/
│   │       ├── common/       # guards, decorators, filtros, interceptores, storage, i18n
│   │       ├── config/       # Redis
│   │       ├── prisma/       # PrismaModule / PrismaService
│   │       ├── app.module.ts # registro de los 24 módulos de negocio
│   │       └── modules/      # módulos de negocio (uno por dominio)
│   └── web/                  # Frontend React (Vite)
│       └── src/
│           ├── pages/        # una página por módulo (22 carpetas)
│           ├── hooks/        # un hook de datos por módulo (TanStack Query) — 24 hooks
│           ├── components/   # ui/ (design system), layout, peritajes, genealogy, pwa, auth, theme
│           ├── lib/          # api-client, offline-queue, export, query-persister, utils
│           ├── routes/       # definición de rutas (React Router)
│           └── store/        # auth.store (Zustand)
├── packages/shared/          # enums + tipos + COUNTRIES
├── ecosystem.config.cjs      # configuración PM2
├── serve-web.js              # servidor estático del build web
├── docker/, k8s/             # manifiestos (referencia, no usados en prod actual)
└── uploads/peritajes/        # archivos (fotos/PDF) servidos como estáticos
```

---

## 3. Conceptos transversales

### 3.1 Multi-tenancy
Cada usuario pertenece a una o más **organizaciones** (`OrganizationUser` con rol). El
`organizationId` se extrae del JWT y **todas** las consultas filtran por él, garantizando
aislamiento entre tenants. Dentro de una organización existen **fincas** (`Farm`), y la
mayoría de entidades (animales, pesajes, salud, etc.) cuelgan de una finca.

### 3.2 Autenticación y seguridad (`modules/auth`)
- **Registro / login** con hash de contraseña (argon2).
- **JWT access token** en header `Authorization` + **refresh token** en cookie httpOnly
  (modelo `RefreshToken` persistido y revocable).
- **MFA TOTP** opcional: `mfa/setup` (genera secreto + QR), `mfa/enable`, `mfa/disable`,
  `mfa/status`. Utilidades en `mfa.util.ts`.
- Estrategias Passport en `strategies/`, guards e interfaces propias.
- **Roles** (`UserRole`) aplicados con `@Roles()` + `RolesGuard` (en `common/`).
- **Throttling** global: `ThrottlerModule` (100 req / 60 s).

### 3.3 Capa común (`apps/api/src/common`)
- `guards/roles.guard.ts` — autorización por rol.
- `decorators/current-user.decorator.ts`, `roles.decorator.ts`.
- `filters/http-exception.filter.ts` — formato uniforme de errores.
- `interceptors/transform.interceptor.ts` — envoltura uniforme de respuestas.
- `storage/` — `StorageService` + `data-url.util.ts` (persiste imágenes/PDF desde
  data-URLs a `uploads/`, sirviéndolos como estáticos).
- `i18n/tax-id.ts` — validación de identificadores fiscales por país.

### 3.4 Soporte offline / PWA (frontend)
- `lib/offline-queue.ts` — cola FIFO de escrituras en **IndexedDB** (`idb-keyval`).
  Cada escritura encolada guarda endpoint, payload, etiqueta legible y las query-keys a
  invalidar; al reconectar se reenvían en orden y se refresca la caché.
- `lib/query-persister.ts` — persiste la caché de TanStack Query para lecturas offline.
- `hooks/useOnlineStatus.ts`, `hooks/useOfflineQueue.ts` y `components/pwa/` gestionan el
  estado de conexión y la UI de sincronización.

### 3.5 Observabilidad
- `modules/metrics` expone `GET /metrics` (Prometheus, *version-neutral*) mediante un
  interceptor que mide latencia/conteo de peticiones.
- `modules/notifications/alerts.generator.ts` corre como tarea programada
  (`@nestjs/schedule`) y genera alertas del negocio.

---

## 4. Modelo de dominio (Prisma)

Entidades principales en `apps/api/prisma/schema.prisma`:

| Grupo | Modelos |
|-------|---------|
| Identidad / tenant | `Organization`, `OrganizationUser`, `User`, `RefreshToken` |
| Producción animal | `Farm`, `Animal`, `AnimalEvent`, `AnimalPhoto` |
| Notificaciones | `Notification` |
| Pastoreo | `Paddock`, `PaddockOccupation` |
| Insumos / nutrición | `Supply`, `SupplyTransaction`, `FeedIngredient` |
| Talento / labores | `Worker`, `WorkLog`, `Task` |
| Finanzas / comercial | `FinancialMovement`, `Counterparty`, `Sale`, `SaleItem` |
| Cumplimiento | `MovementGuide` |
| Peritajes | `PeritajeSchema`, `Peritaje` |
| Analítica | `FarmKpiSnapshot` |
| Sociedades | `Partner`, `ProfitDistribution`, `ProfitDistributionShare` |
| Mensajería | `MessageLog` |

Enums de dominio relevantes: `UserRole`, `FarmType`, `AnimalSex`,
`FemaleAnimalStatus`, `MaleAnimalStatus`, `AnimalEventType`, `NotificationType`,
`NotificationSeverity`, `PaddockStatus`, `SupplyCategory`, `SupplyTransactionType`,
`WorkLogKind`, `TaskStatus`, `TaskPriority`, `FinancialMovementType`, `CounterpartyKind`,
`SaleType`, `MovementGuideStatus`, `PeritajeStatus`.

---

## 5. Módulos del backend (API)

> Todos los endpoints usan versionado `v1` salvo que se indique. Rutas anidadas por
> `farmId`/`orgId` reflejan la jerarquía organización → finca → entidad.

### 5.1 `auth` — Autenticación y MFA
Registro, login, refresh, logout y ciclo completo de MFA TOTP.
`POST register · POST login · POST refresh · POST logout · GET mfa/status · POST mfa/setup · POST mfa/enable · POST mfa/disable`

### 5.2 `organizations` — Organizaciones (tenants)
Alta y consulta de organizaciones y su membresía.
`POST / · GET / · GET /:id`

### 5.3 `farms` — Fincas
CRUD de fincas dentro de una organización (tipo de finca, ubicación, etc.).
Ruta base `organizations/:orgId/farms` — `POST · GET · GET/:id · PATCH/:id`

### 5.4 `animals` — Inventario animal
Núcleo del sistema: alta, listado, detalle, edición y baja de animales por finca.
Maneja sexo, estado reproductivo (`FemaleAnimalStatus` / `MaleAnimalStatus`),
eventos (`AnimalEvent`) y fotos (`AnimalPhoto`).
Ruta base `farms/:farmId/animals` — `POST · GET · GET/:id · PATCH/:id · DELETE/:id`

### 5.5 `health` — Sanidad
Vacunaciones y tratamientos, historial sanitario por animal y **alertas de carencia**
(periodos de retiro de leche/carne tras un tratamiento).
`POST vaccinations · POST treatments · GET animals/:animalId/history · GET withhold-alerts`

### 5.6 `weights` — Pesajes y GMD
Registro de pesos, historial por animal y **resumen de GMD** (ganancia media diaria)
por finca.
`POST / · GET animals/:animalId/history · GET farms/:farmId/gmd-summary`

### 5.7 `reproduction` — Reproducción
Registro de eventos reproductivos (celo, inseminación/monta, diagnóstico de gestación,
parto). Al registrar un **parto** crea automáticamente los terneros (`calves`) como
nuevos animales y actualiza el estado reproductivo de la madre. Calcula **KPIs
reproductivos** por finca: intervalo entre partos, tasa de preñez al primer servicio,
etc.
`POST events · GET animals/:animalId/history · GET farms/:farmId/kpis`

### 5.8 `genealogy` — Genealogía
**Pedigrí** (árbol de ascendencia configurable en generaciones) y **coeficiente de
consanguinidad de Wright** (F_X) calculado recursivamente sobre los ancestros comunes.
`GET animals/:animalId/pedigree · GET animals/:animalId/inbreeding`

### 5.9 `paddocks` — Potreros / pastoreo rotacional
CRUD de potreros, gestión de **ocupaciones** (entrada/salida de lotes), estado
(`PaddockStatus`), disponibilidad y resumen de carga/descanso.
Ruta base `farms/:farmId/paddocks` — `GET · GET summary · POST · GET/:id · PATCH/:id ·
PATCH/:id/available · DELETE/:id · POST occupations · PATCH occupations/:id/end`

### 5.10 `supplies` — Insumos / inventario
Inventario de insumos (`SupplyCategory`: medicamentos, alimentos, etc.) con
**transacciones** de entrada/salida (`SupplyTransactionType`), alertas de stock bajo y
vencimiento, y resumen de inventario.
`GET · GET summary · POST · GET/:id · PATCH/:id · DELETE/:id · POST transactions`

### 5.11 `nutrition` — Nutrición y formulación de raciones
- `requirements.ts` — tabla de **requerimientos nutricionales** por categoría/peso.
- `ingredients` — CRUD de ingredientes (`FeedIngredient`): % MS, NDT, proteína cruda,
  Ca, P y costo.
- `ration-balancer.ts` — **formulador de raciones de mínimo costo** (programación lineal):
  variables = kg tal cual de cada ingrediente; restricciones de materia seca total, NDT
  mínimo, proteína mínima y topes de inclusión.
`GET requirements · GET ingredients · POST ingredients · PATCH ingredients/:id · DELETE ingredients/:id · POST balance`

### 5.12 `workforce` — Talento, jornadas y tareas
Trabajadores (`Worker`), registros de labores (`WorkLog`, `WorkLogKind`), **nómina**
mensual calculada, y **tareas** (`Task`, con `TaskStatus`/`TaskPriority`) por finca.
`GET/POST/PATCH/DELETE workers · GET/POST work-logs · GET work-logs/payroll/:year/:month ·
GET/POST farms/:farmId/tasks · PATCH/DELETE tasks/:id`

### 5.13 `finance` — Finanzas
Movimientos financieros (`FinancialMovement`, ingreso/egreso), **flujo de caja anual**
y **resumen por categorías**.
`GET/POST movements · PATCH/DELETE movements/:id · GET cashflow/:year · GET categories/summary`

### 5.14 `counterparties` — Terceros
CRUD de contrapartes comerciales (`Counterparty`, `CounterpartyKind`: cliente,
proveedor, etc.), reutilizadas por ventas y finanzas.
`GET · POST · GET/:id · PATCH/:id · DELETE/:id`

### 5.15 `sales` — Ventas
Ventas (`Sale` + `SaleItem`, `SaleType`) de animales/productos, con cálculo de
**rentabilidad**.
`GET · GET profitability · POST · GET/:id · DELETE/:id`

### 5.16 `compliance` — Cumplimiento normativo
**SINIGAN** (sistema de identificación animal), reporte de vacunación, y **guías de
movilización** (`MovementGuide`, con numeración consecutiva y estado).
`GET sinigan · GET vaccination-report · GET movement-guides · GET movement-guides/next-number ·
POST movement-guides · GET movement-guides/:id`

### 5.17 `peritajes` — Peritajes técnicos
Avalúos/peritajes ganaderos con **esquemas dinámicos** de formulario (`PeritajeSchema`:
campos configurables como nº de vacas, condición corporal, valor estimado, garantías de
crédito…). Crea peritajes (`Peritaje`, `PeritajeStatus`) con numeración consecutiva,
adjunta **fotos** y persiste medios en `uploads/peritajes/`. Siembra esquemas globales al
iniciar (`onModuleInit`).
`GET/POST schemas · GET/PATCH schemas/:id · GET · GET next-number · POST · GET/:id ·
PATCH/:id · DELETE/:id`

### 5.18 `analytics` — Analítica y KPIs
- `executiveDashboard` — tablero ejecutivo (inventario, tasa de preñez, etc.).
- `kpiTrend` — tendencias temporales.
- `reproductiveSeries` / `productiveSeries` — series reproductivas y productivas
  (GMD real, leche real y **curva de lactancia de Wood**), con proyección lineal.
- `farmComparison` — comparación entre fincas.
- `nightlySnapshot` / `snapshotAllFarms` — **snapshots** programados de KPIs
  (`FarmKpiSnapshot`).
`GET dashboard · GET trend · GET reproductive · GET productive · GET comparison · POST recompute`

### 5.19 `geo` — Geografía y clima
Mapa de la finca, ubicación (lat/long), **geometría de potreros** (GeoJSON) y **clima**
por finca (integración meteorológica).
`GET farms/:farmId/map · PUT farms/:farmId/location · PUT paddocks/:paddockId/geometry ·
DELETE paddocks/:paddockId/geometry · GET farms/:farmId/weather`

### 5.20 `notifications` — Notificaciones y alertas
Lista/lectura de notificaciones (`Notification`) y **generador de alertas**
(`alerts.generator.ts`) que corre programado y produce, entre otras:
carencias activas/por terminar, diagnóstico de gestación pendiente (>55 días),
partos esperados (~283 días), celo esperado (~21 días), stock bajo, insumos por vencer
(≤30 días), sobrepastoreo y potreros con descanso completado.
`GET · PATCH/:id/read · PATCH read-all · POST recompute`

### 5.21 `partners` — Sociedades y reparto de utilidades
Socios (`Partner`) y **distribuciones de utilidad** (`ProfitDistribution` +
`ProfitDistributionShare`) según participación.
`GET · POST · PATCH/:id · DELETE/:id · GET distributions/all · POST distributions · DELETE distributions/:id`

### 5.22 `messaging` — Mensajería saliente
Envío de mensajes (p. ej. WhatsApp/SMS) y registro (`MessageLog`).
`GET status · GET logs · POST send`

### 5.23 `email` — Correo
Servicio de envío de correos (verificación, notificaciones). Sin controlador; lo
consumen otros módulos.

### 5.24 `metrics` — Métricas Prometheus
`GET /metrics` (version-neutral) con interceptor de medición.

---

## 6. Frontend (apps/web)

### 6.1 Páginas (una por dominio)
`dashboard`, `analytics`, `farms`, `animals`, `health`, `weights`, `reproduction`,
`paddocks`, `map`, `nutrition`, `supplies`, `finance`, `counterparties`, `sales`,
`compliance`, `peritajes`, `partners`, `workers`, `tasks`, `settings`, `onboarding`,
`auth`. Rutas definidas en `src/routes/` con React Router; la app principal va bajo `/`
protegida y `dashboard` es la ruta índice.

### 6.2 Hooks de datos (TanStack Query)
Un hook por módulo (`useAnimals`, `useHealth`, `useReproduction`, `useNutrition`,
`useAnalytics`, `useGeo`, `useFinance`, `useSales`, `usePeritajes`, `usePartners`,
`useWorkforce`, `useCompliance`, `useGenealogy`, `useCounterparties`, `useSupplies`,
`useWeights`, `usePaddocks`, `useFarms`, `useOrganizations`, `useNotifications`,
`useMfa`, `useCountry`) más utilidades offline (`useOfflineQueue`, `useOnlineStatus`).

### 6.3 Componentes
- `ui/` — design system (botones, inputs, tablas, etc.) sobre Tailwind.
- `layout/` — shell de la aplicación (navegación, header).
- `peritajes/` — formularios dinámicos de peritaje y captura de fotos.
- `genealogy/` — visualización del árbol de pedigrí.
- `pwa/` — indicadores de conexión y cola de sincronización.
- `auth/` — pantallas/flujos de autenticación y MFA.
- `theme/` — gestión de tema.

### 6.4 `lib/`
- `api-client.ts` — cliente HTTP (auth header, refresh automático).
- `offline-queue.ts` — cola de escrituras offline en IndexedDB.
- `query-persister.ts` — persistencia de caché para lectura offline.
- `export.ts` — exportación de datos (CSV/PDF).
- `utils.ts` — utilidades varias.

### 6.5 Estado
`store/auth.store.ts` (Zustand) mantiene sesión/usuario actual.

---

## 7. Paquete compartido (`packages/shared`)
- `enums/` — `animal.enums.ts`, `farm.enums.ts`, `user.enums.ts` (alineados con Prisma).
- `types/` — `api.types.ts`, `pagination.types.ts`.
- `countries.ts` — catálogo `COUNTRIES` (validaciones fiscales, monedas y formatos por
  país andino).

---

## 8. Despliegue y operación
- **PM2** (`ecosystem.config.cjs`): API en `:3000`, Web en `:4173`.
- `serve-web.js` sirve el build estático del frontend.
- **PostgreSQL** (Prisma) + **Redis** (caché/colas).
- `docker/` (incl. `postgres/`, `monitoring/`) y `k8s/` existen como referencia, no como
  despliegue de producción actual.
- `uploads/peritajes/` se sirve como estático para fotos/PDF de peritajes.
- CI/CD: `.github/workflows/`.

---

## 9. Scripts del monorepo (raíz)
| Script | Acción |
|--------|--------|
| `pnpm dev` | Levanta API y Web en paralelo |
| `pnpm build` | Compila `packages/*` y luego `apps/*` |
| `pnpm lint` / `type-check` / `test` | Calidad por workspace |
| `pnpm format` | Prettier sobre todo el repo |

---

## 10. Mapa rápido módulo → endpoint base

| Módulo | Ruta base API | Página web |
|--------|---------------|-----------|
| auth | `auth` | login / register / security |
| organizations | `organizations` | onboarding / settings |
| farms | `organizations/:orgId/farms` | farms |
| animals | `farms/:farmId/animals` | animals |
| health | `health` | health |
| weights | `weights` | weights |
| reproduction | `reproduction` | reproduction |
| genealogy | `genealogy` | (animal detail) |
| paddocks | `farms/:farmId/paddocks` | paddocks |
| supplies | `supplies` | supplies |
| nutrition | `nutrition` | nutrition |
| workforce | `workers` / `tasks` / `work-logs` | workers / tasks |
| finance | `finance` | finance |
| counterparties | `counterparties` | counterparties |
| sales | `sales` | sales |
| compliance | `compliance` | compliance |
| peritajes | `peritajes` | peritajes |
| analytics | `analytics` | analytics / dashboard |
| geo | `geo` | map |
| notifications | `notifications` | (campana global) |
| partners | `partners` | partners |
| messaging | `messaging` | (settings) |
| metrics | `/metrics` | — |

---

*Fin del reporte.*
