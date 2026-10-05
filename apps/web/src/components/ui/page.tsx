import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Contenedor estándar de página. Todas las páginas ocupan el 100% del ancho
 * disponible (decisión: ancho completo uniforme, el padding lateral lo da el
 * <main> del AppLayout, igual que el navbar) + un ritmo vertical consistente.
 * Toda página de la app debe envolverse en este componente y NO añadir max-w.
 */
export function PageContainer({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('mx-auto w-full space-y-6', className)} {...props}>
      {children}
    </div>
  );
}

interface PageHeaderProps {
  /** Ícono opcional a la izquierda del título. */
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Acciones (botones) alineadas a la derecha. */
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Encabezado estándar de página: ícono + título + subtítulo a la izquierda,
 * acciones a la derecha. Reemplaza los headers improvisados de cada página.
 *
 * En el celular el título ya va en el encabezado verde (el de la pantalla o
 * el genérico del armazón), así que aquí se esconden el ícono y el h1 y quedan
 * la descripción y las acciones.
 */
export function PageHeader({ icon: Icon, title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="flex items-start gap-3 min-w-0">
        {Icon && (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15 max-md:hidden">
            <Icon className="h-6 w-6" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground max-md:hidden">{title}</h1>
          {description && (
            <p className="mt-1 text-base text-muted-foreground max-md:mt-0 max-md:text-m-mut md:text-sm">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
