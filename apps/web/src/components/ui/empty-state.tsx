import * as React from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Acción opcional (ej. botón "Crear"). */
  action?: React.ReactNode;
  className?: string;
}

/** Estado vacío consistente para listados sin datos. */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <Card className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      {Icon && (
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/8 text-primary ring-1 ring-primary/15">
          <Icon className="h-7 w-7" />
        </span>
      )}
      <p className="font-display text-xl font-semibold text-foreground">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-base text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}
