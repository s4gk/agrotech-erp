import * as React from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Texto secundario bajo el valor (ej. variación, periodo). */
  hint?: React.ReactNode;
  /** Color del acento del ícono. */
  tone?: 'primary' | 'blue' | 'amber' | 'rose' | 'violet' | 'slate';
  className?: string;
}

const TONES: Record<NonNullable<StatCardProps['tone']>, string> = {
  primary: 'bg-primary/10 text-primary ring-primary/15',
  blue: 'bg-blue-500/10 text-blue-600 ring-blue-500/15 dark:text-blue-400',
  amber: 'bg-amber-500/10 text-amber-600 ring-amber-500/15 dark:text-amber-400',
  rose: 'bg-rose-500/10 text-rose-600 ring-rose-500/15 dark:text-rose-400',
  violet: 'bg-violet-500/10 text-violet-600 ring-violet-500/15 dark:text-violet-400',
  slate: 'bg-slate-500/10 text-slate-600 ring-slate-500/15 dark:text-slate-400',
};

/** Tarjeta de KPI consistente para dashboards y cabeceras de módulo. */
export function StatCard({ label, value, icon: Icon, hint, tone = 'primary', className }: StatCardProps) {
  return (
    <Card className={cn('p-4', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {Icon && (
          <span className={cn('flex h-10 w-10 items-center justify-center rounded-lg ring-1', TONES[tone])}>
            <Icon className="h-5 w-5" />
          </span>
        )}
      </div>
      {/* 30 px de cifra no caben en media pantalla de 360 px: un total de
          nueve dígitos en pesos se salía de la tarjeta y se veía «$ 318.733.0»,
          que es un número distinto y nadie lo nota. Se baja un escalón en
          móvil y, por si acaso, se deja que parta antes que recortarse. */}
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground [overflow-wrap:anywhere]">
        {value}
      </p>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </Card>
  );
}
