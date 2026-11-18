import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid,
  ReferenceDot,
} from 'recharts';
import {
  Beef,
  Heart,
  TrendingUp,
  TrendingDown,
  Droplets,
  Baby,
  RefreshCw,
  Download,
  BarChart3,
  Banknote,
  ChevronUp,
  ChevronDown,
  Info,
  Lightbulb,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarmScope } from '@/hooks/useFarmScope';
import { useFarms } from '@/hooks/useFarms';
import {
  useExecutiveDashboard,
  useReproductiveSeries,
  useProductiveSeries,
  useFarmComparison,
  useKpiTrend,
  useRecomputeKpis,
  type FarmComparisonRow,
} from '@/hooks/useAnalytics';
import { cn, formatCurrency, formatNumber } from '@/lib/utils';
import { exportToExcel } from '@/lib/export';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';

type Tone = 'primary' | 'blue' | 'amber' | 'rose' | 'violet' | 'slate';
type MetricId = 'animals' | 'gmd' | 'iep' | 'births' | 'milk' | 'net';
type Point = { label: string; value: number };
type SortField = 'name' | 'totalAnimals' | 'stockingRate' | 'pregnancyRate' | 'avgDailyGainKg' | 'avgCalvingInterval' | 'netYtd';

const FARM_TYPE_LABELS: Record<string, string> = {
  DUAL_PURPOSE: 'Doble propósito',
  BEEF: 'Ceba',
  DAIRY: 'Leche',
};

const TONE_ICON: Record<Tone, string> = {
  primary: 'bg-primary/10 text-primary ring-primary/15',
  blue: 'bg-blue-500/10 text-blue-600 ring-blue-500/15 dark:text-blue-400',
  amber: 'bg-amber-500/10 text-amber-600 ring-amber-500/15 dark:text-amber-400',
  rose: 'bg-rose-500/10 text-rose-600 ring-rose-500/15 dark:text-rose-400',
  violet: 'bg-violet-500/10 text-violet-600 ring-violet-500/15 dark:text-violet-400',
  slate: 'bg-slate-500/10 text-slate-600 ring-slate-500/15 dark:text-slate-400',
};

const TONE_STROKE: Record<Tone, string> = {
  primary: '#16a34a',
  blue: '#2563eb',
  amber: '#d97706',
  rose: '#e11d48',
  violet: '#7c3aed',
  slate: '#475569',
};

interface MetricDef {
  id: MetricId;
  label: string;
  chartTitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  /** true: subir es bueno. */
  higherIsBetter: boolean;
  format: (v: number) => string;
  axis: (v: number) => string;
  /** Campo del comparativo de fincas con el que se ordena el ranking. */
  rankField: keyof FarmComparisonRow;
  rankLabel: string;
  rankFormat: (r: FarmComparisonRow) => string;
}

const METRICS: MetricDef[] = [
  {
    id: 'animals', label: 'Animales', chartTitle: 'Inventario de animales', icon: Beef, tone: 'primary', higherIsBetter: true,
    format: (v) => formatNumber(v, 0), axis: (v) => formatNumber(v, 0),
    rankField: 'totalAnimals', rankLabel: 'Animales', rankFormat: (r) => formatNumber(r.totalAnimals, 0),
  },
  {
    id: 'gmd', label: 'GMD', chartTitle: 'Ganancia diaria de peso (kg/día)', icon: TrendingUp, tone: 'blue', higherIsBetter: true,
    format: (v) => `${formatNumber(v, 3)} kg`, axis: (v) => formatNumber(v, 2),
    rankField: 'avgDailyGainKg', rankLabel: 'GMD', rankFormat: (r) => (r.avgDailyGainKg != null ? `${formatNumber(r.avgDailyGainKg, 3)} kg` : '—'),
  },
  {
    id: 'iep', label: 'IEP', chartTitle: 'Intervalo entre partos (días)', icon: Baby, tone: 'violet', higherIsBetter: false,
    format: (v) => `${formatNumber(v, 0)} d`, axis: (v) => formatNumber(v, 0),
    rankField: 'avgCalvingInterval', rankLabel: 'IEP', rankFormat: (r) => (r.avgCalvingInterval != null ? `${Math.round(r.avgCalvingInterval)} d` : '—'),
  },
  {
    id: 'births', label: 'Nacimientos', chartTitle: 'Nacimientos por mes', icon: Heart, tone: 'rose', higherIsBetter: true,
    format: (v) => `${formatNumber(v, 0)} crías`, axis: (v) => formatNumber(v, 0),
    rankField: 'pregnancyRate', rankLabel: 'Tasa de preñez', rankFormat: (r) => `${formatNumber(r.pregnancyRate, 1)}%`,
  },
  {
    id: 'milk', label: 'Leche', chartTitle: 'Leche vendida por mes (litros)', icon: Droplets, tone: 'blue', higherIsBetter: true,
    format: (v) => `${formatNumber(v, 0)} L`, axis: (v) => formatNumber(v, 0),
    rankField: 'milkSalesYtd', rankLabel: 'Leche vendida (YTD)', rankFormat: (r) => formatCurrency(r.milkSalesYtd),
  },
  {
    id: 'net', label: 'Utilidad neta', chartTitle: 'Utilidad neta acumulada (YTD)', icon: Banknote, tone: 'amber', higherIsBetter: true,
    format: (v) => formatCurrency(v), axis: (v) => `$${formatNumber(v / 1e6, 0)}M`,
    rankField: 'netYtd', rankLabel: 'Utilidad neta (YTD)', rankFormat: (r) => formatCurrency(r.netYtd),
  },
];

const pct = (cur: number, prev: number) => (prev === 0 ? 0 : ((cur - prev) / Math.abs(prev)) * 100);

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-7" />;
  const min = Math.min(...values);
  const rg = Math.max(...values) - min || 1;
  const d = values
    .map((v, i) => `${i ? 'L' : 'M'}${((i * 100) / (values.length - 1)).toFixed(1)} ${(26 - ((v - min) / rg) * 24).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="h-7 w-full" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Delta({ metric, cur, prev }: { metric: MetricDef; cur: number; prev: number }) {
  const p = pct(cur, prev);
  const good = metric.higherIsBetter ? p >= 0 : p <= 0;
  const Icon = p >= 0 ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-bold',
        good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      )}
    >
      <Icon className="h-3 w-3" />
      {p >= 0 ? '+' : ''}
      {formatNumber(p, 1)}%
    </span>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-border p-6 text-center">
      <Info className="mb-1.5 h-6 w-6 text-muted-foreground" />
      <p className="text-xs font-semibold text-muted-foreground">{text}</p>
    </div>
  );
}

export function AnalyticsPage() {
  const { currentOrganizationId } = useAuthStore();
  const { data: farms } = useFarms(currentOrganizationId);
  const [farmId, setFarmId] = useFarmScope();
  const scope = farmId || undefined;

  const [metricId, setMetricId] = useState<MetricId>('gmd');
  const [months, setMonths] = useState<6 | 12>(12);
  const [hover, setHover] = useState<number | null>(null);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState(true);

  const { data: dashboard, isLoading: dashLoading } = useExecutiveDashboard(scope);
  const { data: repro, isLoading: reproLoading } = useReproductiveSeries(scope);
  const { data: prod, isLoading: prodLoading } = useProductiveSeries(scope);
  const { data: trend, isLoading: trendLoading } = useKpiTrend({ farmId: scope, days: months * 30 });
  const { data: comparison, isLoading: compLoading } = useFarmComparison();
  const recompute = useRecomputeKpis();

  const t = dashboard?.totals;
  const metric = METRICS.find((m) => m.id === metricId) ?? METRICS[0]!;
  const isLoading = dashLoading || reproLoading || prodLoading || trendLoading;

  // Todas las series, normalizadas a { label, value }, recortadas al periodo elegido.
  const series = useMemo<Record<MetricId, Point[]>>(() => {
    const last = <T,>(xs: T[] | undefined) => (xs ?? []).slice(-months);
    const day = (d: string) => d.slice(5, 10);
    return {
      animals: (trend ?? []).map((p) => ({ label: day(p.date), value: p.totalAnimals })),
      net: (trend ?? []).map((p) => ({ label: day(p.date), value: p.netYtd })),
      gmd: last(prod?.gmdSeries).map((p) => ({ label: p.month, value: p.avgGmd })),
      iep: last(repro?.calvingInterval).map((p) => ({ label: p.month, value: p.avgDays ?? 0 })),
      births: last(repro?.birthsSeries).map((p) => ({ label: p.month, value: p.count })),
      milk: last(prod?.milkSeries).map((p) => ({ label: p.month, value: p.liters })),
    };
  }, [trend, prod, repro, months]);

  const headline = (id: MetricId): string => {
    if (!t) return '—';
    switch (id) {
      case 'animals': return formatNumber(t.totalAnimals, 0);
      case 'gmd': return t.avgDailyGainKg != null ? `${formatNumber(t.avgDailyGainKg, 3)} kg` : '—';
      case 'iep': return t.avgCalvingInterval ? `${formatNumber(t.avgCalvingInterval, 0)} d` : '—';
      case 'births': return formatNumber(t.birthsLast12m, 0);
      case 'milk': return formatCurrency(t.milkSalesYtd);
      case 'net': return formatCurrency(t.netYtd);
    }
  };
  const headlineHint: Record<MetricId, string> = {
    animals: 'En el hato',
    gmd: 'Promedio actual',
    iep: 'Días entre partos',
    births: 'Últimos 12 meses',
    milk: 'Vendida YTD',
    net: 'YTD acumulado',
  };

  const data = series[metric.id];
  const activeIdx = hover != null && hover < data.length ? hover : data.length - 1;
  const active = data[activeIdx];
  const prevPoint = activeIdx > 0 ? data[activeIdx - 1] : undefined;
  const stroke = TONE_STROKE[metric.tone];
  const farmName = farmId ? farms?.find((f) => f.id === farmId)?.name ?? 'Finca' : 'Todas las fincas';

  // Ranking de fincas para la métrica elegida
  const ranking = useMemo(() => {
    const rows = (comparison ?? []).filter((r) => r[metric.rankField] != null);
    const val = (r: FarmComparisonRow) => Number(r[metric.rankField]);
    const better = metric.higherIsBetter ? -1 : 1;
    const sorted = [...rows].sort((a, b) => (val(a) - val(b)) * better);
    const vals = sorted.map(val);
    const min = Math.min(0, ...vals);
    const max = Math.max(...vals, 1e-9);
    return sorted.map((r) => ({ row: r, width: Math.max(4, ((val(r) - min) / (max - min || 1)) * 100) }));
  }, [comparison, metric]);

  const insights = useMemo(() => {
    const out: Array<{ tag: string; text: string }> = [];
    if (data.length >= 2) {
      const first = data[0]!;
      const lastP = data[data.length - 1]!;
      const p = pct(lastP.value, first.value);
      const good = metric.higherIsBetter ? p >= 0 : p <= 0;
      out.push({
        tag: good ? 'Tendencia a favor' : 'Tendencia en contra',
        text: `${metric.label} ${p >= 0 ? 'sube' : 'baja'} ${formatNumber(Math.abs(p), 1)}% en el periodo (${metric.format(first.value)} → ${metric.format(lastP.value)}).`,
      });
      const best = data.reduce((a, b) => ((metric.higherIsBetter ? b.value > a.value : b.value < a.value) ? b : a));
      out.push({ tag: 'Mejor punto', text: `${best.label} con ${metric.format(best.value)}.` });
    }
    if (ranking.length >= 2) {
      const top = ranking[0]!.row;
      const bottom = ranking[ranking.length - 1]!.row;
      out.push({
        tag: 'Para mirar',
        text: `${bottom.name} es la que más atención pide en ${metric.rankLabel.toLowerCase()} (${metric.rankFormat(bottom)}); ${top.name} lidera con ${metric.rankFormat(top)}.`,
      });
    }
    return out;
  }, [data, ranking, metric]);

  // Tabla comparativa
  const handleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };
  const sortedComparison = useMemo(() => {
    if (!comparison) return [];
    return [...comparison].sort((a, b) => {
      const A = a[sortField];
      const B = b[sortField];
      if (A == null) return 1;
      if (B == null) return -1;
      const c = typeof A === 'string' && typeof B === 'string' ? A.localeCompare(B) : (A as number) - (B as number);
      return sortAsc ? c : -c;
    });
  }, [comparison, sortField, sortAsc]);

  const SortIcon = ({ field }: { field: SortField }) =>
    sortField !== field ? null : sortAsc ? <ChevronUp className="ml-1 inline h-3 w-3" /> : <ChevronDown className="ml-1 inline h-3 w-3" />;

  const showLactation = metric.id === 'milk' && !!prod?.lactationCurve?.length;

  return (
    <PageContainer>
      <PageHeader
        icon={BarChart3}
        title="Inteligencia de negocio"
        description={`${farmName} · cómo va el hato`}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-border bg-muted/40 p-0.5" role="group" aria-label="Periodo">
              {([6, 12] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMonths(m); setHover(null); }}
                  aria-pressed={months === m}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-bold transition-colors',
                    months === m ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {m} meses
                </button>
              ))}
            </div>
            <Select
              value={farmId}
              onChange={(e) => { setFarmId(e.target.value); setHover(null); }}
              className="max-w-[200px] border-border bg-card text-xs font-bold"
            >
              <option value="">Todas las fincas</option>
              {farms?.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </Select>
            <Button
              variant="outline"
              onClick={() => recompute.mutate()}
              disabled={recompute.isPending}
              className="gap-1 border-border bg-card text-xs font-bold shadow-sm"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', recompute.isPending && 'animate-spin')} />
              Sincronizar
            </Button>
          </div>
        }
      />

      {/* Indicadores: al elegir uno, el gráfico principal cambia */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {METRICS.map((m) => {
          const s = series[m.id];
          const cur = s[s.length - 1];
          const prev = s[s.length - 2];
          const on = m.id === metric.id;
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => { setMetricId(m.id); setHover(null); }}
              aria-pressed={on}
              className={cn(
                'rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                on ? 'border-primary ring-2 ring-primary/30' : 'border-border',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{m.label}</p>
                <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg ring-1', TONE_ICON[m.tone])}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">{isLoading ? '—' : headline(m.id)}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="truncate text-xs text-muted-foreground">{headlineHint[m.id]}</span>
                {cur && prev && <Delta metric={m} cur={cur.value} prev={prev.value} />}
              </div>
              <div className="mt-2">
                <Sparkline values={s.map((p) => p.value)} color={on ? TONE_STROKE[m.tone] : '#94a3b8'} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-4">
        {/* Gráfico principal */}
        <Card className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">{metric.chartTitle}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{farmName} · últimos {months} meses</p>
            </div>
            {active && (
              <div className="flex items-baseline gap-3 rounded-xl bg-muted/50 px-3.5 py-2" aria-live="polite">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{active.label}</span>
                <span className="text-xl font-bold text-foreground">{metric.format(active.value)}</span>
                {prevPoint && <Delta metric={metric} cur={active.value} prev={prevPoint.value} />}
              </div>
            )}
          </div>

          {isLoading ? (
            <div className="h-[280px] w-full animate-pulse rounded bg-muted" />
          ) : data.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart
                data={data}
                onMouseMove={(s) => {
                  const i = Number((s as { activeTooltipIndex?: number | string }).activeTooltipIndex);
                  if (Number.isFinite(i)) setHover(i);
                }}
                onMouseLeave={() => setHover(null)}
              >
                <defs>
                  <linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={stroke} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={stroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                <XAxis dataKey="label" fontSize={10} tickLine={false} className="font-semibold text-muted-foreground" />
                <YAxis fontSize={10} tickLine={false} width={48} domain={['auto', 'auto']} tickFormatter={metric.axis} className="font-semibold text-muted-foreground" />
                <ChartTooltip cursor={{ stroke, strokeOpacity: 0.35 }} content={() => null} />
                <Area type="monotone" dataKey="value" stroke={stroke} strokeWidth={2.5} fill="url(#metricFill)" activeDot={false} />
                {active && <ReferenceDot x={active.label} y={active.value} r={6} fill="#fff" stroke={stroke} strokeWidth={3} />}
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart text="Sin datos suficientes de este indicador en el periodo" />
          )}
        </Card>

        {/* Lateral */}
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
          <Card className="p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">{metric.rankLabel} por finca</h3>
            <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Toca una finca para aislarla</p>
            {compLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}
              </div>
            ) : ranking.length ? (
              <div className="space-y-2">
                {ranking.map(({ row, width }, i) => {
                  const on = farmId === row.farmId;
                  return (
                    <button
                      key={row.farmId}
                      type="button"
                      onClick={() => setFarmId(on ? '' : row.farmId)}
                      aria-pressed={on}
                      className={cn(
                        'w-full rounded-lg border p-2.5 text-left transition-colors hover:bg-muted/40',
                        on ? 'border-primary bg-primary/5' : 'border-border',
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">{i + 1} · {row.name}</span>
                        <span className="text-sm font-bold text-foreground">{metric.rankFormat(row)}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                        <div className={cn('h-full rounded-full', i === 0 ? 'bg-primary' : 'bg-muted-foreground/40')} style={{ width: `${width}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Sin fincas con este dato.</p>
            )}
          </Card>

          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              Lectura rápida
            </h3>
            {insights.length ? (
              insights.map((i) => (
                <div key={i.tag} className="border-t border-border pt-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{i.tag}</p>
                  <p className="mt-0.5 text-sm leading-snug text-foreground">{i.text}</p>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">Aún no hay datos para interpretar.</p>
            )}
          </Card>
        </div>
      </div>

      {/* Curva de lactancia, solo cuando se mira leche */}
      {showLactation && prod && (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Curva de lactancia ajustada (modelo de Wood)</h3>
            <span className="rounded-lg bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
              Pico: {prod.lactationParams.peakLiters} L (día {prod.lactationParams.peakDay}) · Total 305d: {formatNumber(prod.lactationParams.total305)} L
            </span>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={prod.lactationCurve}>
              <defs>
                <linearGradient id="woodFillCurve" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
              <XAxis dataKey="day" fontSize={10} tickLine={false} unit=" d" className="font-semibold text-muted-foreground" />
              <YAxis fontSize={10} tickLine={false} unit=" L" className="font-semibold text-muted-foreground" />
              <ChartTooltip
                content={({ active: a, payload, label }) =>
                  a && payload?.[0] ? (
                    <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                      <p className="text-[10px] font-bold text-muted-foreground">Día {label} de lactancia</p>
                      <p className="mt-1 text-xs font-bold text-cyan-600">Prod: {formatNumber(payload[0].value as number, 1)} L</p>
                    </div>
                  ) : null
                }
              />
              <Area type="monotone" dataKey="liters" stroke="#0891b2" strokeWidth={2.5} fill="url(#woodFillCurve)" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Comparativo de fincas */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Comparativo de fincas</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">Ordena tocando un encabezado</p>
          </div>
          {sortedComparison.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1 border-border bg-card text-xs font-bold shadow-sm"
              onClick={() =>
                exportToExcel(
                  sortedComparison,
                  [
                    { header: 'Finca', accessor: (r) => r.name },
                    { header: 'Tipo', accessor: (r) => FARM_TYPE_LABELS[r.farmType] ?? r.farmType },
                    { header: 'Hectáreas', accessor: (r) => r.hectares ?? '' },
                    { header: 'Animales', accessor: (r) => r.totalAnimals },
                    { header: 'Carga (cab/ha)', accessor: (r) => r.stockingRate ?? '' },
                    { header: 'Tasa preñez %', accessor: (r) => r.pregnancyRate },
                    { header: 'GMD kg/d', accessor: (r) => r.avgDailyGainKg ?? '' },
                    { header: 'IEP días', accessor: (r) => (r.avgCalvingInterval ? Math.round(r.avgCalvingInterval) : '') },
                    { header: 'Utilidad neta', accessor: (r) => r.netYtd },
                  ],
                  'comparativa_fincas',
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              Exportar Excel
            </Button>
          )}
        </div>
        {compLoading ? (
          <div className="space-y-3 py-6">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded bg-muted" />)}
          </div>
        ) : sortedComparison.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="cursor-pointer py-3 pr-3 hover:text-foreground" onClick={() => handleSort('name')}>Finca <SortIcon field="name" /></th>
                  <th className="px-3 py-3">Tipo</th>
                  <th className="cursor-pointer px-3 py-3 text-right hover:text-foreground" onClick={() => handleSort('totalAnimals')}>Animales <SortIcon field="totalAnimals" /></th>
                  <th className="cursor-pointer px-3 py-3 text-right hover:text-foreground" onClick={() => handleSort('stockingRate')}>Carga (cab/ha) <SortIcon field="stockingRate" /></th>
                  <th className="cursor-pointer px-3 py-3 text-right hover:text-foreground" onClick={() => handleSort('pregnancyRate')}>Tasa preñez <SortIcon field="pregnancyRate" /></th>
                  <th className="cursor-pointer px-3 py-3 text-right hover:text-foreground" onClick={() => handleSort('avgDailyGainKg')}>GMD (kg/d) <SortIcon field="avgDailyGainKg" /></th>
                  <th className="cursor-pointer px-3 py-3 text-right hover:text-foreground" onClick={() => handleSort('avgCalvingInterval')}>IEP (días) <SortIcon field="avgCalvingInterval" /></th>
                  <th className="cursor-pointer py-3 pl-3 text-right hover:text-foreground" onClick={() => handleSort('netYtd')}>Utilidad neta <SortIcon field="netYtd" /></th>
                </tr>
              </thead>
              <tbody>
                {sortedComparison.map((r) => (
                  <tr
                    key={r.farmId}
                    onClick={() => setFarmId(farmId === r.farmId ? '' : r.farmId)}
                    className={cn('cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-muted/10', farmId === r.farmId && 'bg-primary/5')}
                  >
                    <td className="py-3.5 pr-3 font-bold text-foreground">{r.name}</td>
                    <td className="px-3 py-3.5">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{FARM_TYPE_LABELS[r.farmType] ?? r.farmType}</span>
                    </td>
                    <td className="px-3 py-3.5 text-right font-medium">{r.totalAnimals}</td>
                    <td className="px-3 py-3.5 text-right font-medium">{r.stockingRate != null ? formatNumber(r.stockingRate, 2) : '—'}</td>
                    <td className="px-3 py-3.5 text-right font-medium text-rose-600 dark:text-rose-400">{formatNumber(r.pregnancyRate, 1)}%</td>
                    <td className="px-3 py-3.5 text-right font-medium">{r.avgDailyGainKg != null ? formatNumber(r.avgDailyGainKg, 3) : '—'}</td>
                    <td className="px-3 py-3.5 text-right font-medium text-violet-600 dark:text-violet-400">{r.avgCalvingInterval != null ? `${Math.round(r.avgCalvingInterval)} d` : '—'}</td>
                    <td className={cn('py-3.5 pl-3 text-right font-bold', r.netYtd >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive')}>{formatCurrency(r.netYtd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyChart text="Sin fincas para comparar en el grupo" />
        )}
      </Card>
    </PageContainer>
  );
}
