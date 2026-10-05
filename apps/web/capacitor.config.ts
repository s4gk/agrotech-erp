import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Empaquetado nativo de la app.
 *
 * Capacitor mete el MISMO build de la web dentro de una envoltura nativa: no
 * hay un segundo código que mantener. Lo que añade es lo que un navegador no
 * alcanza — Bluetooth con lectores RFID en iPhone, notificaciones fiables,
 * sincronización en segundo plano y presencia en las tiendas.
 *
 * ── El detalle que rompe todo si se olvida ───────────────────────────────────
 * Dentro de la envoltura la app se sirve desde un origen local
 * (`https://localhost` en Android), NO desde el servidor. Una ruta relativa
 * como `/api/v1` apuntaría a la propia app y el servidor quedaría inalcanzable.
 * Por eso el paquete nativo se compila con `VITE_API_BASE_URL` apuntando al
 * servidor real; ver `apps/web/src/lib/api-client.ts`.
 */
const config: CapacitorConfig = {
  appId: 'co.agrotech.erp',
  appName: 'AgriTech',
  webDir: 'dist',

  android: {
    // El WebView pide un origen seguro para registrar el service worker y para
    // Web Bluetooth, igual que un navegador. `https` local lo garantiza.
    androidScheme: 'https',

    // ⚠️ TEMPORAL — se quita el día que el servidor tenga HTTPS.
    //
    // La app se sirve desde `https://localhost` y el API todavía vive en
    // `http://…`. El WebView bloquea eso como contenido mixto y toda petición
    // moría antes de salir: la pantalla decía "error del servidor" sin más.
    //
    // Permitirlo abre una ventana real —el tráfico con el API viaja sin cifrar
    // y alguien en la misma red Wi-Fi de la finca podría leerlo— y por eso va
    // acompañado de `network_security_config.xml`, que restringe el tráfico sin
    // cifrar a UN host concreto en vez de a todo internet.
    allowMixedContent: true,
  },

  server: {
    // El API vive en otro origen que el de la app: hay que permitirlo
    // explícitamente o el WebView bloquea las peticiones como contenido mixto.
    // Se completa en tiempo de compilación desde CAPACITOR_SERVER_HOSTNAME.
    ...(process.env.CAPACITOR_SERVER_HOSTNAME
      ? { allowNavigation: [process.env.CAPACITOR_SERVER_HOSTNAME] }
      : {}),

    // ⚠️ SOLO DESARROLLO — recarga en vivo desde la Mac (scripts/ios-dev.sh).
    // Con CAP_SERVER_URL la app NO usa el build empaquetado: carga la web del
    // Vite de desarrollo a través del túnel https, y cada cambio se ve en el
    // iPhone al guardar. Nunca se compila para TestFlight con esto puesto: la
    // app dependería de un túnel que muere al cerrar la terminal.
    ...(process.env.CAP_SERVER_URL ? { url: process.env.CAP_SERVER_URL, cleartext: false } : {}),
  },
};

export default config;
