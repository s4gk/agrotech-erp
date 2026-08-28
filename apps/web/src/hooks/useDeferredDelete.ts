import { useCallback, useEffect, useRef, useState } from 'react';
import { toast, UNDO_MS } from '@/components/ui/toast';

/**
 * Borrado con ventana de arrepentimiento.
 *
 * En vez de mandar el DELETE en cuanto se toca el bote de basura, la fila
 * desaparece de la lista y el borrado real se queda esperando ocho segundos
 * detrás de un aviso con "Deshacer". Un dedo torpe en el celular deja de
 * costar un movimiento contable.
 *
 * Dos decisiones que importan:
 *  - Al desmontar la pantalla se **ejecutan** los borrados pendientes. Si se
 *    cancelaran, el ganadero volvería a la lista y encontraría lo que creía
 *    borrado; irse de la pantalla es aceptar.
 *  - El id borrado se queda oculto también después de confirmar, hasta que la
 *    consulta se refresque. Si no, la fila parpadea de vuelta durante el
 *    viaje de red.
 */
export function useDeferredDelete(options: {
  onCommit: (id: string) => void;
  delayMs?: number;
}) {
  const delay = options.delayMs ?? UNDO_MS;

  // Ref para que el temporizador no se quede con una versión vieja de la
  // mutación (cambia en cada render de react-query).
  const commitRef = useRef(options.onCommit);
  commitRef.current = options.onCommit;

  const [hidden, setHidden] = useState<string[]>([]);
  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; toastId: number }>());

  const commit = useCallback((id: string) => {
    const entry = pending.current.get(id);
    if (!entry) return;
    pending.current.delete(id);
    clearTimeout(entry.timer);
    // El aviso se cierra al confirmar: un "Deshacer" que ya no deshace miente.
    toast.dismiss(entry.toastId);
    commitRef.current(id);
  }, []);

  const undo = useCallback((id: string) => {
    const entry = pending.current.get(id);
    if (!entry) {
      toast.error('Ya se borró; no se puede deshacer.');
      return;
    }
    pending.current.delete(id);
    clearTimeout(entry.timer);
    setHidden((prev) => prev.filter((x) => x !== id));
  }, []);

  const schedule = useCallback(
    (id: string, message: string) => {
      if (pending.current.has(id)) return;
      setHidden((prev) => (prev.includes(id) ? prev : [...prev, id]));
      const toastId = toast.undo(message, () => undo(id), { duration: delay });
      const timer = setTimeout(() => commit(id), delay);
      pending.current.set(id, { timer, toastId });
    },
    [commit, delay, undo],
  );

  // Al salir de la pantalla se confirma lo que quedara colgando.
  useEffect(() => {
    const map = pending.current;
    return () => {
      map.forEach(({ timer, toastId }, id) => {
        clearTimeout(timer);
        toast.dismiss(toastId);
        commitRef.current(id);
      });
      map.clear();
    };
  }, []);

  const isHidden = useCallback((id: string) => hidden.includes(id), [hidden]);

  return { schedule, undo, isHidden, hidden };
}
