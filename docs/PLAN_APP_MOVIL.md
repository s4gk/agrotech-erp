# Plan — App móvil AgriTech (offline + nativa)

Fecha: 2026-10-05. Complementa `docs/APP_MOVIL.md` (estado de la PWA) y
`PLAN_PRODUCCION.md`.

## Decisiones tomadas

- **Una sola base de código.** La app nativa es `apps/web` envuelta con
  Capacitor 7 (`apps/web/android`, `apps/web/ios`). No se reescribe en nativo.
- **Una sola app en las tiendas para todos los clientes.** Como cada cliente
  tiene su propio servidor (single-tenant), la app pregunta a cuál conectarse
  la primera vez (código de finca o QR) en vez de traer la URL fija al compilar.
- **Offline de verdad para el trabajo de campo** (nivel 1); consulta offline
  para lo del dueño (nivel 2); lo de escritorio queda accesible pero sin diseño
  móvil dedicado (nivel 3).
- **Diseño móvil** = lienzo aprobado «AgroTech móvil» (encabezado verde con
  curva, tarjeta translúcida, fondo menta, pastillas lima, barra flotante).
  Solo por debajo de `md`; el escritorio no cambia.

## Niveles de contenido

| Nivel | Qué | Offline |
|---|---|---|
| 1 Campo | Registro rápido (8 acciones), RFID, animales + ficha, tareas, potreros/rotar lote, abrir turno de ordeño | Captura y consulta completas |
| 2 Consulta | Panel, alertas y retiros ICA, resumen de ordeño, ventas (lista + registrar), cartera, indicadores, notificaciones | Consulta con último dato descargado |
| 3 Escritorio | Reportes/export, finanzas/IVA, compras, socios, cumplimiento ICA, actas, lotes/faenas, genealogía, editor de contornos, insumos, nutrición, personal, ajustes | Requiere señal |

## Fases

### Fase 1 — No perder datos (rama `app/datos-offline`)
1. Un 401 al sincronizar NO descarta la entrada: se pausa la cola, se pide
   entrar de nuevo y se reanuda. Igual para 403 por sesión vencida.
2. Cerrar sesión con cola pendiente avisa y no la borra en silencio.
3. Idempotencia en toda escritura encolable: `clientRequestId` (UUID del
   cliente) en el payload; el API deduplica (unique por organización) y
   devuelve el registro existente en vez de duplicar.
4. Tests (jest en API, vitest/unit en web donde exista) de cada caso.

### Fase 2 — Captura completa sin señal (`app/datos-offline`)
1. Encolables: nuevo animal, parto, venta simple, tarea hecha, cambio de estado.
2. Abrir turno de ordeño sin servidor: id generado en el cliente; los litros
   cuelgan de ese id; el API acepta el id del cliente.
3. RFID resuelto en el teléfono: índice local EPC → animal desde la caché de
   animales; si no está, se encola el alta pendiente.
4. Orden y dependencias en la cola (animal nuevo antes que su pesaje).

### Fase 3 — Consulta offline y descarga (`app/datos-offline`)
1. Persistir potreros, tareas, alertas/retiros, resumen de ordeño y cartera.
2. «Descargar finca para trabajar sin señal» con fecha de última descarga.
3. Pantalla «Pendientes por subir»: qué falta, qué falló y por qué, reintentar.

### Fase 4 — Diseño móvil (rama `app/ui-movil`)
Aplicar el lienzo a la app real por debajo de `md`: tokens móviles, armazón
(encabezado verde, barra flotante con + lima, menú «Más» en cuadrícula),
Panel, Animales, Ficha, Tareas, Ordeño, Ventas, Mapa, RFID, Entrar.

### Fase 5 — Nativa (`app/datos-offline`)
1. Elegir servidor en tiempo de ejecución (código / QR / URL), guardado en el
   dispositivo; `api-client` lo lee en vez de `VITE_API_BASE_URL` fijo.
2. `scripts/ios-dev.sh`: túnel https + `server.url` temporal para recarga en
   vivo desde la Mac (`npx cap run ios`).
3. Documentar en `docs/APP_MOVIL.md` el flujo Mac/Xcode/TestFlight.

### Fase 6 — Pruebas
Unit + Playwright a 390px con el navegador en offline (registrar, recargar,
volver a línea, verificar en el API). Lista de pruebas manuales en iPhone y
Android.

## Bloqueado por trámites del negocio (no lo hacen los agentes)
- Dominio + HTTPS en cada servidor (Caddyfile listo). iOS lo exige.
- Cuenta Apple Developer (99 USD/año) → TestFlight / App Store; CI macOS.
- Cuenta Google Play (25 USD) → ficha de la app.
- Push: Firebase (FCM) + clave APNs.
- Modelo exacto del lector RFID Bluetooth → plugin BLE nativo.

## Reglas para trabajar (seguridad de producción)
- Producción corre desde `/home/dev/agrotech` (PM2: `apps/api/dist`,
  `serve-web.js` sirve `apps/web/dist`). **No tocar esa carpeta.**
- **No aplicar migraciones** a la base `agrotech_dev` (es producción): crear
  la carpeta de migración con su SQL y dejarla para revisión.
- No reiniciar PM2, no hacer deploy, no `git push`.
- Probar con vite dev en un puerto propio (5191 datos, 5192 UI); las
  escrituras de prueba solo en la organización demo (demo@agrotech.co).
