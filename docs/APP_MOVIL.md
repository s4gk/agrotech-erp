# App móvil — estado y camino a la envoltura nativa

## Dónde estamos

`apps/web` **ya es una PWA**, no solo un sitio adaptado. Lo que existe hoy:

| Pieza | Estado | Dónde |
|---|---|---|
| Manifiesto e íconos, `display: standalone` | ✅ | `vite.config.ts` |
| Service worker con precache del shell | ✅ | generado por `vite-plugin-pwa` |
| Cola de escrituras offline (IndexedDB) | ✅ | `lib/offline-queue.ts` |
| Sincronizador al recuperar señal | ✅ | `components/pwa/SyncManager.tsx` |
| Captura offline en campo | ✅ pesajes, salud, reproducción | `hooks/use{Weights,Health,Reproduction}.ts` |
| Cachés de datos persistidas | ✅ | `lib/query-persister.ts` |
| Layout usable a 390px | ✅ 16/16 páginas | `pnpm audit:mobile` |
| Áreas seguras (notch) | ✅ | `index.css` + `viewport-fit=cover` |
| Base del API configurable | ✅ | `VITE_API_BASE_URL` |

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
