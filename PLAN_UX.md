# Plan UX/UI — ejecución continua

Origen: auditoría "Recorrido del ganadero" (2026-08-28), partes I a VI.
Modo: una sola corrida, ocho fases, con verificación al cierre de cada fase.

Regla de oro del orden: **primero lo que se propaga solo** (primitivos, avisos,
navegación), después lo que hay que tocar pantalla por pantalla. Al revés se
reescribe dos veces.

---

## F0 · Primitivos y tokens — que se lea y se pueda tocar

Un solo cambio en `components/ui/` se propaga a los 41 archivos que los importan.
No se tocan las páginas.

- [x] `components/ui/button.tsx` — `default` h-9→h-11 (44px), `sm` h-8→h-10, `lg` h-10→h-12, `icon` h-9 w-9→h-11 w-11. `text-sm`→`text-base` en default y lg.
- [x] `components/ui/input.tsx` — `fieldClass` h-9→h-11, `text-sm`→`text-base` (16px mata el zoom automático de iOS). `Label` text-sm→text-base. `FieldError` text-xs→text-sm.
- [x] `index.css` — base 16px; escala tipográfica mínima documentada; subir el contraste de `--muted-foreground` en claro y oscuro.
- [x] Barrido de tamaños: reemplazar `text-[9px]`/`text-[10px]`/`text-[11px]` (65 apariciones) por `text-xs` (12px) como piso, y `text-xs` en contenido corrido por `text-sm`. Las mayúsculas con `tracking` pueden quedarse en 12px; nunca menos.
- [x] `components/ui/badge.tsx`, `stat-card.tsx`, `page.tsx` — alinear a la escala nueva.
- [x] Íconos de acción: mínimo `h-5 w-5` con área táctil de 44px (`p-2.5`).

**Verificación:** `pnpm --filter web build` + revisión visual de Panel, Animales y Ordeño en 360px y 1440px.

---

## F1 · Avisos y confirmaciones — que nada se pierda por un dedo

- [x] Nuevo `components/ui/toast.tsx` + `ToastProvider` montado en `main.tsx`. API: `toast.ok()`, `toast.error()`, `toast.undo(msg, fn)`.
- [x] Nuevo `components/ui/confirm-dialog.tsx` + hook `useConfirm()` — promesa, no callback. Variante destructiva.
- [x] Cablear confirmación en los cuatro borrados sin red: `FinancePage.tsx:301`, `TasksPage.tsx:301`, `CounterpartiesPage.tsx:236`, `PeritajesPage.tsx:150`.
- [x] Reemplazar los tres `alert()` nativos de `PeritajesPage.tsx` (219, 252, 257) por toasts / errores de campo.
- [x] Sustituir los `successMsg` locales con `setTimeout` de `WeightsPage`, `HealthPage`, `MilkProductionPage` por el toast central.
- [x] Deshacer de 8 s en el borrado de movimiento financiero y de tarea.
- [x] `TasksPage.tsx:302` — quitar `opacity-0 group-hover:opacity-100` del botón de borrar: invisible en táctil.

**Verificación:** borrar y deshacer un movimiento financiero; guardar un pesaje y ver el toast.

---

## F2 · Navegación y finca activa — el arreglo estructural

Cuatro archivos. Sin cambios de ruta, sin cambios de datos, sin cambios de API.

- [x] `store/auth.store.ts` — persistir `currentFarmId` en `partialize` (hoy el campo existe y no lo usa nadie).
- [x] Nuevo `components/layout/FarmSwitcher.tsx` — selector en la barra superior. Al cambiar de finca conserva la subruta (`/farms/A/animals` → `/farms/B/animals`). Autoselección cuando la organización tiene una sola finca.
- [x] `AppLayout.tsx` — reestructurar `TOP_NAV` + `FARM_NAV` (28 ítems sueltos) en **6 grupos**:
  - **HOY** — Panel, Tareas
  - **HATO** — Animales, Salud, Reproducción, Pesos, Ordeño, Lotes, RFID
  - **CAMPO** — Potreros, Mapa, Insumos, Nutrición, Personal
  - **PLATA** — Ventas, Compras, Clientes y proveedores, Cartera, Finanzas, Reportes, Socios
  - **PAPELES** — Cumplimiento ICA, Actas
  - **AJUSTES** — Fincas, Perfil, Seguridad, WhatsApp
  HOY y HATO abiertos por defecto; el resto plegados. El estado de plegado se recuerda.
- [x] Los destinos de finca ya no dependen de que la URL traiga `farmId`: lo toman del store. Sin finca en el store → `/farms` con mensaje "elige una finca".
- [x] Absorber **Personas** dentro de **Personal** (campo "teléfono WhatsApp" en la ficha del trabajador). Quitar el ítem del menú, dejar la ruta redirigiendo.
- [x] Absorber **Inteligencia de negocio** dentro de **Reportes** como pestaña. Renombrar lo que quede visible a "Cómo va el hato".
- [x] `TopBar.tsx` — búsqueda global sin condición de finca (busca en la finca activa, con opción "en todas"). Quitar el `⌘K` visible en móvil.
- [x] `TopBar.tsx` — migas de pan derivadas de una tabla de rutas, no de `if` encadenados: hoy quedan vacías en Ordeño, Lotes, RFID, Potreros, Mapa y Tareas.
- [x] Barra inferior en móvil (`md:hidden`): Hoy · Hato · **+** · Plata · Más.
- [x] `routes/index.tsx` — ruta `*` con pantalla 404 y `/perfil`.

**Verificación:** entrar recién logueado y llegar a Animales sin pasar por Fincas; cambiar de finca desde cualquier pantalla y quedarse en la misma sección.

---

## F3 · Registro rápido — el botón que faltaba

Adición sobre la auditoría. Es la respuesta corta a "demasiados clics" de las paradas 03, 05 y 07.

- [x] Nuevo `components/quick/QuickRecordSheet.tsx` — hoja modal con: Pesaje, Vacuna, Tratamiento, Ordeño, Celo/servicio, Parto, Venta, Nuevo animal.
- [x] Buscador de animal arriba de la hoja: chapeta, nombre o lectura RFID.
- [x] Botón **+** en la barra inferior (móvil) y en la barra superior (escritorio).
- [x] Cada acción escribe por la cola offline (ver F4) y confirma con toast.

**Verificación:** registrar un pesaje desde el Panel sin navegar a Pesos.

---

## F4 · Datos y API — lo que la interfaz no puede inventar

⚠️ El repo tiene historial de drift de migraciones. **Usar `prisma migrate diff` + `psql`, nunca `migrate dev`.**

- [x] `schema.prisma` — `Animal.paddockId String? @db.Uuid` + relación + índice `[paddockId]`.
- [x] `schema.prisma` — nuevo modelo `AnimalMovement` (animal, potrero origen, potrero destino, fecha, motivo, usuario) para el historial de traslados.
- [x] `schema.prisma` — `Animal.exitReason` (`SALE | DEATH | THEFT | CULL`) + `exitDate` + `exitNotes`.
- [x] Migración con `migrate diff` → revisar SQL a mano → aplicar con `psql` → `prisma generate`.
- [x] `animals.service` — filtro `paddockId` en el listado; endpoint de traslado (individual y masivo).
- [x] `animals.controller` — `POST /farms/:farmId/animals/import` (CSV/XLSX): valida, reporta duplicados de chapeta, devuelve resumen antes de confirmar.
- [x] `animals.service` — `POST /animals/:id/exit` con motivo, reemplaza el borrado blando actual.
- [x] `paddocks.service` — conteo real de cabezas por potrero desde `Animal.paddockId`; dejar `headCount`/`batchLabel` como respaldo histórico.
- [x] `lib/offline-queue.ts` — habilitar `offlineCapablePost` para vacunación, tratamiento, ordeño, parto y traslado (hoy solo pesajes).
- [x] `milk.service` — `PATCH /milk/sessions/:id/records` para guardado incremental del ordeño.

**Verificación por curl:** importar 20 animales de un CSV; trasladar 5 de un potrero a otro; consultar el listado filtrado por potrero; cerrar una sesión de ordeño guardada por partes.

---

## F5 · Pantallas críticas — donde se trabaja

- [x] **Ordeño** (`MilkProductionPage.tsx`)
  - [x] Guardado incremental: cada litro escrito se persiste (debounce) contra `PATCH .../records`; respaldo en IndexedDB si no hay señal.
  - [x] Listar solo hembras en lactancia, con buscador y orden por número de chapeta.
  - [x] **Franja roja en la fila de toda vaca en retiro de leche**, con la fecha de fin. Bloquear la casilla de litros con confirmación explícita.
  - [x] "+ Parto" deja de disparar al instante: confirmación con fecha.
- [x] **Ficha del animal** (`AnimalDetailPage.tsx`)
  - [x] Encabezado nuevo: edad, peso actual, GMD, estado productivo, potrero, **retiro activo**.
  - [x] Acciones rápidas: Pesar · Vacunar · Tratar · Celo · Trasladar.
  - [x] Foto del animal (`AnimalPhoto` ya existe en el modelo).
  - [x] Genealogía plegada, debajo del historial.
  - [x] "Dar de baja" → motivo de salida (F4).
- [x] **Lista de animales** (`AnimalsPage.tsx`)
  - [x] Reemplazar la columna "Eventos" por edad, peso y potrero.
  - [x] Filtro por potrero y por lote.
  - [x] Tarjetas apiladas en móvil en vez de rejilla de 5 columnas.
  - [x] Quitar el scroll anidado de 60vh.
- [x] **Pesos** (`WeightsPage.tsx`) — modo "captura en fila": chapeta → peso → Enter → siguiente, sin salir del campo. Encadenado con el lector RFID.
- [x] **Salud** (`HealthPage.tsx`) — filtros por potrero, lote, sexo y rango de edad en la selección de animales a vacunar.
- [x] **Tareas** (`TasksPage.tsx`) — botón "marcar como hecha" además del arrastre.
- [x] **Potreros** (`PaddocksPage.tsx`) — ocupar con animales reales en vez de texto libre y conteo manual.

**Verificación:** ordeño completo de 30 vacas con recarga de página a la mitad; vacunar un potrero entero en menos de un minuto.

---

## F6 · Móvil — el sistema en el corral

- [x] Barrido de las ~30 `grid-cols-2` sin punto de quiebre → `grid-cols-1 sm:grid-cols-2` (Reproducción, Salud, Insumos, Contrapartes, Potreros, Onboarding, Animales, Fincas, Peritajes, Cumplimiento, Seguridad).
- [x] Las 10 rejillas `grid-cols-[...]` que hacen de tabla → tarjeta apilada en móvil.
- [x] Tablas con `min-width` (Panel: 860px) → contenedor con `overflow-x:auto` y columnas prioritarias visibles.
- [x] `inputMode="decimal"` en los 47 campos numéricos; formateo de miles en vivo en los campos de dinero.
- [x] Etiquetas `aria-` en botones de ícono y estados de carga (hoy: 3 de 39 pantallas).
- [x] `SyncManager` — que la barra inferior de sincronización no tape la barra de navegación móvil.

**Verificación:** recorrido completo en 360×640 sin scroll horizontal en ninguna pantalla.

---

## F7 · Lenguaje y ayuda

- [x] `components/ui/help-tip.tsx` — signo de interrogación con explicación en lenguaje de finca.
- [x] Glosario en Panel, Inteligencia y Reportes: GMD, IEP, carga animal, YTD, NDT, PC, curva de Wood, margen neto.
- [x] "Biomasa estimada" → **"Kilos de ganado en pie"** (no "vendidos": el dato es la suma del último peso de los animales VIVOS, no ventas; ver bitácora F7).
- [x] "Peritajes" → "Actas".
- [x] "Inteligencia de negocio" → "Cómo va el hato" (venía hecho de F2; en F7 se remató la propia pantalla: pestañas y texto de cabecera).
- [x] Desambiguar "Lote": *lote de animales* / *lote del medicamento* / *grupo en potrero*.
- [x] Triaje del Panel: dar destino a "Otras alertas".
- [x] Página de perfil: nombre, teléfono, contraseña.
- [x] Ocultar el campo "Servidor" del login tras cinco toques en el logo (APK).

---

## F8 · Verificación y despliegue

⚠️ Trampas conocidas del CI: hace falta `prisma generate` + build de `packages/shared`; los `tsbuildinfo` versionados hacen que `tsc` salga 0 **sin emitir** `dist`.

- [ ] `pnpm -r typecheck` y `pnpm -r lint`.
- [ ] `pnpm --filter api test` — los 21 specs verdes + nuevos de import, traslado y retiro en ordeño.
- [ ] `pnpm preflight` → `pnpm deploy` → `pnpm verify`.
- [ ] Prueba de humo por curl: login demo, importar CSV, trasladar, ordeñar, cerrar sesión de ordeño, vender.
- [ ] Actualizar Trello: mover a Done las cards que cierre esta corrida.

---

## Tamaño y riesgo

| Fase | Alcance | Riesgo |
|------|---------|--------|
| F0 Primitivos | 6 archivos, propaga a 41 | Bajo |
| F1 Avisos | 2 nuevos + 10 sitios | Bajo |
| F2 Navegación | 4 archivos | Bajo |
| F3 Registro rápido | 1 nuevo + enganches | Bajo |
| F4 Datos y API | schema + migración + 6 endpoints | **Alto — migración** |
| F5 Pantallas | 7 páginas grandes | Medio |
| F6 Móvil | ~40 sitios mecánicos | Bajo |
| F7 Lenguaje | disperso | Bajo |
| F8 Verificación | — | Medio |

El único punto que puede obligar a parar es la migración de F4. Todo lo demás es
continuo.
