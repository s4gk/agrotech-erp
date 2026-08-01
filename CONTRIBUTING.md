# Convenciones de AgriTech ERP

Guía para mantener el código consistente. Si algo aquí contradice al código existente,
gana el código existente — actualiza este documento.

## Estructura del monorepo

Monorepo **pnpm 9** (workspaces en `pnpm-workspace.yaml`). Node >= 20.

```
apps/
  api/        NestJS 10 + Prisma + PostgreSQL + Redis
  web/        React 18 + Vite + TypeScript + Tailwind + Zustand + TanStack Query
packages/
  shared/     Tipos, enums, constantes y catálogos compartidos (@agrotech/shared)
```

- El frontend importa lo común desde `@agrotech/shared` (no duplicar tipos/enums entre apps).
- `packages/shared/src` contiene **solo `*.ts`**; la salida compilada va a `dist/`.
  ⚠️ Nunca dejar `*.js`/`*.d.ts` en `src/` — Vite los resuelve antes que los `.ts` y rompe el build.

## Scripts (raíz)

```bash
pnpm dev          # api + web en paralelo (watch)
pnpm build        # packages → apps
pnpm lint         # eslint recursivo
pnpm type-check   # tsc --noEmit recursivo
pnpm test         # tests recursivos
pnpm format       # prettier --write
```

## Estilo de código

- **TypeScript strict** (ver `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `noImplicitOverride`).
- **Prettier** (`.prettierrc`): `semi: true`, comillas simples, `trailingComma: all`,
  `printWidth: 100`, `tabWidth: 2`, `arrowParens: always`. Correr `pnpm format` antes de commitear.
- **ESLint** (flat config, ESLint 9).
- Comentarios en **español**, igual que el resto del repo.

### Nombres de archivos

- **API (NestJS):** `feature.controller.ts`, `feature.service.ts`, `feature.module.ts`,
  `dto/feature.dto.ts`. Un módulo por feature en `apps/api/src/modules/<feature>/`.
- **Web (React):** componentes y páginas en **PascalCase** (`SalesPage.tsx`), hooks
  `useXxx.ts` en `src/hooks/`, helpers en `src/lib/`, estado global en `src/store/`.

### Base de datos (Prisma)

- Modelos en **PascalCase**; tablas y columnas en **snake_case** vía `@@map` / `@map`.
- IDs UUID: `@default(dbgenerated("uuid_generate_v4()")) @db.Uuid`.
- Multi-tenant: casi todo lleva `organizationId` y se filtra por él en las queries.
- Cambios de schema con `prisma db push` (no se versionan migraciones en este entorno).
  Regenerar cliente con `pnpm --filter @agrotech/api db:generate` si cambia el schema.

## Patrón para una feature nueva (de punta a punta)

1. Modelo en `apps/api/prisma/schema.prisma` → `db push` + `db:generate`.
2. Módulo Nest: `controller` + `service` + `dto` (validar con `class-validator`).
3. Hook FE en `apps/web/src/hooks/` (TanStack Query).
4. Página en `apps/web/src/pages/`.
5. Ruta en `apps/web/src/routes/index.tsx`.
6. Link de navegación en `AppLayout.tsx` (`TOP_NAV` / `FARM_NAV`).
7. Build (`pnpm --filter @agrotech/web build`) → `pm2 restart` → verificar.

### UI / design system

Usar las primitivas de `apps/web/src/components/ui` (`PageContainer`, `PageHeader`, `Card`,
`StatCard`, `Badge`, `Input`, `Field`, `EmptyState`) con sus tokens. Ancho de página único
centrado (`max-w-7xl`). **Referencia canónica: `SalesPage.tsx`.**

## Archivos subidos

Las imágenes (fotos/firmas de peritajes) **no se guardan en base64 en la base de datos**:
`StorageService` (`apps/api/src/common/storage`) las escribe en disco bajo `UPLOADS_DIR`
y persiste una URL pública relativa (`/uploads/...`). Servir/proxiar `/uploads` igual que `/api`.

## Tests

- `ts-jest`, specs como `*.spec.ts` junto al código que prueban.
- Priorizar **lógica pura** (utilidades, cálculos) en funciones sin dependencias de I/O para
  poder testearlas aisladas (p.ej. `data-url.util.ts`, balanceo nutricional, coef. de Wright).

## Commits

**Conventional Commits**: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `build:`.
Mensaje en imperativo y conciso. Ej.: `feat(peritajes): subir fotos/firmas a filesystem`.

## CI

`.github/workflows/ci.yml` corre en cada push/PR a `main`/`develop`:
lint + type-check + tests + build, con servicio Postgres para los tests del API.
No mergear con el CI en rojo.

## Despliegue

App en **PM2** (usuario `dev`) sobre el VPS:
- web `:4173` (`serve-web.js`, sirve `apps/web/dist` y proxia `/api` + `/uploads` → `:3000`)
- api `:3000` (`apps/api/dist/main.js`)

Tras cambios: build del paquete afectado → `pm2 restart agrotech-api` / `agrotech-web`.
Ver `ecosystem.config.cjs`.
