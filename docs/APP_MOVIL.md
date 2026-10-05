# App móvil — estado y camino a la envoltura nativa

## Dónde estamos

`apps/web` **ya es una PWA**, no solo un sitio adaptado. Lo que existe hoy:

| Pieza | Estado | Dónde |
|---|---|---|
| Manifiesto e íconos, `display: standalone` | ✅ | `vite.config.ts` |
| Service worker con precache del shell | ✅ | generado por `vite-plugin-pwa` |
| Cola de escrituras offline (IndexedDB) | ✅ sin descartes, idempotente | `lib/offline-queue.ts` |
| Sincronizador al recuperar señal | ✅ | `components/pwa/SyncManager.tsx` |
| Captura offline en campo | ✅ las 8 del registro rápido, alta, estado, baja, tareas, ventas, turno de ordeño | ver «Sin señal» abajo |
| RFID resuelto en el teléfono | ✅ | `lib/rfid-local.ts`, `hooks/useRfid.ts` |
| Cachés de datos persistidas | ✅ campo + consulta | `lib/query-persister.ts` |
| «Descargar finca» y Pendientes | ✅ | `/pendientes` |
| Layout usable a 390px | ✅ 16/16 páginas | `pnpm audit:mobile` |
| Áreas seguras (notch) | ✅ | `index.css` + `viewport-fit=cover` |
| Servidor elegido en el teléfono (código / QR / dirección) | ✅ | `/servidor`, `lib/servidor.ts` |

**Decisión deliberada:** el service worker **no** cachea `/api`. Las peticiones
van con Bearer y cookie de refresh; cachearlas dejaría tokens y datos en el
disco del teléfono. El offline de datos se resuelve con la cola explícita.

## Lo que la bloquea hoy

**No hay HTTPS.** Sin contexto seguro el navegador **no registra el service
worker** (salvo en localhost). Consecuencias:

- no se puede instalar como app,
- abrirla sin señal muestra una pantalla en blanco (no hay shell cacheado),
- la cola offline solo funciona con la pestaña abierta,
- Web Bluetooth (lectores RFID) no está disponible.

Es el **mismo dominio** que bloquea el webhook de WhatsApp y el TLS de la Fase 1.
Un trámite destraba las tres cosas.

## Verificar que sigue siendo usable en un teléfono

```bash
pnpm audit:mobile
```

Carga cada página en Chromium a 390px (iPhone 14), **abre los formularios** y
mide. Detecta dos defectos distintos:

1. **Desborde** — algo se sale del viewport y la página se arrastra de lado.
2. **Controles estrechos** — el caso de `grid-cols-4` en un teléfono. CSS Grid
   *no* desborda: encoge las columnas. La página se ve perfecta en una captura
   y los campos quedan de 66px, donde no cabe ni "387.5".

> El segundo es el que importa y el que casi se nos pasa: la primera versión de
> esta auditoría solo medía desbordamiento y daba **16/16 en verde con la app
> inservible**. Un verificador que nunca ha fallado no prueba nada — antes de
> confiar en él, correrlo contra el código roto y ver que falla.

Umbrales: un campo donde se **escribe** necesita ≥110px; un **desplegable** solo
muestra la opción elegida y se lee bien desde 90px. Exigirle lo mismo a los dos
inventa defectos donde no los hay.

## Camino a la envoltura nativa (Capacitor)

Capacitor envuelve **esta misma PWA**: no se reescribe nada, no aparece un
tercer código que mantener. Lo que añade y la web no alcanza:

- **Bluetooth con lectores RFID en iPhone** (Web Bluetooth no existe en Safari)
- Notificaciones push confiables en iOS
- Sincronización en segundo plano con la app cerrada
- Presencia en App Store y Play

### Ya resuelto para ese día

- **Base del API configurable.** Era el bloqueador nº 1 y ya está: dentro de
  Capacitor la app se sirve desde `capacitor://localhost`, así que un
  `baseURL: '/api/v1'` relativo apuntaría a sí misma y el API quedaría
  inalcanzable. Ahora se fija con `VITE_API_BASE_URL` al compilar el paquete
  nativo, y la web sigue usando la ruta relativa sin cambios.
- **Áreas seguras** puestas desde ya, para no descubrir el notch el día del
  empaquetado.

### Lo que hay que decidir antes de empacar

1. **La sesión de refresh es una cookie.** En una webview nativa las cookies de
   otro origen son poco fiables (iOS las bloquea con ITP). Habrá que mover el
   refresh token a almacenamiento seguro nativo (Keychain / Keystore) y mandarlo
   en la cabecera. **Es un cambio con implicaciones de seguridad: se diseña, no
   se improvisa.**
2. **Firma y cuentas de tienda.** Apple Developer (99 USD/año) y Google Play
   (25 USD una vez). Trámite, no desarrollo, y tarda.
3. **Qué lectores RFID usa el cliente**, marca y modelo. De eso depende el
   plugin BLE y si hace falta un adaptador propio.

### Orden recomendado

1. Dominio y HTTPS → la PWA se vuelve instalable y offline de verdad
2. Usarla un tiempo como PWA instalada en el campo
3. Empacar con Capacitor **solo cuando** aparezca el primer lector BLE en
   iPhone, o el primer cliente que exija verla en la tienda

Empacar antes de tener HTTPS es trabajar dos veces: la envoltura hereda los
mismos problemas y encima añade el ciclo de revisión de las tiendas.

## Sin señal (Fases 1–3 del plan, rama `app/datos-offline`)

Lo que cambió y por qué importa en el potrero:

- **Nada se descarta solo.** Un 401 al sincronizar (la sesión venció tras días
  sin señal) pausa la cola y pide entrar de nuevo; antes tiraba el dato. Un
  rechazo del servidor queda en **Pendientes** con el motivo, y solo una persona
  lo reintenta o lo descarta.
- **Idempotencia.** Cada escritura lleva `clientRequestId` (UUID del teléfono);
  el API guarda la respuesta (`client_requests`) y un reintento devuelve lo ya
  guardado. Requiere la migración `20261005200000_client_requests`.
- **Ids del teléfono.** El alta de animal y la apertura del turno de ordeño
  llevan id generado en el cliente: el pesaje del ternero nuevo o los litros del
  turno abierto sin señal se encolan detrás y la cola no los adelanta.
- **Cerrar sesión** avisa si hay pendientes y los conserva marcados con su
  cuenta; nunca suben con otra cuenta.
- **Descargar finca** (menú de usuario → *Trabajo sin señal*) baja hato,
  chapetas RFID, potreros, tareas, ordeño, clientes y alertas, con la fecha.

**Orden de despliegue:** primero el API con la migración, luego el web. El web
sabe hablar con un API viejo (si rechaza `clientRequestId` reintenta sin él),
pero el alta de animal con id del teléfono, el turno de ordeño sin señal y el
índice de chapetas necesitan el API nuevo.

## Elegir servidor (una sola app para todos los clientes)

La app instalada (Capacitor) sin servidor guardado abre **«¿A qué finca te
conectas?»** (`/servidor`): QR, código de finca o dirección. Antes de guardar
pregunta `GET /api/v1/servidor` (público, devuelve `{ app: 'agrotech-erp' }`).
La web servida desde el propio servidor no pregunta nada (ruta relativa).

- **QR:** la dirección tal cual (`https://finca.ejemplo.co`) o
  `agrotech://servidor?url=https%3A%2F%2Ffinca.ejemplo.co`. Cualquier generador
  de QR sirve. Se lee de una foto (cámara del teléfono), sin plugin nativo.
- **Código:** solo si se compila con `VITE_SERVIDOR_PLANTILLA`, p. ej.
  `https://{codigo}.agrotech.co/api/v1`. Sin dominio todavía, va apagado.
- El servidor tiene que permitir el origen de la app en CORS (`capacitor://localhost`
  y `https://localhost` ya están en `main.ts`).

## iPhone: de la Mac a TestFlight

Requisitos en la Mac: Xcode (App Store), CocoaPods (`sudo gem install cocoapods`
o `brew install cocoapods`), Node 20 + pnpm 9, el repo clonado. Para TestFlight
además: **cuenta Apple Developer** (99 USD/año) y el servidor con **HTTPS** —
iOS bloquea `http://` (App Transport Security) y no hay `allowMixedContent`
como en Android.

### 1. Probar en tu iPhone con recarga en vivo (desarrollo)

En este servidor:

```bash
./scripts/ios-dev.sh          # Vite + túnel https; imprime la URL y los comandos
```

En la Mac (con el iPhone conectado por cable y en modo desarrollador:
Ajustes → Privacidad y seguridad → Modo de desarrollador):

```bash
cd agrotech/apps/web
pnpm install
pnpm build                                        # la primera vez
CAP_SERVER_URL=https://<url-del-túnel> npx cap sync ios
CAP_SERVER_URL=https://<url-del-túnel> npx cap run ios   # elige el iPhone
```

La app carga la web del Vite del servidor: cada cambio guardado se ve en el
iPhone. La primera vez Xcode pide un *Team* para firmar: en
`npx cap open ios` → target **App** → *Signing & Capabilities* → elige tu
Apple ID (sirve una cuenta gratuita para tu propio teléfono, 7 días).

Al terminar: `npx cap sync ios` **sin** `CAP_SERVER_URL`. Nunca subas a
TestFlight una compilación con `CAP_SERVER_URL`: dependería del túnel.

### 2. Compilación de verdad (la que se instala sin túnel)

```bash
cd agrotech/apps/web
pnpm build                    # sin VITE_API_BASE_URL: la app preguntará el servidor
npx cap sync ios
npx cap open ios              # Xcode
```

En Xcode: target **App** → *General*: versión (`1.0.0`) y build (súbelo en
cada envío) → *Signing*: el Team de la cuenta de desarrollador. Prueba en el
iPhone con ▶.

### 3. TestFlight

1. En [App Store Connect](https://appstoreconnect.apple.com) crea la app con el
   Bundle ID `co.agrotech.erp` (el de `capacitor.config.ts`).
2. En Xcode: destino **Any iOS Device (arm64)** → *Product → Archive*.
3. En el Organizador: *Distribute App → App Store Connect → Upload*.
4. En App Store Connect → *TestFlight*: cuando termine el procesamiento
   (10–30 min), agrega probadores internos (hasta 100, sin revisión de Apple)
   o un grupo externo (requiere una revisión corta).
5. Los probadores instalan **TestFlight** desde la App Store y aceptan la
   invitación. Al abrir AgriTech: «¿A qué finca te conectas?» → QR del servidor.

### Lista de pruebas manuales (iPhone y Android)

- Elegir servidor por QR (foto) y por dirección; dirección mala → mensaje claro.
- Entrar, «Descargar finca», modo avión.
- Sin señal: pesaje, vacuna, parto, venta, alta de animal y su pesaje, abrir
  turno de ordeño y apuntar litros, cerrar turno, marcar tarea hecha.
- Lector RFID: chapeta conocida (resuelve sin señal) y desconocida (ofrece alta).
- Quitar modo avión: todo sube en orden; Pendientes queda vacío.
- Cerrar sesión con pendientes: avisa y conserva; entrar con otra cuenta no los sube.

## Notificaciones push (andamiaje listo, faltan credenciales)

Qué hay:

- **API** — tabla `device_tokens` (migración `20261006100000_device_tokens`,
  **sin aplicar**), `POST /api/v1/devices` `{ token, platform }` y
  `DELETE /api/v1/devices/:token` (cada usuario los suyos), y `PushService`
  (`modules/push`) con `enviarAUsuarios` / `enviarAOrganizacion`. Android va
  por **FCM HTTP v1**; iOS **directo a APNs** (la app no lleva el SDK de
  Firebase: en iPhone el plugin entrega el token de APNs). **Sin credenciales
  no falla**: cada envío queda en el log (`[push sin credenciales] …`) y se
  cuenta como omitido. Un token que el servicio da por muerto se borra solo.
  Todavía ningún módulo llama a `PushService`: el primer candidato son las
  alertas (`notifications/alerts.generator.ts`) y los retiros ICA.
- **App** — `lib/push.ts`. El permiso **no** se pide al abrir: se pide desde la
  tarjeta «Avisos en este teléfono» de la pantalla **Más**, cuando la persona
  toca *Activar* (en iOS un "no" es para siempre). Si el permiso ya estaba
  dado, el token se registra en silencio al entrar. Al cerrar sesión se borra.
  Tocar un aviso con `datos.ruta` (solo rutas internas) abre esa pantalla.

### Credenciales que faltan y dónde van

| Plataforma | Qué | Dónde se saca | Dónde va |
|---|---|---|---|
| Android | `google-services.json` | Consola de Firebase → proyecto → app Android `co.agrotech.erp` | `apps/web/android/app/google-services.json` (el Gradle ya lo detecta) y compilar la web con `VITE_PUSH_ANDROID=1` |
| Android (servidor) | JSON de cuenta de servicio | Firebase → Configuración del proyecto → Cuentas de servicio → *Generar nueva clave privada* | Fuera del repo (p. ej. `/home/dev/secrets/firebase.json`) y `FCM_SERVICE_ACCOUNT_FILE=` en `apps/api/.env` |
| iOS | Capacidad *Push Notifications* | Xcode → target **App** → *Signing & Capabilities* → **+ Capability** (requiere cuenta Apple Developer de pago) | Xcode crea `App.entitlements` con `aps-environment` |
| iOS (servidor) | Clave `.p8` de APNs + Key ID + Team ID | developer.apple.com → *Certificates, IDs & Profiles* → *Keys* → **+** con *Apple Push Notifications service* | Fuera del repo y `APNS_KEY_FILE=`, `APNS_KEY_ID=`, `APNS_TEAM_ID=` (y `APNS_PRODUCTION=false` solo para compilaciones de depuración de Xcode) |

Por qué Android va apagado sin `VITE_PUSH_ANDROID=1`: sin
`google-services.json` el `register()` del plugin **cierra la app** ("Default
FirebaseApp is not initialized"). Por qué la capacidad Push de iOS no viene
puesta: una cuenta gratuita de Apple no la permite y rompería la firma para
probar en el propio iPhone; sin ella el registro falla con un error controlado.

Las variables están en `.env.example`. Tras ponerlas: reiniciar el API; el log
de arranque dice `Push: Android FCM, iOS APNs`.
