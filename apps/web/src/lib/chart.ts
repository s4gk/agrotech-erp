/**
 * Estilo común de las gráficas (recharts). Los colores salen de los tokens
 * `--chart-*`, así que el modo oscuro y cualquier ajuste de paleta llegan a
 * todas las gráficas desde index.css, no gráfica por gráfica.
 */
export const CHART_COLORS = {
  1: 'hsl(var(--chart-1))', // bosque
  2: 'hsl(var(--chart-2))', // trigo
  3: 'hsl(var(--chart-3))', // cielo
  4: 'hsl(var(--chart-4))', // arcilla
  5: 'hsl(var(--chart-5))', // salvia
  ingreso: 'hsl(var(--success))',
  egreso: 'hsl(var(--danger))',
  grid: 'hsl(var(--border))',
  muted: 'hsl(var(--muted-foreground))',
} as const;

/** Serie de colores para gráficas con varias categorías, en orden de uso. */
export const CHART_SERIES = [
  CHART_COLORS[1],
  CHART_COLORS[2],
  CHART_COLORS[3],
  CHART_COLORS[4],
  CHART_COLORS[5],
] as const;

/** Ejes sin línea ni marcas: la rejilla ya da la referencia. */
export const axisProps = {
  tickLine: false,
  axisLine: false,
  fontSize: 12,
  tick: { fill: 'hsl(var(--muted-foreground))' },
} as const;

export const gridProps = {
  vertical: false,
  stroke: 'hsl(var(--border))',
  strokeDasharray: '0',
} as const;

/** Para el <Tooltip> por defecto de recharts. */
export const tooltipProps = {
  contentStyle: {
    background: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 12,
    color: 'hsl(var(--popover-foreground))',
    fontSize: 14,
    boxShadow: '0 8px 24px -8px hsl(var(--foreground) / 0.18)',
    padding: '8px 12px',
  },
  labelStyle: { fontWeight: 600, color: 'hsl(var(--foreground))', marginBottom: 2 },
  itemStyle: { color: 'hsl(var(--foreground))' },
  cursor: { fill: 'hsl(var(--muted))', opacity: 0.6 },
} as const;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «2026-09» → «sep» (o «sep 25» si no es del año en curso). */
export function monthLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(period);
  if (!m) return period;
  const mes = MESES[Number(m[2]) - 1] ?? period;
  return Number(m[1]) === new Date().getFullYear() ? mes : `${mes} ${m[1]!.slice(2)}`;
}
