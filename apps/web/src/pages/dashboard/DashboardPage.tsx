import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Beef,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Droplets,
  Heart,
  Info,
  Layers,
  MapPin,
  Milk,
  Plus,
  ShieldAlert,
  Syringe,
  Wallet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid,
  ReferenceDot,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { PageContainer } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Button } from '@/components/ui/button';
import { useFarms, type Farm } from '@/hooks/useFarms';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useExecutiveDashboard, useFarmComparison, useKpiTrend, type FarmComparisonRow } from '@/hooks/useAnalytics';
import { useNotifications, type Notification } from '@/hooks/useNotifications';
import { useTasksByFarms, type Task } from '@/hooks/useWorkforce';
import { useReceivablesSummary } from '@/hooks/useReceivables';
import { useFarmProduction } from '@/hooks/useMilk';
import type { Batch, BatchType } from '@/hooks/useBatches';
import { apiClient } from '@/lib/api-client';
import { alertTitle } from '@/lib/alert-titles';
import { Glosario, HelpTip } from '@/components/ui/help-tip';
import { cn, formatCompactCurrency, formatNumber } from '@/lib/utils';
import { PanelMovil } from '@/pages/dashboard/PanelMovil';

/* ─────────────────────────────────────────────────────────────────────────────
   Panel

   Al estilo de la referencia «GreenNest»: banner verde bosque con el saludo y
   la frase del día, cuatro cifras con ícono, la evolución junto a la dona del
   hato, los lotes en tarjetas con foto y, abajo, lo que hay que hacer y el
   resultado del año.
   El verde vive solo en esta pantalla: no toca los tokens globales.
   ────────────────────────────────────────────────────────────────────────── */

const TREND_RANGES = [
  { days: 30, label: 'Últimos 30 días', short: '30 días', tab: '1M' },
  { days: 90, label: 'Últimos 90 días', short: '90 días', tab: '3M' },
  { days: 365, label: 'Últimos 12 meses', short: '12 meses', tab: '1A' },
];

const FINANCE_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ACCOUNTANT];

type Tone = 'critical' | 'warning' | 'info' | 'muted';

const CHIP_TONES: Record<Tone, string> = {
  critical: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  info: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  muted: 'bg-muted text-muted-foreground',
};

const NOTIFICATION_ICONS: Record<Notification['type'], React.ComponentType<{ className?: string }>> = {
  VACCINE_DUE: Syringe,
  WITHHOLD_ENDING: ShieldAlert,
  WITHHOLD_ACTIVE: ShieldAlert,
  PREGNANCY_DIAGNOSIS_DUE: Heart,
  BIRTH_EXPECTED: Heart,
  HEAT_EXPECTED: Heart,
  DRYING_DUE: Droplets,
  TREATMENT_FOLLOW_UP: Syringe,
  SYSTEM: Info,
};

/**
 * Fecha local. Un «2026-10-02» suelto, con `new Date`, se lee como medianoche
 * UTC, que en Colombia es el día anterior a las 7 p. m.: las gráficas salían
 * corridas un día. Las fechas sin hora se leen como fecha local.
 */
function parseDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}

const shortDate = (value: string) =>
  parseDate(value).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

/** Días entre hoy y una fecha, en días completos (negativo = ya pasó). */
function daysUntil(value: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = parseDate(value);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** true un cuadro después de montar: dispara las transiciones de entrada. */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return mounted;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Cifra que sube contando hasta su valor (ease-out, ~0,8 s). Al cambiar el
 * valor parte del anterior, no de cero: en un refresco solo se mueve lo que cambió.
 */
function CountUp({ value, format = (v) => formatNumber(v) }: { value: number; format?: (v: number) => string }) {
  const [shown, setShown] = useState(prefersReducedMotion() ? value : 0);
  const fromRef = useRef(shown);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 800);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = from + (value - from) * eased;
      fromRef.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  // Mientras anima se redondea al entero para que no bailen decimales.
  return <>{format(shown === value ? value : Math.round(shown))}</>;
}

/* ── Piezas ──────────────────────────────────────────────────────────────── */

/** Encabezado común de las tarjetas: título a la izquierda, control a la derecha. */
function CardHead({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

interface GaugeSegment {
  label: string;
  value: number;
  color: string;
}

/** Variación con flecha, en verde o rojo. */
function Delta({ value, up, hint }: { value: string; up: boolean; hint?: string }) {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1 text-xs">
      <span
        className={cn(
          'inline-flex items-center gap-0.5 font-bold',
          up ? 'text-[#2f6b35] dark:text-green-400' : 'text-rose-600 dark:text-rose-400',
        )}
      >
        {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
        {value}
      </span>
      {hint && <span className="text-muted-foreground">{hint}</span>}
    </p>
  );
}

/* ── Lo que hay que hacer, resultado del año y fincas ───────────────────────────────────── */

interface AlertGroup {
  key: string;
  title: string;
  first: Notification;
  count: number;
  latest: string;
  severity: Notification['severity'];
}

/** Alertas agrupadas por título, las críticas primero y luego las más numerosas. */
function groupAlerts(list: Notification[]): AlertGroup[] {
  const rank = (sev: Notification['severity']) => (sev === 'CRITICAL' ? 0 : sev === 'WARNING' ? 1 : 2);
  const groups = new Map<string, AlertGroup>();
  for (const a of list) {
    const title = alertTitle(a.title);
    const g = groups.get(title);
    if (!g) {
      groups.set(title, { key: title, title, first: a, count: 1, latest: a.createdAt, severity: a.severity });
    } else {
      g.count += 1;
      if (a.createdAt > g.latest) g.latest = a.createdAt;
      if (rank(a.severity) < rank(g.severity)) g.severity = a.severity;
    }
  }
  return [...groups.values()].sort((a, b) => rank(a.severity) - rank(b.severity) || b.count - a.count);
}

type FocusBand = 'urgente' | 'hoy' | 'pendiente';

interface FocusItem {
  key: string;
  band: FocusBand;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail: string;
  meta: string;
  to: string;
}

const FOCUS_BANDS: Record<FocusBand, { label: string; bar: string; chip: Tone; meta: string }> = {
  urgente: { label: 'Urgente', bar: 'bg-rose-500', chip: 'critical', meta: 'font-semibold text-rose-600 dark:text-rose-400' },
  hoy: { label: 'Para hoy', bar: 'bg-amber-500', chip: 'warning', meta: 'text-foreground/80' },
  pendiente: { label: 'Cuando haya tiempo', bar: 'bg-sky-500', chip: 'info', meta: 'text-muted-foreground' },
};

const FOCUS_LIMIT = 8;

/** Lista única de lo que hay que hacer, en franjas de urgencia. */
function FocusList({ items, loading, tasksLink }: { items: FocusItem[]; loading: boolean; tasksLink: string }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, FOCUS_LIMIT);
  const count = (band: FocusBand) => items.filter((i) => i.band === band).length;
  const urgent = count('urgente');
  const today = count('hoy');

  return (
    <Card className="flex min-w-0 flex-col rounded-2xl p-5">
      <CardHead title="Lo que hay que hacer">
        <Button asChild size="sm" className="bg-[#1f4d2e] text-white shadow-sm hover:bg-[#2f6b35]">
          <Link to={tasksLink}>
            Nueva tarea
            <Plus className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardHead>
      {!loading && items.length > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">
          {urgent > 0 ? (
            <>
              <strong className="font-bold text-rose-600 dark:text-rose-400">{formatNumber(urgent)} urgentes</strong>
              {' · '}
            </>
          ) : null}
          {formatNumber(today)} para hoy · {formatNumber(items.length - urgent - today)} sin afán
        </p>
      )}

      {loading ? (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 flex min-h-[220px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <CheckCircle2 className="mb-2 h-8 w-8 text-green-600 dark:text-green-400" />
          <p className="text-sm font-bold text-foreground">Todo en orden</p>
          <p className="mt-0.5 text-sm text-muted-foreground">Nada atrasado, nada por decidir</p>
        </div>
      ) : (
        <div className="mt-3 flex flex-1 flex-col">
          {shown.map((item, i) => {
            const band = FOCUS_BANDS[item.band];
            const newBand = i === 0 || shown[i - 1]!.band !== item.band;
            return (
              <div key={item.key}>
                {newBand && (
                  <p className="mb-1 mt-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0">
                    <span className={cn('h-1.5 w-1.5 rounded-full', band.bar)} />
                    {band.label}
                  </p>
                )}
                <Link
                  to={item.to}
                  className="group flex items-center gap-3 rounded-lg py-2 pl-2 pr-1 transition-colors hover:bg-muted/50"
                >
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', CHIP_TONES[band.chip])}>
                    <item.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>
                  </span>
                  <span className={cn('shrink-0 text-xs tabular-nums', band.meta)}>{item.meta}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </Link>
              </div>
            );
          })}
          {items.length > FOCUS_LIMIT && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-2 self-start text-xs font-semibold text-[#2f6b35] hover:underline dark:text-green-400"
            >
              {expanded ? 'Ver menos' : `Ver ${formatNumber(items.length - FOCUS_LIMIT)} más`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * El año en escalera: la columna de ingresos, los egresos colgando de ella y
 * lo que quedó. Se lee de un vistazo cuánto se comieron los gastos.
 */
function YearResult({
  loading,
  income,
  expense,
  net,
  facts,
}: {
  loading: boolean;
  income: number;
  expense: number;
  net: number;
  facts: Array<{ label: string; value: string; danger?: boolean }>;
}) {
  const mounted = useMounted();
  const scale = Math.max(income, expense, 1);
  const pct = (v: number) => `${((Math.max(0, v) / scale) * 100).toFixed(1)}%`;
  const loss = net < 0;
  const columns = [
    { label: 'Entró', value: income, bottom: 0, height: income, className: 'bg-[#8db36b]/55' },
    { label: 'Salió', value: -expense, bottom: Math.max(0, income - expense), height: Math.min(expense, scale), className: 'bg-[#d4b85a]' },
    { label: loss ? 'Pérdida' : 'Quedó', value: net, bottom: 0, height: Math.abs(net), className: loss ? 'bg-rose-500' : 'bg-[#2f6b35]' },
  ];

  return (
    <Card className="flex min-w-0 flex-col rounded-2xl p-5">
      <CardHead title="Resultado del año">
        <span className="text-xs text-muted-foreground">1 de enero a hoy</span>
      </CardHead>

      {loading ? (
        <div className="mt-4 h-40 animate-pulse rounded-xl bg-muted" />
      ) : income === 0 && expense === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <Wallet className="mb-2 h-7 w-7 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">Sin movimientos este año</p>
        </div>
      ) : (
        <div className="mt-4 grid h-36 grid-cols-3 items-stretch gap-3 border-b border-border">
          {columns.map((c, i) => (
            <div key={c.label} className="relative">
              <span
                className={cn(
                  'absolute inset-x-1 rounded-t-md transition-all duration-700 ease-out motion-reduce:transition-none',
                  c.className,
                )}
                style={{
                  bottom: mounted ? pct(c.bottom) : 0,
                  height: mounted ? pct(c.height) : 0,
                  transitionDelay: `${i * 120}ms`,
                }}
              />
            </div>
          ))}
        </div>
      )}
      {!loading && (income !== 0 || expense !== 0) && (
        <div className="mt-2 grid grid-cols-3 gap-3 text-center">
          {columns.map((c) => (
            <div key={c.label}>
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <p
                className={cn(
                  'truncate text-sm font-bold tabular-nums',
                  c.label === 'Pérdida' ? 'text-rose-600 dark:text-rose-400' : 'text-foreground',
                )}
              >
                {formatCompactCurrency(Math.abs(c.value))}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-border pt-3 sm:grid-cols-2">
        {facts.map((f) => (
          <div key={f.label} className="flex items-baseline justify-between gap-2">
            <span className="truncate text-xs text-muted-foreground">{f.label}</span>
            <span
              className={cn(
                'shrink-0 text-sm font-bold tabular-nums',
                f.danger ? 'text-rose-600 dark:text-rose-400' : 'text-foreground',
              )}
            >
              {loading ? '—' : f.value}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Fincas en barras de utilidad, de la que más deja a la que menos. */
function FarmRanking({
  farms,
  comparison,
  selectedFarmId,
}: {
  farms: Farm[];
  comparison: FarmComparisonRow[];
  selectedFarmId: string;
}) {
  const mounted = useMounted();
  const rows = farms
    .map((farm) => ({ farm, row: comparison.find((c) => c.farmId === farm.id) }))
    .sort((a, b) => (b.row?.netYtd ?? 0) - (a.row?.netYtd ?? 0));
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.row?.netYtd ?? 0)));

  return (
    <Card className="rounded-2xl p-5">
      <CardHead title="Fincas por utilidad">
        <span className="text-xs tabular-nums text-muted-foreground">{formatNumber(farms.length)} predios · en el año</span>
      </CardHead>
      <div className="mt-3 flex flex-col">
        {rows.map(({ farm, row }, i) => {
          const net = row?.netYtd ?? 0;
          return (
            <Link
              key={farm.id}
              to={`/farms/${farm.id}/animals`}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/50 sm:grid-cols-[minmax(0,14rem)_1fr_auto]',
                farm.id === selectedFarmId && 'bg-green-600/5',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">{farm.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {formatNumber(row?.totalAnimals ?? farm._count?.animals ?? 0)} cab
                  {row ? ` · preñez ${formatNumber(row.pregnancyRate, 1)} %` : ''}
                  {farm.hectares ? ` · ${formatNumber(farm.hectares, 1)} ha` : ''}
                </span>
              </span>
              <span
                className={cn(
                  'text-right text-sm font-bold tabular-nums sm:order-last',
                  net < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground',
                )}
              >
                {row ? formatCompactCurrency(net) : '—'}
              </span>
              <span className="col-span-2 block h-2 overflow-hidden rounded-full bg-muted sm:col-span-1">
                <span
                  className={cn(
                    'block h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none',
                    net < 0 ? 'bg-rose-500' : 'bg-[#2f6b35]',
                  )}
                  style={{
                    width: mounted ? `${((Math.abs(net) / maxAbs) * 100).toFixed(1)}%` : '0%',
                    transitionDelay: `${i * 60}ms`,
                  }}
                />
              </span>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

/* ── Piezas del Panel «verde» ────────────────────────────────────────────── */

/** Verde bosque del banner y los botones redondos; el acento de gráficas y barras es #2f6b35. */
const FOREST = '#1f4d2e';

/** Tarjeta de KPI: ícono en cuadro verde suave, cifra grande y una línea de contexto. */
function KpiTile({
  icon: Icon,
  label,
  help,
  value,
  to,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  help?: React.ComponentProps<typeof HelpTip>['term'];
  value: React.ReactNode;
  to?: string;
  children?: React.ReactNode;
}) {
  const body = (
    <Card className="flex h-full items-start gap-3.5 rounded-2xl p-4 transition-shadow hover:shadow-md">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eaf1e4] text-[#2f6b35] dark:bg-green-500/10 dark:text-green-400">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-0.5 truncate text-sm font-medium text-muted-foreground">
          {label}
          {help && <HelpTip term={help} />}
        </p>
        <p className="mt-0.5 truncate text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</p>
        {children}
      </div>
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600/40">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Pestañas segmentadas pequeñas, como el «1M 3M 6M 1Y All» de la referencia. */
function Segmented<T extends string | number>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-muted/70 p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-7 rounded-md px-2.5 text-xs font-semibold transition-colors',
              active ? 'bg-[#2f6b35] text-white shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Dona de la composición del hato con el total en el centro y la leyenda en porcentajes. */
function HerdDonut({ segments, total, loading }: { segments: GaugeSegment[]; total: number; loading: boolean }) {
  const sum = segments.reduce((a, s) => a + s.value, 0);
  if (loading) return <div className="mx-auto mt-4 h-44 w-44 animate-pulse rounded-full bg-muted" />;
  return (
    <>
      <div className="relative mx-auto mt-3 h-44 w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={sum > 0 ? segments : [{ label: 'Sin animales', value: 1, color: 'hsl(var(--muted))' }]}
              dataKey="value"
              nameKey="label"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={sum > 0 ? 2 : 0}
              stroke="none"
              startAngle={90}
              endAngle={-270}
              animationDuration={900}
            >
              {(sum > 0 ? segments : [{ color: 'hsl(var(--muted))' }]).map((s, i) => (
                <Cell key={i} fill={s.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-2xl font-bold leading-none tabular-nums text-foreground">
            <CountUp value={total} />
          </p>
          <p className="mt-1 text-xs text-muted-foreground">cabezas</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-foreground/80">{s.label}</span>
            <span className="tabular-nums text-muted-foreground">{formatNumber(s.value)}</span>
            <span className="w-11 text-right font-semibold tabular-nums text-foreground">
              {sum > 0 ? `${formatNumber((s.value / sum) * 100)} %` : '—'}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const BATCH_TYPE_LABELS: Record<BatchType, string> = {
  FATTENING: 'Ceba',
  REPRODUCTIVE: 'Reproductivo',
  MILKING: 'Ordeño',
  SANITARY: 'Sanitario',
  QUARANTINE: 'Cuarentena',
};

/* Una sola foto de la finca, encuadrada distinto por tipo de lote: cada tarjeta
   se ve propia sin cargar cinco imágenes. */
const BATCH_PHOTO_POSITION: Record<BatchType, string> = {
  FATTENING: '18% 88%',
  REPRODUCTIVE: '82% 70%',
  MILKING: '55% 92%',
  SANITARY: '35% 40%',
  QUARANTINE: '95% 30%',
};

type DashboardBatch = Batch & { farmId: string };

/** Tarjeta de lote con foto, como los «Featured Projects» de la referencia. */
function BatchFeatureCard({ batch }: { batch: DashboardBatch }) {
  const mounted = useMounted();
  const avg = batch.avgWeightKg != null ? Number(batch.avgWeightKg) : null;
  const target = batch.targetWeightKg != null ? Number(batch.targetWeightKg) : null;
  const progress = avg != null && target ? Math.max(0, Math.min(1, avg / target)) : null;
  const to = `/farms/${batch.farmId}/batches`;

  return (
    <Card className="group flex flex-col overflow-hidden rounded-2xl p-0 transition-shadow hover:shadow-md">
      <Link to={to} className="relative block h-32 overflow-hidden" tabIndex={-1} aria-hidden>
        <span
          className="absolute inset-0 bg-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none"
          style={{
            backgroundImage: 'url(/agro_hero_bg.png)',
            backgroundSize: '260%',
            backgroundPosition: BATCH_PHOTO_POSITION[batch.batchType],
          }}
        />
        <span className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-[#1f4d2e] shadow-sm">
          {BATCH_TYPE_LABELS[batch.batchType] ?? batch.batchType}
        </span>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground">{batch.name || batch.code}</p>
            <p className="truncate text-xs text-muted-foreground">
              {batch.paddock?.name ? `Potrero ${batch.paddock.name}` : batch.code}
            </p>
          </div>
          <Link
            to={to}
            aria-label={`Abrir lote ${batch.name || batch.code}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
            style={{ background: FOREST }}
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div>
            <p className="text-base font-bold tabular-nums text-foreground">{formatNumber(batch.headCount)}</p>
            <p className="text-xs text-muted-foreground">Cabezas</p>
          </div>
          <div>
            <p className="text-base font-bold tabular-nums text-foreground">
              {avg != null ? `${formatNumber(avg)} kg` : '—'}
            </p>
            <p className="text-xs text-muted-foreground">Peso promedio</p>
          </div>
        </div>

        <div className="mt-auto pt-3">
          {progress != null ? (
            <>
              <div className="flex items-baseline justify-between text-xs">
                <span className="tabular-nums text-muted-foreground">
                  {formatNumber(avg!)} / {formatNumber(target!)} kg
                </span>
                <span className="font-semibold tabular-nums text-foreground">{formatNumber(progress * 100)} % de la meta</span>
              </div>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-[#2f6b35] transition-[width] duration-700 ease-out motion-reduce:transition-none dark:bg-green-500"
                  style={{ width: mounted ? `${(progress * 100).toFixed(1)}%` : '0%' }}
                />
              </span>
            </>
          ) : (
            <p className="border-t border-border/60 pt-2 text-xs text-muted-foreground">Sin meta de peso definida</p>
          )}
        </div>
      </div>
    </Card>
  );
}

/* ── Página ──────────────────────────────────────────────────────────────── */

export function DashboardPage() {
  const { currentOrganizationId, role, user } = useAuthStore();
  // En el celular el Panel arranca en la finca activa (la de la pestaña Hato),
  // como en el diseño móvil; en escritorio sigue arrancando en «Todas».
  const [selectedFarmId, setSelectedFarmId] = useState<string>(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
      ? (useAuthStore.getState().currentFarmId ?? '')
      : '',
  );
  const [trendDays, setTrendDays] = useState<number>(30);
  const [trendSeries, setTrendSeries] = useState<'totalAnimals' | 'netYtd'>('totalAnimals');
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const weekday = now.toLocaleDateString('es-CO', { weekday: 'long' });
  const dateLabel = now.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

  const { data: orgs } = useOrganizations();
  const activeOrg = orgs?.find((o) => o.id === currentOrganizationId);

  const {
    data: farms,
    isLoading: farmsLoading,
    isError: farmsError,
    refetch: refetchFarms,
  } = useFarms(currentOrganizationId);
  const activeFarm = farms?.find((f) => f.id === selectedFarmId);

  const { data: dashboard, isLoading: dashboardLoading } = useExecutiveDashboard(
    selectedFarmId || undefined,
  );
  const { data: trendData, isLoading: trendLoading } = useKpiTrend({
    farmId: selectedFarmId || undefined,
    days: trendDays,
  });
  const { data: comparison } = useFarmComparison();

  // Con 50 los contadores se quedaban cortos: la org demo tiene más de 200
  // sin leer y «50 alertas» era el tope de la página, no el total.
  const { data: alertsData, isLoading: alertsLoading } = useNotifications({
    limit: 300,
    unreadOnly: true,
  });

  // Sin finca activa, las tareas se piden para todas las fincas y se juntan.
  const taskFarmIds = useMemo(() => {
    if (selectedFarmId) return [selectedFarmId];
    return (farms ?? []).map((f) => f.id);
  }, [farms, selectedFarmId]);
  const { data: allTasks, isLoading: tasksLoading } = useTasksByFarms(taskFarmIds);

  const kpis = dashboard?.totals;
  const showContent = farms && farms.length > 0;
  const isGlobalLoading = farmsLoading || dashboardLoading;

  const canSeeReceivables = role != null && FINANCE_ROLES.includes(role);
  const { data: receivables } = useReceivablesSummary(
    canSeeReceivables ? selectedFarmId || undefined : undefined,
  );

  /* Superficie: la de la finca activa, o la suma de todas. Sin ella no hay carga animal. */
  const hectares = useMemo(() => {
    if (activeFarm) return activeFarm.hectares ?? null;
    const withArea = (farms ?? []).filter((f) => f.hectares != null);
    if (withArea.length === 0) return null;
    return withArea.reduce((acc, f) => acc + (f.hectares ?? 0), 0);
  }, [activeFarm, farms]);

  /* Todo lo del Panel se vuelve a pedir cada minuto, solo con la pestaña a la vista. */
  const queryClient = useQueryClient();
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      await Promise.all(
        [['analytics-dashboard'], ['analytics-trend'], ['analytics-comparison'], ['notifications'], ['tasks'], ['milk']].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ).catch(() => {});
    }, 60_000);
    return () => clearInterval(id);
  }, [queryClient]);

  /* Series y variaciones: solo las que el histórico permite calcular de verdad. */
  const trend = useMemo(
    () =>
      (trendData ?? []).map((p, i, arr) => ({
        ...p,
        animalsChange: i > 0 ? p.totalAnimals - arr[i - 1]!.totalAnimals : 0,
      })),
    [trendData],
  );
  /* Saltos del inventario: un cambio de golpe (altas RFID, una compra, una
     venta) se marca en la gráfica con su cifra para que no parezca un error. */
  const animalJumps = trend.filter(
    (p, i) => i > 0 && Math.abs(p.animalsChange) >= Math.max(3, trend[i - 1]!.totalAnimals * 0.1),
  );
  const firstPoint = trend[0];
  const lastPoint = trend[trend.length - 1];
  const periodHint = trendDays === 365 ? 'en 12 meses' : `en ${trendDays} días`;
  const netDelta = firstPoint && lastPoint ? lastPoint.netYtd - firstPoint.netYtd : null;
  const animalDelta =
    firstPoint && lastPoint ? lastPoint.totalAnimals - firstPoint.totalAnimals : null;
  const stockingRate = hectares && hectares > 0 ? (kpis?.totalAnimals ?? 0) / hectares : null;

  /* Triaje: se cuenta por tipo de alerta, que es lo que el backend ya clasifica.
     Las «Tarea vencida» se dejan fuera: las tareas ya tienen su propia fila y su
     tabla, y contarlas aquí otra vez inflaba «Otras alertas» con más de cien. */
  const alerts = useMemo(
    () => (alertsData?.data ?? []).filter((a) => (a.type as string) !== 'TASK_OVERDUE'),
    [alertsData],
  );
  const countByType = (types: Notification['type'][]) =>
    alerts.filter((a) => types.includes(a.type)).length;
  const WITHHOLD_TYPES: Notification['type'][] = ['WITHHOLD_ENDING', 'WITHHOLD_ACTIVE'];
  const PREGNANCY_TYPES: Notification['type'][] = ['PREGNANCY_DIAGNOSIS_DUE'];
  const VACCINE_TYPES: Notification['type'][] = ['VACCINE_DUE'];
  const CLASSIFIED = [...WITHHOLD_TYPES, ...PREGNANCY_TYPES, ...VACCINE_TYPES];

  const withholdCount = countByType(WITHHOLD_TYPES);
  const pregnancyCount = countByType(PREGNANCY_TYPES);
  const vaccineCount = countByType(VACCINE_TYPES);
  // CLASSIFIED se rearma en cada render pero su contenido es constante: no
  // entra en las dependencias a propósito, o el memo no memorizaría nada.
  const otherAlerts = useMemo(() => alerts.filter((a) => !CLASSIFIED.includes(a.type)), [alerts]);

  const openTasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS')
        .sort((a, b) => {
          const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db;
        }),
    [allTasks],
  );
  const heroFarm = activeFarm ?? (farms?.length === 1 ? farms[0] : undefined);

  /* Vista «Foco»: tareas, decisiones y alertas sueltas en una sola lista por
     urgencia. Las alertas que ya tienen fila propia (retiros, preñeces,
     vacunas) entran una vez, como fila, y no repetidas por animal. */
  const focusItems = useMemo(() => {
    const items: FocusItem[] = [];
    const taskItem = (t: Task, band: FocusBand): FocusItem => {
      const left = t.dueDate ? daysUntil(t.dueDate) : 0;
      return {
        key: `t-${t.id}`,
        band,
        icon: Clock,
        title: t.title,
        detail: t.worker?.fullName ?? 'Sin asignar',
        meta: left < 0 ? `${Math.abs(left)} d tarde` : 'Hoy',
        to: `/farms/${t.farmId}/tasks`,
      };
    };
    const farmPath = (section: string) => (selectedFarmId ? `/farms/${selectedFarmId}/${section}` : '/farms');

    if (withholdCount > 0)
      items.push({
        key: 'retiros',
        band: 'urgente',
        icon: ShieldAlert,
        title: 'Retiros ICA activos',
        detail: 'Animales en tiempo de retiro: ni leche ni carne a la venta',
        meta: `${formatNumber(withholdCount)} animales`,
        to: '/compliance',
      });
    for (const t of openTasks) if (t.dueDate && daysUntil(t.dueDate) < 0) items.push(taskItem(t, 'urgente'));
    for (const t of openTasks) if (t.dueDate && daysUntil(t.dueDate) === 0) items.push(taskItem(t, 'hoy'));
    if (pregnancyCount > 0)
      items.push({
        key: 'prenez',
        band: 'hoy',
        icon: Heart,
        title: 'Preñeces por confirmar',
        detail: 'Diagnóstico de gestación pendiente',
        meta: `${formatNumber(pregnancyCount)} vacas`,
        to: farmPath('reproduction'),
      });
    if (vaccineCount > 0)
      items.push({
        key: 'vacunas',
        band: 'hoy',
        icon: Syringe,
        title: 'Vacunaciones pendientes',
        detail: 'Animales con vacuna por aplicar',
        meta: `${formatNumber(vaccineCount)} animales`,
        to: farmPath('health'),
      });
    for (const g of groupAlerts(otherAlerts)) {
      const rfidFarm = g.first.farmId ?? heroFarm?.id;
      items.push({
        key: `a-${g.key}`,
        band: g.severity === 'CRITICAL' ? 'urgente' : g.severity === 'WARNING' ? 'hoy' : 'pendiente',
        icon: NOTIFICATION_ICONS[g.first.type] ?? Info,
        title: g.count > 1 ? `${g.title} ×${formatNumber(g.count)}` : g.title,
        detail: g.first.message,
        meta: shortDate(g.latest),
        to: g.first.link ?? (/RFID|chapeta/i.test(g.title) && rfidFarm ? `/farms/${rfidFarm}/rfid` : '/dashboard'),
      });
    }
    const order: Record<FocusBand, number> = { urgente: 0, hoy: 1, pendiente: 2 };
    return items.sort((a, b) => order[a.band] - order[b.band]);
  }, [openTasks, otherAlerts, withholdCount, pregnancyCount, vaccineCount, selectedFarmId, heroFarm?.id]);

  /* Composición del hato para la dona: tres grupos que no se solapan. */
  const females = kpis?.females ?? 0;
  const males = kpis?.males ?? 0;
  const lactating = Math.min(kpis?.lactating ?? 0, females);

  const incomeYtd = kpis?.incomeYtd ?? 0;
  const expenseYtd = kpis?.expenseYtd ?? 0;
  const netYtd = kpis?.netYtd ?? 0;

  const tasksLink = selectedFarmId ? `/farms/${selectedFarmId}/tasks` : '/farms';
  const heroPlace = heroFarm
    ? [heroFarm.municipality, heroFarm.department].filter(Boolean).join(', ')
    : null;

  const seriesFormat = trendSeries === 'totalAnimals' ? (v: number) => formatNumber(v) : formatCompactCurrency;

  /* Tooltip en burbuja verde con piquito, como el «Total 3001» de la referencia. */
  function TrendTooltip({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: Array<{ value?: unknown; payload?: { date?: string; animalsChange?: number } }>;
  }) {
    if (!active || !payload?.length) return null;
    const point = payload[0];
    const date = point?.payload?.date;
    const change = trendSeries === 'totalAnimals' ? (point?.payload?.animalsChange ?? 0) : 0;
    return (
      <div className="relative -translate-y-2 rounded-lg bg-[#2f6b35] px-3 py-1.5 text-center text-white shadow-lg">
        {date && <p className="text-xs font-medium opacity-80">{shortDate(date)}</p>}
        <p className="text-sm font-bold tabular-nums">{seriesFormat(Number(point?.value ?? 0))}</p>
        {change !== 0 && (
          <p className="text-xs font-semibold opacity-90">
            {change > 0 ? '+' : '−'}
            {formatNumber(Math.abs(change))} ese día
          </p>
        )}
        <span className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 bg-[#2f6b35]" />
      </div>
    );
  }

  /* Lotes activos de las fincas a la vista, los más grandes primero. */
  const batchQueries = useQueries({
    queries: taskFarmIds.map((farmId) => ({
      queryKey: ['batches', farmId, undefined],
      queryFn: () =>
        apiClient
          .get<{ data: { data: Batch[] } }>(`/batches?farmId=${farmId}`)
          .then((r) => r.data.data.data),
    })),
  });
  const batchesLoading = batchQueries.some((q) => q.isLoading);
  const featuredBatches: DashboardBatch[] = batchQueries
    .flatMap((q, i) => (q.data ?? []).map((b) => ({ ...b, farmId: taskFarmIds[i]! })))
    .filter((b) => b.status === 'ACTIVE')
    .sort((a, b) => b.headCount - a.headCount);
  const batchesLink = heroFarm ? `/farms/${heroFarm.id}/batches` : '/farms';

  /* Leche del último día con registro, para la tarjeta de KPI. */
  const { data: milkDays } = useFarmProduction(heroFarm?.id, 'daily');
  const lastMilk = milkDays?.[milkDays.length - 1];
  const weekAgoMilk = milkDays && milkDays.length >= 8 ? milkDays[milkDays.length - 8] : undefined;
  const milkDelta =
    lastMilk && weekAgoMilk && weekAgoMilk.totalLiters > 0
      ? (lastMilk.totalLiters / weekAgoMilk.totalLiters - 1) * 100
      : null;

  /* La frase del banner: lo más importante del día, en una línea. */
  const urgentCount = focusItems.filter((i) => i.band === 'urgente').length;
  const heroLine =
    urgentCount > 0
      ? `Hoy hay ${formatNumber(urgentCount)} ${urgentCount === 1 ? 'asunto urgente' : 'asuntos urgentes'}.`
      : animalDelta !== null && animalDelta > 0
        ? `Tu hato creció ${formatNumber(animalDelta)} cabezas ${periodHint}.`
        : 'Todo al día en la finca.';

  const donutSegments: GaugeSegment[] = [
    { label: 'En ordeño', value: lactating, color: '#2f6b35' },
    { label: 'Otras hembras', value: females - lactating, color: '#8db36b' },
    { label: 'Machos', value: males, color: '#d4b85a' },
  ];

  // Celular: lo que muestra el encabezado verde (PanelMovil).
  const tasksOverdueMovil = openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0).length;
  const rfidAlerts = alerts.filter((a) => /RFID|chapeta/i.test(a.title));

  return (
    <>
      {/* 0 · Celular: encabezado verde y «Requiere decisión». Fuera del
          PageContainer para que el encabezado llegue al borde de arriba y no
          mueva el escritorio (ver MobileHero). */}
      {showContent && (
        <PanelMovil
          greeting={greeting}
          firstName={user?.firstName}
          initials={[user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?'}
          farms={farms}
          selectedFarmId={selectedFarmId}
          onSelectFarm={setSelectedFarmId}
          farm={heroFarm}
          loading={isGlobalLoading}
          totalAnimals={kpis?.totalAnimals ?? 0}
          animalDelta={animalDelta}
          periodHint={periodHint}
          hectares={hectares}
          openTasks={openTasks}
          tasksOverdue={tasksOverdueMovil}
          withholdCount={withholdCount}
          pregnancyCount={pregnancyCount}
          vaccineCount={vaccineCount}
          rfidCount={rfidAlerts.length}
          rfidTitle={rfidAlerts[0] ? alertTitle(rfidAlerts[0].title) : undefined}
        />
      )}

    <PageContainer>
      {farmsError && !farms ? (
        <ErrorState
          title="No se pudo cargar el panel"
          description="Hubo un problema al contactar el servidor. Revisa tu conexión e intenta de nuevo."
          onRetry={() => refetchFarms()}
        />
      ) : !farmsLoading && !showContent ? (
        <EmptyState
          icon={MapPin}
          title="Sin fincas registradas"
          description="Crea tu primera finca para empezar a gestionar tu hato y finanzas en AgriTech ERP"
          action={
            <Button asChild>
              <Link to="/farms/new">
                <Plus className="mr-1.5 h-4 w-4" />
                Crear primera finca
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* 1 · Banner: saludo, la frase del día y los filtros. En el
              celular lo reemplaza el encabezado verde de PanelMovil. */}
          <section
            className="relative overflow-hidden rounded-3xl px-6 py-7 text-white shadow-sm max-md:hidden sm:px-8"
            style={{ background: `linear-gradient(110deg, ${FOREST} 0%, #24573a 55%, #2f6b35 100%)` }}
          >
            <span
              aria-hidden
              className="absolute inset-y-0 right-0 hidden w-[55%] bg-cover bg-center md:block"
              style={{
                backgroundImage: 'url(/agro_hero_bg.png)',
                maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,.85) 45%, #000 100%)',
                WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,.85) 45%, #000 100%)',
              }}
            />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 max-w-xl">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  <MapPin className="h-3.5 w-3.5" />
                  {heroFarm ? `${heroFarm.name}${heroPlace ? ` · ${heroPlace}` : ''}` : 'Todas las fincas'}
                </span>
                <h1 className="mt-3 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                  {greeting}
                  {user?.firstName ? `, ${user.firstName}` : ''}.
                  <br />
                  {heroLine}
                </h1>
                <p className="mt-2 text-sm text-white/75">
                  <span className="capitalize">{weekday}</span> {dateLabel}
                  {activeOrg?.name ? ` · ${activeOrg.name}` : ''}
                </p>
              </div>

              {showContent && (
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="farm-selector" className="sr-only">
                    Finca
                  </label>
                  <div className="relative">
                    <select
                      id="farm-selector"
                      value={selectedFarmId}
                      onChange={(e) => setSelectedFarmId(e.target.value)}
                      className="h-9 cursor-pointer appearance-none rounded-lg border border-white/25 bg-white/15 py-0 pl-3 pr-9 text-sm font-medium leading-9 text-white backdrop-blur-sm transition-colors hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/40 [&>option]:text-foreground"
                    >
                      <option value="">Todas las fincas</option>
                      {farms.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/80" />
                  </div>
                  <Button asChild className="bg-white text-[#1f4d2e] shadow-sm hover:bg-white/90">
                    <Link to="/reports">
                      Reportes
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* 2 · Cuatro cifras con ícono. En el celular ya están en el encabezado. */}
          <div className="grid grid-cols-1 gap-4 max-md:hidden sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile
              icon={Beef}
              label="Cabezas"
              value={isGlobalLoading ? '—' : <CountUp value={kpis?.totalAnimals ?? 0} />}
              to={selectedFarmId ? `/farms/${selectedFarmId}/animals` : undefined}
            >
              {animalDelta !== null && animalDelta !== 0 ? (
                <Delta
                  value={`${animalDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(animalDelta))}`}
                  up={animalDelta > 0}
                  hint={periodHint}
                />
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  {stockingRate !== null ? `${formatNumber(stockingRate, 2)} cab/ha` : 'sin cambio'}
                </p>
              )}
            </KpiTile>
            <KpiTile
              icon={Milk}
              label="Leche del día"
              value={
                lastMilk ? (
                  <>
                    <CountUp value={lastMilk.totalLiters} format={(v) => formatNumber(v, 1)} /> L
                  </>
                ) : (
                  '—'
                )
              }
              to={heroFarm ? `/farms/${heroFarm.id}/milk` : undefined}
            >
              {milkDelta !== null && Math.abs(milkDelta) >= 0.1 ? (
                <Delta
                  value={`${milkDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(milkDelta), 1)} %`}
                  up={milkDelta > 0}
                  hint="vs. hace una semana"
                />
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  {heroFarm ? (lastMilk ? shortDate(lastMilk.period) : 'sin ordeños') : 'elige una finca'}
                </p>
              )}
            </KpiTile>
            <KpiTile
              icon={Wallet}
              label="Utilidad del año"
              help="utilidadNeta"
              value={isGlobalLoading ? '—' : <CountUp value={netYtd} format={formatCompactCurrency} />}
            >
              {netDelta !== null && netDelta !== 0 ? (
                <Delta
                  value={`${netDelta > 0 ? '+' : '−'}${formatCompactCurrency(Math.abs(netDelta))}`}
                  up={netDelta > 0}
                  hint={periodHint}
                />
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">del 1 de enero a hoy</p>
              )}
            </KpiTile>
            <KpiTile
              icon={Heart}
              label="Preñez"
              help="tasaPrenez"
              value={isGlobalLoading ? '—' : `${formatNumber(kpis?.pregnancyRate ?? 0, 1)} %`}
            >
              <p className="mt-1 text-xs text-muted-foreground">
                {kpis?.avgCalvingInterval ? `IEP ${formatNumber(kpis.avgCalvingInterval)} días` : 'sin partos para IEP'}
                {kpis?.avgDailyGainKg ? ` · GMD ${formatNumber(kpis.avgDailyGainKg, 2)} kg` : ''}
              </p>
            </KpiTile>
          </div>

          {/* 3 · Evolución y composición del hato. */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[2fr_1fr]">
            <Card className="flex min-w-0 flex-col rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">Evolución</h2>
                  {trendSeries === 'totalAnimals' && animalDelta !== null && animalDelta !== 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                        animalDelta > 0
                          ? 'bg-[#eaf1e4] text-[#2f6b35] dark:bg-green-500/10 dark:text-green-400'
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
                      )}
                    >
                      {animalDelta > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {animalDelta > 0 ? '+' : '−'}
                      {formatNumber(Math.abs(animalDelta))}
                    </span>
                  )}
                  {trendSeries === 'netYtd' && netDelta !== null && netDelta !== 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                        netDelta > 0
                          ? 'bg-[#eaf1e4] text-[#2f6b35] dark:bg-green-500/10 dark:text-green-400'
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
                      )}
                    >
                      {netDelta > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {formatCompactCurrency(Math.abs(netDelta))}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented
                    label="Serie"
                    value={trendSeries}
                    onChange={setTrendSeries}
                    options={[
                      { value: 'totalAnimals', label: 'Cabezas' },
                      { value: 'netYtd', label: 'Utilidad' },
                    ]}
                  />
                  <Segmented
                    label="Periodo del histórico"
                    value={trendDays}
                    onChange={setTrendDays}
                    options={TREND_RANGES.map((r) => ({ value: r.days, label: r.tab }))}
                  />
                </div>
              </div>

              {trendLoading ? (
                <div className="mt-4 min-h-[260px] flex-1 animate-pulse rounded-xl bg-muted" />
              ) : trend.length > 1 ? (
                <div className="mt-4 min-h-[260px] w-full flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ top: 24, right: 8, bottom: 0, left: -8 }}>
                      <defs>
                        <linearGradient id="dashGreen" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#2f6b35" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#2f6b35" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeDasharray="4 4" className="stroke-border" />
                      <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        fontSize={12}
                        minTickGap={32}
                        className="fill-muted-foreground"
                        tickFormatter={(str: string) => (Number.isNaN(new Date(str).getTime()) ? str : shortDate(str))}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        fontSize={12}
                        width={52}
                        domain={['auto', 'auto']}
                        className="fill-muted-foreground"
                        tickFormatter={(v: number) => seriesFormat(v)}
                      />
                      <ChartTooltip
                        content={<TrendTooltip />}
                        cursor={{ stroke: '#2f6b35', strokeWidth: 1, strokeDasharray: '4 4' }}
                      />
                      <Area
                        key={trendSeries}
                        type="monotone"
                        dataKey={trendSeries}
                        stroke="#2f6b35"
                        strokeWidth={2.5}
                        fill="url(#dashGreen)"
                        activeDot={{ r: 5, fill: '#2f6b35', stroke: '#fff', strokeWidth: 2 }}
                        animationDuration={900}
                      />
                      {trendSeries === 'totalAnimals' &&
                        animalJumps.map((p) => (
                          <ReferenceDot
                            key={p.date}
                            x={p.date}
                            y={p.totalAnimals}
                            r={6}
                            fill="#fff"
                            stroke="#2f6b35"
                            strokeWidth={2.5}
                            label={{
                              value: `${p.animalsChange > 0 ? '+' : '−'}${formatNumber(Math.abs(p.animalsChange))} ${p.animalsChange > 0 ? 'altas' : 'salidas'}`,
                              position: 'left',
                              offset: 10,
                              fontSize: 12,
                              fontWeight: 700,
                              fill: '#2f6b35',
                            }}
                          />
                        ))}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-4 flex min-h-[260px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
                  <Info className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm font-bold text-foreground">Sin histórico todavía</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Registra pesajes y movimientos financieros para ver la evolución
                  </p>
                </div>
              )}
            </Card>

            <Card className="flex min-w-0 flex-col rounded-2xl p-5">
              <CardHead title="Composición del hato">
                <Link
                  to={selectedFarmId ? `/farms/${selectedFarmId}/animals` : '/farms'}
                  className="text-xs font-semibold text-[#2f6b35] hover:underline dark:text-green-400"
                >
                  Ver animales
                </Link>
              </CardHead>
              <HerdDonut segments={donutSegments} total={kpis?.totalAnimals ?? 0} loading={isGlobalLoading} />
            </Card>
          </div>

          {/* 4 · Lotes en tarjetas con foto. */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">Lotes ganaderos</h2>
              <Link to={batchesLink} className="text-xs font-semibold text-[#2f6b35] hover:underline dark:text-green-400">
                Ver todos
              </Link>
            </div>
            {batchesLoading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-72 animate-pulse rounded-2xl bg-muted" />
                ))}
              </div>
            ) : featuredBatches.length === 0 ? (
              <Card className="flex flex-col items-center justify-center gap-1 rounded-2xl border-dashed p-8 text-center">
                <Layers className="mb-1 h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">Aún no hay lotes activos</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Agrupa los animales en lotes de ceba, ordeño o reproducción para seguir su peso y su avance aquí.
                </p>
                <Button asChild size="sm" className="mt-3 text-white hover:opacity-90" style={{ background: FOREST }}>
                  <Link to={batchesLink}>
                    Crear lote
                    <Plus className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {featuredBatches.slice(0, 3).map((b) => (
                  <BatchFeatureCard key={b.id} batch={b} />
                ))}
              </div>
            )}
          </section>

          {/* 5 · Lo que hay que hacer y el resultado del año. */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
            <FocusList items={focusItems} loading={tasksLoading || alertsLoading} tasksLink={tasksLink} />
            <YearResult
              loading={isGlobalLoading}
              income={incomeYtd}
              expense={expenseYtd}
              net={netYtd}
              facts={[
                {
                  label: 'Margen neto',
                  value: incomeYtd > 0 ? `${formatNumber((netYtd / incomeYtd) * 100, 1)} %` : '—',
                },
                {
                  label: 'Costo por cabeza',
                  value: kpis?.totalAnimals ? formatCompactCurrency(expenseYtd / kpis.totalAnimals) : '—',
                },
                { label: 'Venta de leche', value: formatCompactCurrency(kpis?.milkSalesYtd ?? 0) },
                ...(canSeeReceivables && receivables
                  ? [{ label: 'Cartera vencida', value: formatCompactCurrency(receivables.receivable.overdue), danger: true }]
                  : []),
              ]}
            />
          </div>

          {/* 6 · Fincas por utilidad: solo con más de un predio. */}
          {(farms?.length ?? 0) > 1 && (
            <FarmRanking farms={farms ?? []} comparison={comparison ?? []} selectedFarmId={selectedFarmId} />
          )}

          {/* 7 · Las palabras del Panel, explicadas. Plegado: quien ya las sabe no las ve. */}
          <Glosario
            claves={['cargaAnimal', 'gmd', 'iep', 'tasaPrenez', 'kilosEnPie', 'utilidadNeta', 'margenNeto', 'ytd']}
          />
        </div>
      )}
    </PageContainer>
    </>
  );
}
