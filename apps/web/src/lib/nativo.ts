/**
 * Ciclo de vida de la app nativa (Capacitor): primer plano, red, botón atrás,
 * barra de estado y pantalla de bienvenida.
 *
 * En la web nada de esto se ejecuta (iniciarNativo sale de inmediato): la PWA
 * sigue con los eventos del navegador de siempre.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { esAppNativa } from './servidor';
import { comprobarConexion } from './connectivity';

/** Verde del encabezado móvil (lienzo «AgroTech móvil»). */
export const VERDE_ENCABEZADO = '#22361c';

// ─── Volver a operar: primer plano y red recuperada ─────────────────────────

const alReactivarse = new Set<() => void>();

/**
 * Suscribe a "la app volvió a poder trabajar": volvió a primer plano o el
 * sistema avisó que hay red. Es el momento de vaciar la cola.
 *
 * Por qué no basta con el evento `online` del navegador: con la app en segundo
 * plano iOS congela la WebView y el evento se pierde; al volver, `online` ya
 * era true y nadie dispara la sincronización. El ganadero apuntó sin señal,
 * llegó a la casa, abrió la app… y los datos seguían en el teléfono.
 */
export function alReactivar(cb: () => void): () => void {
  alReactivarse.add(cb);
  return () => alReactivarse.delete(cb);
}

async function reactivar() {
  // Primero se confirma contra el servidor (connectivity no le cree a ciegas
  // al sistema) y después se avisa: así quien vacía la cola ve el estado real.
  await comprobarConexion();
  alReactivarse.forEach((cb) => cb());
}

// ─── Botón atrás de Android ─────────────────────────────────────────────────

/** Pantallas donde "atrás" sale de la app: no hay nada detrás de ellas. */
const RAICES = new Set(['/', '/dashboard', '/login', '/servidor', '/onboarding']);

export type AccionAtras = 'cerrar-dialogo' | 'salir' | 'atras' | 'inicio';

/**
 * Qué hace el botón atrás. Puro para poder probarlo sin teléfono.
 *
 *  1. Un diálogo u hoja abierta se cierra (como en cualquier app Android).
 *  2. En una raíz (Panel, Entrar…) la app se minimiza.
 *  3. Si hay historial dentro de la app, se retrocede.
 *  4. Si se entró directo a una pantalla interna (p. ej. desde una
 *     notificación), atrás lleva al Panel en vez de cerrar la app de golpe.
 */
export function decidirAtras(e: { ruta: string; idx: number; dialogoAbierto: boolean }): AccionAtras {
  if (e.dialogoAbierto) return 'cerrar-dialogo';
  const ruta = e.ruta.replace(/\/+$/, '') || '/';
  if (RAICES.has(ruta)) return 'salir';
  return e.idx > 0 ? 'atras' : 'inicio';
}

function hayDialogoAbierto(): boolean {
  return !!document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
}

function cerrarDialogo() {
  // Los diálogos y hojas son de Radix: se cierran con Escape, igual que con
  // teclado. Así no hay que registrar cada diálogo en un sitio central.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

interface NavegadorMinimo {
  navigate: {
    (to: number): unknown;
    (to: string, opts?: { replace?: boolean }): unknown;
  };
}

// ─── Arranque ───────────────────────────────────────────────────────────────

let iniciado = false;

export async function iniciarNativo(router: NavegadorMinimo): Promise<void> {
  if (iniciado || !esAppNativa()) return;
  iniciado = true;

  // Texto claro sobre el encabezado verde. En Android además se pinta la
  // franja; en iOS la WebView ya va por debajo (viewport-fit=cover + áreas
  // seguras en index.css) y el verde lo pone el propio encabezado.
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: VERDE_ENCABEZADO });
    }
  } catch {
    /* plugin no disponible: no es motivo para no arrancar */
  }

  void App.addListener('resume', () => void reactivar());
  void Network.addListener('networkStatusChange', (s) => {
    if (s.connected) void reactivar();
  });

  void App.addListener('backButton', () => {
    // React Router guarda la posición en el historial en history.state.idx.
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    const accion = decidirAtras({ ruta: window.location.pathname, idx, dialogoAbierto: hayDialogoAbierto() });
    if (accion === 'cerrar-dialogo') cerrarDialogo();
    else if (accion === 'atras') void router.navigate(-1);
    else if (accion === 'inicio') void router.navigate('/dashboard', { replace: true });
    // Minimizar y no matar: la sesión y la cola en memoria siguen al volver.
    else void App.minimizeApp();
  });
}

/**
 * Oculta la pantalla de bienvenida cuando ya hay algo que mostrar (sesión
 * resuelta). capacitor.config la oculta sola a los 3 s por si algo falla antes.
 */
export function ocultarBienvenida(): void {
  if (!esAppNativa()) return;
  void SplashScreen.hide().catch(() => undefined);
}
