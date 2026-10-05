import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Confirmación antes de una acción que no tiene vuelta atrás.
 *
 * Promesa y no callback porque el sitio donde se pregunta es siempre el mismo
 * donde se actúa:
 *
 *     if (!(await confirm({ title: '¿Borrar el movimiento?' }))) return;
 *     await borrar();
 *
 * Con callbacks el manejador se parte en dos y la mitad de los borrados de la
 * app terminaban ejecutándose sin preguntar nada.
 */

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Pinta el botón en rojo y arranca con el foco en Cancelar. */
  destructive?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = React.createContext<ConfirmFn | null>(null);

/**
 * Devuelve la función que abre el diálogo. Si por lo que sea no hay
 * `ConfirmProvider` montado, resuelve `true` en vez de reventar: preferimos
 * que la acción siga su curso a dejar un botón muerto en producción.
 */
export function useConfirm(): ConfirmFn {
  const ctx = React.useContext(ConfirmContext);
  return ctx ?? fallbackConfirm;
}

const fallbackConfirm: ConfirmFn = async () => true;

interface PendingConfirm {
  opts: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<PendingConfirm | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  const confirm = React.useCallback<ConfirmFn>(
    (opts) =>
      new Promise<boolean>((resolve) => {
        setPending((prev) => {
          // Si ya había una pregunta abierta la damos por cancelada: no se
          // apilan diálogos.
          prev?.resolve(false);
          return { opts, resolve };
        });
      }),
    [],
  );

  const settle = React.useCallback((value: boolean) => {
    setPending((prev) => {
      prev?.resolve(value);
      return null;
    });
  }, []);

  const opts = pending?.opts;
  const destructive = opts?.destructive ?? false;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <DialogPrimitive.Root
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) settle(false);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 animate-in fade-in-0" />
          <DialogPrimitive.Content
            onOpenAutoFocus={(e) => {
              // En lo destructivo el foco arranca en Cancelar: un Enter de
              // reflejo no puede borrar nada.
              if (!destructive) return;
              e.preventDefault();
              cancelRef.current?.focus();
            }}
            className={cn(
              'fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2',
              'rounded-xl border border-border bg-card p-6 shadow-xl',
              'animate-in fade-in-0 zoom-in-95',
            )}
          >
            <div className="flex items-start gap-3">
              {destructive && (
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="text-base font-semibold leading-tight text-foreground">
                  {opts?.title ?? ''}
                </DialogPrimitive.Title>
                {opts?.description && (
                  <DialogPrimitive.Description asChild>
                    <div className="mt-2 text-base leading-snug text-muted-foreground md:text-sm">
                      {opts.description}
                    </div>
                  </DialogPrimitive.Description>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button ref={cancelRef} variant="outline" onClick={() => settle(false)}>
                {opts?.cancelLabel ?? 'Cancelar'}
              </Button>
              <Button
                variant={destructive ? 'destructive' : 'default'}
                onClick={() => settle(true)}
              >
                {opts?.confirmLabel ?? 'Confirmar'}
              </Button>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </ConfirmContext.Provider>
  );
}
