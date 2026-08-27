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
  },

  server: {
    // El API vive en otro origen que el de la app: hay que permitirlo
    // explícitamente o el WebView bloquea las peticiones como contenido mixto.
    // Se completa en tiempo de compilación desde CAPACITOR_SERVER_HOSTNAME.
    ...(process.env.CAPACITOR_SERVER_HOSTNAME
      ? { allowNavigation: [process.env.CAPACITOR_SERVER_HOSTNAME] }
      : {}),
  },
};

export default config;
