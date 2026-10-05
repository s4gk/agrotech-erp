import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw, Check, WifiOff } from 'lucide-react';
import { flushQueue } from '@/lib/offline-queue';
import { toast } from '@/components/ui/toast';
import { usePendingSyncCount } from '@/hooks/useOfflineQueue';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

// Barra de estado única: maneja el banner offline + la sincronización de la cola.
// Se monta global. Vacía cuando hay conexión y no hay nada pendiente.
export function SyncManager() {
  const qc = useQueryClient();
  const online = useOnlineStatus();
  const pending = usePendingSyncCount();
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
      // Lo que el servidor rechaza se descarta, pero el ganadero tiene que
      // enterarse: hasta ahora un dato apuntado en el corral podía desaparecer
      // sin que nadie dijera nada, y se descubría al cuadrar el mes.
      if (res.dropped > 0) {
        const detalle = res.droppedLabels.slice(0, 3).join(', ');
        const resto = res.dropped > 3 ? ` y ${res.dropped - 3} más` : '';
        toast.error(
          `No se pudo guardar: ${detalle}${resto}. Hay que apuntarlo de nuevo.`,
          { duration: 12000 },
        );
      }
    } finally {
      setSyncing(false);
    }
  }, [qc]);

  // Sincroniza al cargar y cuando vuelve la conexión
  useEffect(() => {
    if (online) void doFlush();
  }, [online, doFlush]);

  const plural = (n: number) => (n === 1 ? 'cambio' : 'cambios');

  let content: React.ReactNode = null;
  let tone = '';

  if (!online && pending > 0) {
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
        <span>{pending} {plural(pending)} pendientes de sincronizar</span>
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
