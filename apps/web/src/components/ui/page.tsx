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
 */
export function PageHeader({ icon: Icon, title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="flex items-center gap-3.5 min-w-0">
        {Icon && (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Icon className="h-6 w-6" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-[1.75rem] font-semibold leading-tight text-foreground sm:text-3xl">{title}</h1>
          {description && (
            <p className="mt-0.5 text-base text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
