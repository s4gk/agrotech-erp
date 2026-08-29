import * as React from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

/**
 * Espera anunciada.
 *
 * Un «Cargando…» suelto o una rueda girando no le dicen nada a quien maneja la
 * app con el lector de pantalla del teléfono: la pantalla simplemente se queda
 * muda hasta que llegan los datos. Estos tres componentes marcan la espera con
 * `role="status"` + `aria-live="polite"`, que es lo que hace que el lector
 * lea el aviso en voz alta, y con `aria-busy` para que se sepa que lo de
 * abajo todavía no es definitivo.
 *
 * La rueda va con `aria-hidden`: es decoración, el texto es el mensaje.
 */

interface LoadingProps {
  /** Qué se está esperando, en lenguaje de finca: «Cargando el hato…». */
  label?: string;
  className?: string;
}

/** Una línea de espera, para meter dentro de una sección o una tarjeta. */
function Loading({ label = 'Cargando…', className }: LoadingProps) {
  return (
    <p
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('text-center text-sm text-muted-foreground', className)}
    >
      {label}
    </p>
  );
}

/** La misma espera con su propia tarjeta, para las listas de página completa. */
function LoadingCard({ label, className }: LoadingProps) {
  return (
    <Card className={cn('p-6', className)}>
      <Loading label={label} />
    </Card>
  );
}

/** Rueda + texto, para cuando la pantalla entera todavía no existe. */
function LoadingScreen({ label = 'Cargando…', className }: LoadingProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('flex h-64 flex-col items-center justify-center gap-3', className)}
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary"
      />
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}

export { Loading, LoadingCard, LoadingScreen };
