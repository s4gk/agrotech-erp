import * as React from 'react';
import { CheckCircle2, AlertTriangle, Info, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Avisos de la aplicación.
 *
 * Antes cada pantalla se inventaba el suyo: un `successMsg` en el estado local
 * que aparecía al final de un formulario largo y se borraba con un setTimeout.
 * En el celular ese mensaje nacía fuera de la pantalla, así que el ganadero
 * guardaba un pesaje y no veía ninguna señal de que se hubiera guardado.
 *
 * Aquí el aviso sale siempre en el mismo sitio (abajo, sobre el pulgar) y
 * puede llevar un botón de Deshacer, que es lo que convierte un borrado en
 * algo reversible.
 */

export type ToastKind = 'ok' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  /** Milisegundos hasta que se va solo. 0 = se queda hasta que lo cierren. */
  duration: number;
  action?: ToastAction;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

// ─── Almacén ─────────────────────────────────────────────────────────────────
// Fuera de React a propósito: así se puede avisar desde un `catch` o desde el
// cuerpo de una mutación sin tener que pasar un hook por seis niveles de props.

type Listener = (items: ToastItem[]) => void;

const listeners = new Set<Listener>();
let items: ToastItem[] = [];
let seq = 0;

/** Cuántos avisos caben a la vez; el más viejo se cae. */
const MAX_VISIBLE = 3;

function emit() {
  const snapshot = items;
  listeners.forEach((l) => l(snapshot));
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  listener(items);
  return () => {
    listeners.delete(listener);
  };
}

function push(kind: ToastKind, message: string, opts?: ToastOptions): number {
  const id = ++seq;
  const duration = opts?.duration ?? (kind === 'error' ? 7000 : 4000);
  items = [...items, { id, kind, message, duration, action: opts?.action }].slice(-MAX_VISIBLE);
  emit();
  return id;
}

function dismiss(id: number) {
  const next = items.filter((t) => t.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

function clear() {
  if (!items.length) return;
  items = [];
  emit();
}

/** Ventana de gracia del Deshacer: 8 s, como pide el plan de UX. */
export const UNDO_MS = 8000;

export const toast = {
  ok: (message: string, opts?: ToastOptions) => push('ok', message, opts),
  error: (message: string, opts?: ToastOptions) => push('error', message, opts),
  info: (message: string, opts?: ToastOptions) => push('info', message, opts),
  /**
   * Aviso con botón de Deshacer. Devuelve el id para poder cerrarlo antes de
   * tiempo cuando la acción ya se volvió irreversible (ver `useDeferredDelete`):
   * un botón de Deshacer que ya no deshace es peor que no tenerlo.
   */
  undo: (message: string, onUndo: () => void, opts?: ToastOptions) =>
    push('info', message, {
      duration: opts?.duration ?? UNDO_MS,
      action: { label: 'Deshacer', onClick: onUndo },
    }),
  dismiss,
  clear,
};

/** Por si alguna pantalla prefiere el hook al singleton. Es el mismo objeto. */
export function useToast() {
  return toast;
}

// ─── Presentación ────────────────────────────────────────────────────────────

const KIND_STYLE: Record<ToastKind, { icon: React.ComponentType<{ className?: string }>; ring: string; tint: string }> = {
  ok: {
    icon: CheckCircle2,
    ring: 'border-emerald-500/40',
    tint: 'text-emerald-600 dark:text-emerald-400',
  },
  error: {
    icon: AlertTriangle,
    ring: 'border-destructive/50',
    tint: 'text-destructive',
  },
  info: {
    icon: Info,
    ring: 'border-primary/40',
    tint: 'text-primary',
  },
};

function ToastRow({ item }: { item: ToastItem }) {
  const [paused, setPaused] = React.useState(false);
  const { icon: Icon, ring, tint } = KIND_STYLE[item.kind];

  React.useEffect(() => {
    if (!item.duration || paused) return;
    const t = setTimeout(() => dismiss(item.id), item.duration);
    return () => clearTimeout(t);
  }, [item.duration, item.id, paused]);

  return (
    <div
      // El error se anuncia de una; lo demás espera a que el lector termine.
      role={item.kind === 'error' ? 'alert' : 'status'}
      aria-live={item.kind === 'error' ? 'assertive' : 'polite'}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      className={cn(
        'pointer-events-auto flex w-full items-start gap-3 rounded-xl border bg-card p-4 shadow-lg',
        'animate-in fade-in-0 slide-in-from-bottom-2',
        ring,
      )}
    >
      <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', tint)} />
      <p className="flex-1 text-base md:text-sm leading-snug text-card-foreground">{item.message}</p>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            dismiss(item.id);
            item.action?.onClick();
          }}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold md:h-9 text-primary transition-colors hover:bg-primary/10"
        >
          <Undo2 className="h-5 w-5" />
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Cerrar aviso"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg p-2.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

/**
 * Monta la bandeja de avisos. Va una sola vez, en `main.tsx`, por fuera del
 * router: los avisos tienen que sobrevivir a un cambio de pantalla (se borra
 * un movimiento y se navega antes de que expire el Deshacer).
 */
export function ToastProvider({ children }: { children?: React.ReactNode }) {
  const [visible, setVisible] = React.useState<ToastItem[]>(items);

  React.useEffect(() => subscribe(setVisible), []);

  return (
    <>
      {children}
      <div
        // z-[100] a propósito: los modales de la app viven en z-50 y el aviso
        // tiene que verse por encima del que acaba de dispararlo.
        // En el celular sube por encima de la barra flotante (16 + 68 px).
        className={cn(
          'pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[100] flex flex-col gap-2 p-4',
          'sm:inset-x-auto sm:right-4 sm:w-[26rem] md:bottom-4',
        )}
      >
        {visible.map((t) => (
          <ToastRow key={t.id} item={t} />
        ))}
      </div>
    </>
  );
}
