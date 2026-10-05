/**
 * Notificaciones push en la app nativa (@capacitor/push-notifications).
 *
 * El permiso NO se pide al abrir la app: un "¿Permitir notificaciones?" sin
 * contexto en la primera pantalla se rechaza casi siempre, y en iOS ese "no"
 * es para siempre (solo se revierte desde Ajustes del teléfono). Se pide
 * cuando la persona toca «Activar» en la tarjeta de avisos (pantalla Más),
 * sabiendo para qué es. Si ya lo había dado, se registra en silencio al
 * arrancar (el token puede rotar).
 *
 * En la web no hace nada: la PWA no tiene push (decisión deliberada, ver
 * docs/APP_MOVIL.md).
 */
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { esAppNativa } from './servidor';
import { apiClient } from './api-client';

/** Token de push de este teléfono, para borrarlo del servidor al salir. */
const CLAVE_TOKEN = 'agrotech.push-token';
/** La persona dijo «Ahora no»: no se le vuelve a ofrecer en la tarjeta. */
const CLAVE_DESCARTADO = 'agrotech.push-descartado';

type Plataforma = 'ios' | 'android';
type Enviar = (metodo: 'post' | 'delete', url: string, body?: unknown) => Promise<unknown>;

const enviarApi: Enviar = (metodo, url, body) =>
  metodo === 'post' ? apiClient.post(url, body) : apiClient.delete(url);

/**
 * ¿Se puede usar push en esta compilación?
 *
 * Android exige Firebase dentro del APK (google-services.json). Sin él,
 * `register()` revienta la app ("Default FirebaseApp is not initialized"), así
 * que en Android va apagado hasta compilar con VITE_PUSH_ANDROID=1 y el
 * archivo puesto (docs/APP_MOVIL.md). En iOS, sin la capacidad Push en Xcode,
 * el registro falla con un error controlado y la app sigue.
 */
export function pushDisponible(): boolean {
  if (!esAppNativa()) return false;
  const p = Capacitor.getPlatform();
  if (p === 'ios') return true;
  return p === 'android' && import.meta.env.VITE_PUSH_ANDROID === '1';
}

export type EstadoAvisos = 'no-disponible' | 'preguntar' | 'activos' | 'bloqueados';

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (!pushDisponible()) return 'no-disponible';
  try {
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === 'granted') return 'activos';
    if (receive === 'denied') return 'bloqueados';
    return 'preguntar';
  } catch {
    return 'no-disponible';
  }
}

export function avisosDescartados(): boolean {
  try {
    return localStorage.getItem(CLAVE_DESCARTADO) === '1';
  } catch {
    return false;
  }
}

export function descartarAvisos(): void {
  try {
    localStorage.setItem(CLAVE_DESCARTADO, '1');
  } catch {
    /* sin almacenamiento: se volverá a ofrecer, no pasa nada */
  }
}

let escuchando = false;

/**
 * Escucha el token y los toques en una notificación. Una sola vez por sesión
 * de la app. `abrir` navega a la ruta que traiga el aviso (`datos.ruta`).
 */
async function escuchar(abrir: (ruta: string) => void, enviar: Enviar) {
  if (escuchando) return;
  escuchando = true;
  if (Capacitor.getPlatform() === 'android') {
    // El canal que nombra AndroidManifest.xml (default_notification_channel_id).
    // El nombre es lo que la persona ve en Ajustes → Notificaciones.
    await PushNotifications.createChannel({
      id: 'avisos',
      name: 'Avisos de la finca',
      description: 'Alertas del hato, retiros ICA y tareas',
      importance: 4,
    }).catch(() => undefined);
  }
  await PushNotifications.addListener('registration', async ({ value }) => {
    try {
      await enviar('post', '/devices', { token: value, platform: Capacitor.getPlatform() as Plataforma });
      localStorage.setItem(CLAVE_TOKEN, value);
    } catch {
      /* sin señal: se reintenta en el próximo arranque (registrarSiYaPermitido) */
    }
  });
  await PushNotifications.addListener('registrationError', (e) => {
    // Típico en iOS sin la capacidad Push en Xcode: no rompe nada.
    console.warn('[push] registro fallido:', e.error);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const ruta = (notification.data as { ruta?: unknown } | undefined)?.ruta;
    // Solo rutas internas: un aviso no puede sacar a la app a otro sitio.
    if (typeof ruta === 'string' && ruta.startsWith('/') && !ruta.startsWith('//')) abrir(ruta);
  });
}

/** Al arrancar con sesión: si el permiso ya estaba dado, registra sin preguntar. */
export async function registrarSiYaPermitido(
  abrir: (ruta: string) => void,
  enviar: Enviar = enviarApi,
): Promise<void> {
  if ((await estadoAvisos()) !== 'activos') return;
  await escuchar(abrir, enviar);
  await PushNotifications.register();
}

/**
 * Lo llama SOLO un toque de la persona («Activar avisos»). Devuelve el estado
 * final para que la tarjeta muestre lo que pasó.
 */
export async function activarAvisos(
  abrir: (ruta: string) => void,
  enviar: Enviar = enviarApi,
): Promise<EstadoAvisos> {
  if (!pushDisponible()) return 'no-disponible';
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== 'granted') return receive === 'denied' ? 'bloqueados' : 'preguntar';
  await escuchar(abrir, enviar);
  await PushNotifications.register();
  return 'activos';
}

/**
 * Al cerrar sesión: que este teléfono deje de recibir los avisos de esa
 * cuenta. Va ANTES del logout (necesita el access token). Sin señal no se
 * puede avisar al servidor; si entra otra persona en el teléfono, su registro
 * reasigna el token (unique en el servidor) y los avisos dejan de llegar al
 * anterior.
 */
export async function olvidarDispositivo(enviar: Enviar = enviarApi): Promise<void> {
  let token: string | null = null;
  try {
    token = localStorage.getItem(CLAVE_TOKEN);
  } catch {
    return;
  }
  if (!token) return;
  try {
    await enviar('delete', `/devices/${encodeURIComponent(token)}`);
    localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* ver arriba */
  }
}

/** Solo para tests. */
export function _reiniciarParaTests(): void {
  escuchando = false;
}
