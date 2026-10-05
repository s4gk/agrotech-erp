import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Pestañas de sección de una página (Salud, Reproducción, Ordeño, Analítica…).
 * Un solo estilo para toda la app: texto de 14 px subrayado con el color
 * primario. En el celular la barra se desliza de lado en vez de partirse en
 * dos filas.
 */
export function TabBar({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      role="tablist"
      className={cn('flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]', className)}
    >
      {children}
    </div>
  );
}

export function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string }>;
  label: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        '-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground',
      )}
    >
      {Icon && <Icon className="h-4 w-4" />}
      {label}
    </button>
  );
}
