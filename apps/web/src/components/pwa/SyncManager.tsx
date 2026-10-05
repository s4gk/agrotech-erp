import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw, Check, WifiOff, LogIn, AlertTriangle } from 'lucide-react';
import { clearAuthRequired, flushQueue } from '@/lib/offline-queue';
import { toast } from '@/components/ui/toast';
import { useQueueState } from '@/hooks/useOfflineQueue';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useAuthStore } from '@/store/auth.store';
import { isOnline } from '@/lib/connectivity';
import { alReactivar } from '@/lib/nativo';

/** Navega sin Router: este componente vive fuera del RouterProvider. */
function irA(path: string) {
  if (window.location.pathname === path) return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

// Barra de estado única: maneja el banner offline + la sincronización de la cola.
// Se monta global. Vacía cuando hay conexión y no hay nada pendiente.
export function SyncManager() {
  const qc = useQueryClient();
  const online = useOnlineStatus();
  const { pending, failed, authRequired } = useQueueState();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [syncing, setSyncing] = useState(false);
  const [justSynced, setJustSynced] = useState(0);

  const doFlush = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await flushQueue();
      if (res.synced > 0) {
        res.invalidate.forEach((key) => qc.invalidateQueries({ queryKey: [key] }));
        setJustSynced(res.synced);
        setTimeout(() => setJustSynced(0), 4000);
      }
      // Lo que el servidor rechaza YA NO se descarta: queda en Pendientes con
      // el motivo. Pero el ganadero tiene que enterarse ahora, no al cuadrar
      // el mes.
      if (res.failedLabels.length > 0) {
        const n = res.failedLabels.length;
        const detalle = res.failedLabels.slice(0, 3).join(', ');
        const resto = n > 3 ? ` y ${n - 3} más` : '';
        toast.error(`El servidor no aceptó: ${detalle}${resto}. Revísalo en Pendientes.`, {
          duration: 12000,
          action: { label: 'Ver', onClick: () => irA('/pendientes') },
        });
      }
    } finally {
      setSyncing(false);
    }
  }, [qc]);

  // Sincroniza al cargar y cuando vuelve la conexión
  useEffect(() => {
    if (online) void doFlush();
  }, [online, doFlush]);

  // App nativa: al volver a primer plano o al avisar el sistema que hay red.
  // Ahí `online` puede no cambiar (ya era true antes de dormir) y el efecto de
  // arriba no se dispara. En la web no llega nunca (ver lib/nativo).
  useEffect(
    () =>
      alReactivar(() => {
        if (isOnline()) void doFlush();
      }),
    [doFlush],
  );

  // Al volver a entrar (token nuevo tras login o refresh) la cola sale de la
  // pausa y se vacía: lo apuntado durante la semana sin señal sube solo.
  const tokenPrevio = useRef(accessToken);
  useEffect(() => {
    const antes = tokenPrevio.current;
    tokenPrevio.current = accessToken;
    if (accessToken && accessToken !== antes) {
      clearAuthRequired();
      if (online) void doFlush();
    }
  }, [accessToken, online, doFlush]);

  // Algo se encoló CON señal (dependía de otra entrada pendiente, o la
  // petición se cayó a mitad): se intenta enseguida, sin esperar a un cambio
  // de conectividad que no va a llegar.
  const pendientePrevio = useRef(pending);
  useEffect(() => {
    const crecio = pending > pendientePrevio.current;
    pendientePrevio.current = pending;
    if (!crecio || !online || authRequired) return;
    const t = setTimeout(() => void doFlush(), 1500);
    return () => clearTimeout(t);
  }, [pending, online, authRequired, doFlush]);

  const plural = (n: number) => (n === 1 ? 'cambio' : 'cambios');

  let content: React.ReactNode = null;
  let tone = '';

  if (authRequired && pending > 0) {
    tone = 'bg-amber-500 text-amber-950';
    content = (
      <>
        <LogIn className="h-4 w-4 shrink-0" />
        <span>
          La sesión venció · {pending} {plural(pending)} guardados en el teléfono.{' '}
          <button type="button" className="underline underline-offset-2" onClick={() => irA('/login')}>
            Entra de nuevo
          </button>{' '}
          para subirlos.
        </span>
      </>
    );
  } else if (!online && pending > 0) {
    tone = 'bg-amber-500 text-amber-950';
    content = (
      <>
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>Sin conexión · {pending} {plural(pending)} se sincronizarán al reconectar</span>
      </>
    );
  } else if (!online) {
    tone = 'bg-amber-500 text-amber-950';
    content = (
      <>
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>Sin conexión a internet. Algunas funciones no estarán disponibles.</span>
      </>
    );
  } else if (syncing && pending > 0) {
    tone = 'bg-blue-600 text-white';
    content = (
      <>
        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
        <span>Sincronizando {pending} {plural(pending)}…</span>
      </>
    );
  } else if (pending > 0) {
    tone = 'bg-amber-500 text-amber-950';
    content = (
      <>
        <CloudOff className="h-4 w-4 shrink-0" />
        <button type="button" className="underline-offset-2 hover:underline" onClick={() => irA('/pendientes')}>
          {pending} {plural(pending)} pendientes de sincronizar
        </button>
      </>
    );
  } else if (failed > 0) {
    tone = 'bg-red-600 text-white';
    content = (
      <>
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <button type="button" className="underline underline-offset-2" onClick={() => irA('/pendientes')}>
          {failed} {failed === 1 ? 'dato no subió' : 'datos no subieron'} · revisar
        </button>
      </>
    );
  } else if (justSynced > 0) {
    tone = 'bg-green-600 text-white';
    content = (
      <>
        <Check className="h-4 w-4 shrink-0" />
        <span>{justSynced} {plural(justSynced)} sincronizados</span>
      </>
    );
  }

  if (!content) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="sync-status"
      // En el celular la barra inferior de navegación (flotante: 68 px a 16 px
      // del borde, más la zona segura) vive abajo: si esta franja se pone en
      // bottom-0 tapa los cinco botones con los que se navega, y el aviso de
      // "sin conexión" es justo cuando más falta hacen. Se sube por encima de
      // la barra y solo en escritorio, donde no hay barra inferior, baja del todo.
      className={`fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] max-md:inset-x-4 max-md:rounded-2xl flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-semibold shadow-lg md:bottom-0 ${tone}`}
    >
      {content}
    </div>
  );
}
