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

// Los nombres de tono se conservan por compatibilidad con las páginas; cada uno
// cae en un color de la paleta «Campo moderno».
const TONES: Record<NonNullable<StatCardProps['tone']>, string> = {
  primary: 'bg-primary/10 text-primary',
  blue: 'bg-info/12 text-info',
  amber: 'bg-brand-accent/15 text-warning',
  rose: 'bg-danger/12 text-danger',
  violet: 'bg-chart-5/15 text-chart-5',
  slate: 'bg-muted text-muted-foreground',
};

/** Tarjeta de KPI consistente para dashboards y cabeceras de módulo. */
export function StatCard({ label, value, icon: Icon, hint, tone = 'primary', className }: StatCardProps) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', TONES[tone])}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      </div>
      {/* 30 px de cifra no caben en media pantalla de 360 px: un total de
          nueve dígitos en pesos se salía de la tarjeta y se veía «$ 318.733.0»,
          que es un número distinto y nadie lo nota. Se baja un escalón en
          móvil y, por si acaso, se deja que parta antes que recortarse. */}
      <p className="mt-3 font-display text-3xl font-semibold leading-none tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-4xl">
        {value}
      </p>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </Card>
  );
}
