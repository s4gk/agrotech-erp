import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Droplets,
  Heart,
  Info,
  LandPlot,
  LayoutGrid,
  MapPin,
  Milk,
  Moon,
  Plus,
  Rows3,
  ShieldAlert,
  Sun,
  Sunrise,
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
} from 'recharts';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { PageContainer } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Button } from '@/components/ui/button';
import { useFarms } from '@/hooks/useFarms';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useExecutiveDashboard, useFarmComparison, useKpiTrend } from '@/hooks/useAnalytics';
import { useNotifications, type Notification } from '@/hooks/useNotifications';
import { useTasksByFarms, type Task } from '@/hooks/useWorkforce';
import { useReceivablesSummary } from '@/hooks/useReceivables';
import { useFarmProduction, useLactationStatus } from '@/hooks/useMilk';
import { alertTitle } from '@/lib/alert-titles';
import { Glosario, HelpTip } from '@/components/ui/help-tip';
import { cn, formatCompactCurrency, formatCurrency, formatNumber } from '@/lib/utils';
import { PanelMovil } from '@/pages/dashboard/PanelMovil';

/* ─────────────────────────────────────────────────────────────────────────────
   Panel

   Tarjetas blancas sobre fondo gris claro con un solo acento verde, al estilo
   de los tableros agrícolas tipo «FarmVista»: saludo arriba, una fila de
   tarjetas de resumen (hoy, hato, superficie y utilidad), la evolución junto a
   la foto de la finca, y abajo las tareas y lo que exige una decisión.
   El verde vive solo en esta pantalla: no toca los tokens globales.
   ────────────────────────────────────────────────────────────────────────── */

const FARM_TYPE_LABELS: Record<string, string> = {
  DUAL_PURPOSE: 'Doble propósito',
  BEEF: 'Ceba',
  DAIRY: 'Leche',
};

const FARM_TYPE_VARIANTS: Record<string, 'success' | 'warning' | 'info'> = {
  DUAL_PURPOSE: 'success',
  BEEF: 'warning',
  DAIRY: 'info',
};

const TREND_RANGES = [
  { days: 30, label: 'Últimos 30 días', short: '30 días' },
  { days: 90, label: 'Últimos 90 días', short: '90 días' },
  { days: 365, label: 'Últimos 12 meses', short: '12 meses' },
];

const FINANCE_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ACCOUNTANT];

/** Verde de acento del Panel (green-600). Recharts necesita el valor, no la clase. */
const GREEN = '#16a34a';

type Tone = 'critical' | 'warning' | 'info' | 'muted';

const CHIP_TONES: Record<Tone, string> = {
  critical: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  info: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  muted: 'bg-muted text-muted-foreground',
};

const SEVERITY_TONE: Record<Notification['severity'], Tone> = {
  CRITICAL: 'critical',
  WARNING: 'warning',
  INFO: 'info',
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

/**
 * Ordeño: litros del último día con registros, su variación contra la semana
 * anterior y las barras de los últimos 14 días. Necesita una finca concreta,
 * porque la producción se consulta por finca.
 */
function MilkCard({ farmId, farmName }: { farmId?: string; farmName?: string }) {
  const { data: production, isLoading } = useFarmProduction(farmId, 'daily');
  const { data: status } = useLactationStatus(farmId);
  const mounted = useMounted();

  const days = production ?? [];
  const last = days[days.length - 1];
  const weekAgo = days.length >= 8 ? days[days.length - 8] : undefined;
  const delta = last && weekAgo && weekAgo.totalLiters > 0 ? (last.totalLiters / weekAgo.totalLiters - 1) * 100 : null;
  const bars = days.slice(-14);
  const maxLiters = Math.max(1, ...bars.map((d) => d.totalLiters));
  const daysSince = last ? -daysUntil(last.period) : null;
  // La sesión de la tarde puede quedar abierta hasta la noche: un día de margen.
  const stale = daysSince !== null && daysSince > 1;

  return (
    <Card className="flex flex-col rounded-2xl p-5">
      <CardHead title="Ordeño">
        <Link
          to={farmId ? `/farms/${farmId}/milk` : '/farms'}
          className="text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
        >
          Ir a ordeño
        </Link>
      </CardHead>

      {!farmId ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <Milk className="mb-2 h-7 w-7 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">Elige una finca</p>
          <p className="mt-0.5 text-sm text-muted-foreground">La producción de leche se ve finca por finca</p>
        </div>
      ) : isLoading ? (
        <div className="mt-4 min-h-[200px] flex-1 animate-pulse rounded-xl bg-muted" />
      ) : !last ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
          <Milk className="mb-2 h-7 w-7 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">Sin ordeños registrados</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {farmName ? `${farmName} no tiene ordeños todavía` : 'Registra el primer ordeño para ver la producción'}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {daysSince === 0 ? 'Hoy' : daysSince === 1 ? 'Ayer' : shortDate(last.period)}
              </p>
              <p className="mt-0.5 text-3xl font-bold leading-none tracking-tight tabular-nums text-foreground">
                <CountUp value={last.totalLiters} format={(v) => formatNumber(v, 1)} />
                <span className="ml-1 text-base font-bold text-muted-foreground">L</span>
              </p>
              {delta !== null && Math.abs(delta) >= 0.1 ? (
                <Delta
                  value={`${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), 1)} %`}
                  up={delta > 0}
                  hint="vs. una semana antes"
                />
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">igual que hace una semana</p>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: 'Por vaca', value: `${formatNumber(last.avgPerCow, 1)} L` },
                { label: 'En ordeño', value: formatNumber(status?.lactating ?? last.cowsMilked ?? 0) },
                { label: 'DEL prom.', value: status?.avgDim ? `${formatNumber(status.avgDim)} d` : '—' },
              ].map((c) => (
                <div key={c.label} className="rounded-lg bg-muted/60 px-2.5 py-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
                  <p className="text-sm font-bold tabular-nums text-foreground">{c.value}</p>
                </div>
              ))}
            </div>
          </div>

          {stale && (
            <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Sin ordeños registrados desde el {shortDate(last.period)} · {daysSince} días
            </p>
          )}

          {/* Barras de los últimos 14 días con registros; crecen al cargar. */}
          <div className="mt-4 flex min-h-[7rem] flex-1 items-end gap-1.5" role="img" aria-label="Litros por día, últimos 14 días">
            {bars.map((d, i) => {
              const isLast = i === bars.length - 1;
              return (
                <div key={d.period} className="group/bar relative flex flex-1 self-stretch flex-col justify-end">
                  <span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-green-600 px-2 py-1 text-xs font-bold text-white shadow group-hover/bar:block">
                    {shortDate(d.period)} · {formatNumber(d.totalLiters, 1)} L
                  </span>
                  <span
                    className={cn(
                      'block w-full rounded-t-md transition-[height] duration-700 ease-out motion-reduce:transition-none',
                      isLast ? 'bg-green-600' : 'bg-green-600/25 group-hover/bar:bg-green-600/50',
                    )}
                    style={{
                      height: mounted ? `${Math.max(4, (d.totalLiters / maxLiters) * 100)}%` : '4%',
                      transitionDelay: `${i * 30}ms`,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
            <span>{bars[0] ? shortDate(bars[0].period) : ''}</span>
            <span>{shortDate(last.period)}</span>
          </div>
        </>
      )}
    </Card>
  );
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

/** Píldora de selección pequeña, como los «Yearly ▾» de la referencia. */
function PillSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  options: Array<{ value: string | number; label: string }>;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // En el celular, 44 px de alto y 16 px de letra (escala de index.css).
        className="h-8 cursor-pointer rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-green-600/30 max-md:h-11 max-md:min-w-24 max-md:rounded-xl max-md:border-transparent max-md:bg-m-bg max-md:px-3 max-md:text-base"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  );
}

interface GaugeSegment {
  label: string;
  value: number;
  color: string;
}

/**
 * Medidor semicircular de barritas, como el «Production Overview» de la
 * referencia. Cada barrita es una porción igual del total; se reparten entre
 * los segmentos en proporción y se encienden de izquierda a derecha.
 */
function SegmentedGauge({ segments, total, caption }: { segments: GaugeSegment[]; total: number; caption: string }) {
  const mounted = useMounted();
  const TICKS = 36;
  const sum = segments.reduce((a, s) => a + s.value, 0);

  // Reparto por mayor resto, para que las barritas sumen exactamente TICKS.
  const colors: string[] = [];
  if (sum > 0) {
    const raw = segments.map((s) => (s.value / sum) * TICKS);
    const floors = raw.map(Math.floor);
    let left = TICKS - floors.reduce((a, b) => a + b, 0);
    raw
      .map((r, i) => ({ i, rest: r - Math.floor(r) }))
      .sort((a, b) => b.rest - a.rest)
      .forEach(({ i }) => {
        if (left > 0) {
          floors[i]! += 1;
          left -= 1;
        }
      });
    floors.forEach((n, i) => {
      for (let k = 0; k < n; k++) colors.push(segments[i]!.color);
    });
  }

  const cx = 110;
  const cy = 108;
  const r1 = 66;
  const r2 = 100;

  return (
    <div>
      <div className="relative mx-auto w-full max-w-[260px]">
        <svg viewBox="0 0 220 116" className="w-full" role="img" aria-label={caption}>
          {Array.from({ length: TICKS }).map((_, i) => {
            const angle = Math.PI - (i / (TICKS - 1)) * Math.PI;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const color = colors[i];
            return (
              <line
                key={i}
                x1={cx + r1 * cos}
                y1={cy - r1 * sin}
                x2={cx + r2 * cos}
                y2={cy - r2 * sin}
                strokeWidth={6.5}
                strokeLinecap="round"
                stroke={color && mounted ? color : 'hsl(var(--muted))'}
                style={{ transition: `stroke 300ms ease ${i * 22}ms` }}
                className="motion-reduce:!transition-none"
              />
            );
          })}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <p className="text-2xl font-bold leading-none tracking-tight tabular-nums text-foreground">
            <CountUp value={total} />
          </p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">{caption}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
        {segments.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.label} · <strong className="font-bold tabular-nums text-foreground">{formatNumber(s.value)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Variación con flecha, en verde o rojo. */
function Delta({ value, up, hint }: { value: string; up: boolean; hint?: string }) {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1 text-xs">
      <span
        className={cn(
          'inline-flex items-center gap-0.5 font-bold',
          up ? 'text-green-600 dark:text-green-400' : 'text-rose-600 dark:text-rose-400',
        )}
      >
        {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
        {value}
      </span>
      {hint && <span className="text-muted-foreground">{hint}</span>}
    </p>
  );
}

/** Tarjeta pequeña de la columna derecha: rótulo, cifra grande y ícono en círculo verde. */
function MiniStat({
  label,
  help,
  value,
  icon: Icon,
  children,
}: {
  label: string;
  help?: React.ComponentProps<typeof HelpTip>['term'];
  value: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
}) {
  return (
    <Card className="group flex flex-1 items-start justify-between gap-3 rounded-2xl p-4 transition-shadow hover:shadow-md">
      <div className="min-w-0">
        <p className="flex items-center gap-0.5 text-sm font-semibold text-muted-foreground">
          {label}
          {help && <HelpTip term={help} />}
        </p>
        <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-foreground [overflow-wrap:anywhere]">
          {value}
        </p>
        {children}
      </div>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-600 text-white shadow-sm shadow-green-600/30 transition-transform group-hover:scale-110 motion-reduce:transition-none">
        <Icon className="h-4 w-4" />
      </span>
    </Card>
  );
}

const TASK_STATUS: Record<string, { label: string; className: string }> = {
  PENDING: { label: 'Pendiente', className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
  IN_PROGRESS: { label: 'En curso', className: 'bg-blue-500/10 text-blue-700 dark:text-blue-400' },
};

interface DecisionRowProps {
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  title: string;
  count: number;
  to?: string;
  onClick?: () => void;
  active?: boolean;
}

/** Fila del resumen «Requiere decisión», al modo del «Harvest Summary» de la referencia. */
function DecisionRow({ icon: Icon, tone, title, count, to, onClick, active }: DecisionRowProps) {
  const actualTone: Tone = count === 0 ? 'muted' : tone;
  const className = cn(
    'flex w-full items-center gap-3 border-b border-border/60 py-2.5 text-left last:border-b-0',
    (to || onClick) && 'transition-colors hover:bg-muted/40',
    active && 'bg-muted/60',
  );
  // Contenido aparte y envoltura elegida abajo: un componente `Wrapper` local
  // se re-crea en cada render y desmonta el botón, con lo que se pierde el foco.
  const contenido = (
    <>
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', CHIP_TONES[actualTone])}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{title}</span>
      <span
        className={cn(
          'shrink-0 text-sm font-bold tabular-nums',
          count === 0 ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {formatNumber(count)}
      </span>
    </>
  );
  if (to) {
    return (
      <Link to={to} className={className}>
        {contenido}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={className}>
        {contenido}
      </button>
    );
  }
  return <div className={className}>{contenido}</div>;
}

/* ── Vista «Agenda» de la mitad de abajo ─────────────────────────────────── */

type LowerView = 'detallada' | 'agenda';
const LOWER_VIEW_KEY = 'agrotech.panel.vista';

/** Interruptor segmentado entre la vista detallada y la agenda. */
function ViewSwitch({ value, onChange }: { value: LowerView; onChange: (v: LowerView) => void }) {
  const options: Array<{ value: LowerView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { value: 'detallada', label: 'Detallada', icon: Rows3 },
    { value: 'agenda', label: 'Agenda', icon: LayoutGrid },
  ];
  return (
    <div role="radiogroup" aria-label="Vista" className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-sm">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors',
              active ? 'bg-green-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <o.icon className="h-3.5 w-3.5" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Columna de la agenda: encabezado con punto de color y fichas de tarea. */
function AgendaColumn({
  title,
  dot,
  tasks,
  empty,
  tasksLink,
}: {
  title: string;
  dot: string;
  tasks: Task[];
  empty: string;
  tasksLink: string;
}) {
  const shown = tasks.slice(0, 4);
  return (
    <div className="flex min-w-0 flex-col rounded-xl bg-muted/40 p-3">
      <div className="flex items-center gap-2">
        <span className={cn('h-2 w-2 rounded-full', dot)} />
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <span className="ml-auto rounded-full bg-card px-2 text-xs font-bold tabular-nums text-muted-foreground">
          {formatNumber(tasks.length)}
        </span>
      </div>
      <div className="mt-2.5 flex flex-1 flex-col gap-2">
        {shown.length === 0 ? (
          <p className="flex flex-1 items-center justify-center py-4 text-xs text-muted-foreground">{empty}</p>
        ) : (
          shown.map((t) => {
            const left = t.dueDate ? daysUntil(t.dueDate) : null;
            const worker = t.worker?.fullName;
            const initials = worker
              ? worker
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')
                  .toUpperCase()
              : '–';
            return (
              <Link
                key={t.id}
                to={`/farms/${t.farmId}/tasks`}
                className="rounded-lg border border-border/60 bg-card px-3 py-2 shadow-sm transition-shadow hover:shadow-md"
              >
                <p className="truncate text-sm font-medium text-foreground">{t.title}</p>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-600/10 text-[10px] font-bold text-green-700 dark:text-green-400"
                    title={worker ?? 'Sin asignar'}
                  >
                    {initials}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{worker ?? 'Sin asignar'}</span>
                  <span
                    className={cn(
                      'shrink-0 tabular-nums',
                      left !== null && left < 0 && 'font-semibold text-rose-600 dark:text-rose-400',
                    )}
                  >
                    {left === null
                      ? 'Sin fecha'
                      : left < 0
                        ? `${Math.abs(left)} d tarde`
                        : left === 0
                          ? 'Hoy'
                          : shortDate(t.dueDate!)}
                  </span>
                </div>
              </Link>
            );
          })
        )}
        {tasks.length > shown.length && (
          <Link to={tasksLink} className="text-center text-xs font-semibold text-green-700 hover:underline dark:text-green-400">
            y {formatNumber(tasks.length - shown.length)} más
          </Link>
        )}
      </div>
    </div>
  );
}

/** Ficha de «Requiere decisión»: cifra grande sobre fondo del tono. */
function DecisionTile({ icon: Icon, tone, title, count, to, onClick, active }: DecisionRowProps) {
  const actualTone: Tone = count === 0 ? 'muted' : tone;
  const className = cn(
    'flex flex-col gap-2 rounded-xl border border-border/60 p-3 text-left transition-shadow',
    (to || onClick) && 'hover:shadow-md',
    active && 'ring-2 ring-green-600/40',
  );
  const contenido = (
    <>
      <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', CHIP_TONES[actualTone])}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span
        className={cn(
          'text-2xl font-bold leading-none tabular-nums',
          count === 0 ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {formatNumber(count)}
      </span>
      <span className="truncate text-xs font-medium text-muted-foreground">{title}</span>
    </>
  );
  if (to) {
    return (
      <Link to={to} className={className}>
        {contenido}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={className}>
        {contenido}
      </button>
    );
  }
  return <div className={className}>{contenido}</div>;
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
  const mounted = useMounted();

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const DayIcon = hour < 7 ? Sunrise : hour < 19 ? Sun : Moon;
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
  const criticalCount = alerts.filter((a) => a.severity === 'CRITICAL').length;

  /* «Otras alertas» no tiene pantalla propia (mezcla partos, celos, secado y
     avisos del sistema): en vez de quedar como un número muerto, despliega
     esas alertas una por una debajo del resumen. */
  const [soloOtras, setSoloOtras] = useState(false);

  /* Vista de la mitad de abajo: «detallada» (tablas) o «agenda» (columnas por
     urgencia y fichas). Se recuerda en el navegador; si no hay almacenamiento,
     arranca en la detallada. */
  const [lowerView, setLowerView] = useState<LowerView>(() => {
    try {
      return localStorage.getItem(LOWER_VIEW_KEY) === 'agenda' ? 'agenda' : 'detallada';
    } catch {
      return 'detallada';
    }
  });
  const changeLowerView = (v: LowerView) => {
    setLowerView(v);
    try {
      localStorage.setItem(LOWER_VIEW_KEY, v);
    } catch {
      /* sin almacenamiento: solo dura esta visita */
    }
  };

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
  const tasksDueToday = openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) === 0).length;
  const tasksOverdue = openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0).length;
  const pendingToday = tasksDueToday + tasksOverdue;

  /* Alertas agrupadas por título: veintisiete «Animal sin lecturas RFID» son una
     sola cosa que atender, no veintisiete filas. */
  const alertGroups = useMemo(() => {
    const list = soloOtras ? otherAlerts : alerts;
    const rank = (sev: Notification['severity']) => (sev === 'CRITICAL' ? 0 : sev === 'WARNING' ? 1 : 2);
    const groups = new Map<string, { key: string; title: string; first: Notification; count: number; latest: string; severity: Notification['severity'] }>();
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
  }, [alerts, otherAlerts, soloOtras]);
  const recentAlerts = alertGroups.slice(0, soloOtras ? 6 : 3);

  /* Composición del hato para el medidor: tres grupos que no se solapan. */
  const females = kpis?.females ?? 0;
  const males = kpis?.males ?? 0;
  const lactating = Math.min(kpis?.lactating ?? 0, females);
  const gaugeSegments: GaugeSegment[] = [
    { label: 'En ordeño', value: lactating, color: '#8b5cf6' },
    { label: 'Otras hembras', value: females - lactating, color: GREEN },
    { label: 'Machos', value: males, color: '#0ea5e9' },
  ];

  const incomeYtd = kpis?.incomeYtd ?? 0;
  const expenseYtd = kpis?.expenseYtd ?? 0;
  const netYtd = kpis?.netYtd ?? 0;
  const expenseShare = incomeYtd > 0 ? Math.min(1, expenseYtd / incomeYtd) : 0;
  const netShare = incomeYtd > 0 ? Math.max(0, Math.min(1, netYtd / incomeYtd)) : 0;

  const tasksLink = selectedFarmId ? `/farms/${selectedFarmId}/tasks` : '/farms';
  const heroFarm = activeFarm ?? (farms?.length === 1 ? farms[0] : undefined);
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
      <div className="relative -translate-y-2 rounded-lg bg-green-600 px-3 py-1.5 text-center text-white shadow-lg shadow-green-600/30">
        {date && <p className="text-xs font-medium opacity-80">{shortDate(date)}</p>}
        <p className="text-sm font-bold tabular-nums">{seriesFormat(Number(point?.value ?? 0))}</p>
        {change !== 0 && (
          <p className="text-xs font-semibold opacity-90">
            {change > 0 ? '+' : '−'}
            {formatNumber(Math.abs(change))} ese día
          </p>
        )}
        <span className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 bg-green-600" />
      </div>
    );
  }

  const rfidGroups = alertGroups.filter((g) => /RFID|chapeta/i.test(g.title));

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
          tasksOverdue={tasksOverdue}
          withholdCount={withholdCount}
          pregnancyCount={pregnancyCount}
          vaccineCount={vaccineCount}
          rfidCount={rfidGroups.reduce((n, g) => n + g.count, 0)}
          rfidTitle={rfidGroups[0]?.title}
        />
      )}

    <PageContainer>
      {/* 1 · Saludo y filtros. */}
      <div className="flex flex-wrap items-end justify-between gap-4 max-md:hidden">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {greeting}
            {user?.firstName ? `, ${user.firstName}` : ''}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeOrg?.name ? `${activeOrg.name} · ` : ''}Así va tu operación hoy
          </p>
        </div>

        {showContent && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="farm-selector" className="sr-only">
              Finca
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-green-600" />
              <select
                id="farm-selector"
                value={selectedFarmId}
                onChange={(e) => setSelectedFarmId(e.target.value)}
                className="h-9 cursor-pointer appearance-none rounded-lg border border-border bg-card py-0 pl-9 pr-9 text-sm font-medium leading-9 text-foreground shadow-sm transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-green-600/30"
              >
                <option value="">Todas las fincas</option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </div>
            <Button asChild className="bg-green-600 text-white shadow-sm shadow-green-600/30 hover:bg-green-700">
              <Link to="/reports">
                Reportes
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        )}
      </div>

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
          {/* 2 · Fila de resumen: hoy · hato · superficie y utilidad. En el
              celular ya está en el encabezado verde. */}
          <div className="grid grid-cols-1 gap-5 max-md:hidden md:grid-cols-2 xl:grid-cols-[1fr_1.25fr_1fr]">
            {/* Hoy: el «clima» del día de trabajo. */}
            <Card className="flex flex-col rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex max-w-[70%] items-center gap-1.5 truncate rounded-full bg-green-600 px-3 py-1 text-xs font-semibold text-white">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{heroPlace || heroFarm?.name || 'Todas las fincas'}</span>
                </span>
                <span className="text-xs font-semibold capitalize text-muted-foreground">{weekday}</span>
              </div>
              <div className="mt-4 flex flex-1 items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">{dateLabel}</p>
                  <p className="mt-1 text-3xl font-bold leading-none tracking-tight tabular-nums text-foreground">
                    {alertsLoading || tasksLoading ? '—' : <CountUp value={pendingToday} />}
                  </p>
                  <p className="mt-1.5 text-sm font-medium text-foreground">
                    {pendingToday === 1 ? 'pendiente para hoy' : 'pendientes para hoy'}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {tasksOverdue > 0 ? `${tasksOverdue} atrasadas · ` : ''}
                    {formatNumber(alerts.length)} alertas
                  </p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <DayIcon
                    className={cn(
                      'h-14 w-14 transition-transform duration-700 motion-reduce:transition-none',
                      hour >= 19 ? 'text-indigo-400' : 'text-amber-400',
                      mounted ? 'rotate-0 scale-100' : '-rotate-45 scale-75',
                    )}
                    strokeWidth={1.5}
                  />
                  <p
                    className={cn(
                      'mt-2 text-sm font-bold',
                      criticalCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-green-600 dark:text-green-400',
                    )}
                  >
                    {criticalCount > 0 ? 'Atención' : 'Al día'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {criticalCount > 0 ? `${criticalCount} críticas` : 'sin críticas'}
                  </p>
                </div>
              </div>
            </Card>

            {/* Hato: medidor segmentado. */}
            <Card className="rounded-2xl p-5">
              <CardHead title="Composición del hato">
                <Link
                  to={selectedFarmId ? `/farms/${selectedFarmId}/animals` : '/farms'}
                  className="text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
                >
                  Ver animales
                </Link>
              </CardHead>
              <div className="mt-3">
                {isGlobalLoading ? (
                  <div className="mx-auto h-[150px] max-w-[260px] animate-pulse rounded-t-full bg-muted" />
                ) : (
                  <SegmentedGauge
                    segments={gaugeSegments}
                    total={kpis?.totalAnimals ?? 0}
                    caption="cabezas"
                  />
                )}
              </div>
            </Card>

            {/* Superficie y utilidad, apiladas. */}
            <div className="flex flex-col gap-5 md:col-span-2 md:flex-row xl:col-span-1 xl:flex-col">
              <MiniStat
                label="Superficie total"
                value={
                  hectares && hectares > 0 ? (
                    <>
                      <CountUp value={hectares} format={(v) => formatNumber(v, 1)} /> ha
                    </>
                  ) : (
                    '—'
                  )
                }
                icon={LandPlot}
              >
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatNumber(farms?.length ?? 0)} {farms?.length === 1 ? 'predio' : 'predios'}
                  {stockingRate !== null ? ` · ${formatNumber(stockingRate, 2)} cab/ha` : ''}
                </p>
              </MiniStat>
              <MiniStat
                label="Utilidad del año"
                help="utilidadNeta"
                value={isGlobalLoading ? '—' : <CountUp value={netYtd} format={formatCompactCurrency} />}
                icon={Wallet}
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
              </MiniStat>
            </div>
          </div>

          {/* 3 · Evolución y finca en foto. */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="flex flex-col rounded-2xl p-5">
              <CardHead title="Evolución">
                <div className="flex items-center gap-2">
                  <PillSelect
                    id="series-selector"
                    label="Serie"
                    value={trendSeries}
                    onChange={(v) => setTrendSeries(v as typeof trendSeries)}
                    options={[
                      { value: 'totalAnimals', label: 'Cabezas' },
                      { value: 'netYtd', label: 'Utilidad' },
                    ]}
                  />
                  <PillSelect
                    id="range-selector"
                    label="Periodo del histórico"
                    value={trendDays}
                    onChange={(v) => setTrendDays(Number(v))}
                    options={TREND_RANGES.map((r) => ({ value: r.days, label: r.short }))}
                  />
                </div>
              </CardHead>

              {trendSeries === 'totalAnimals' && animalDelta !== null && animalDelta !== 0 && (
                <Delta
                  value={`${animalDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(animalDelta))} cabezas`}
                  up={animalDelta > 0}
                  hint={periodHint}
                />
              )}

              {trendLoading ? (
                <div className="mt-4 min-h-[240px] flex-1 animate-pulse rounded-xl bg-muted" />
              ) : trend.length > 1 ? (
                <div className="mt-3 min-h-[240px] w-full flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ top: 24, right: 8, bottom: 0, left: -8 }}>
                      <defs>
                        <linearGradient id="dashGreen" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={GREEN} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={GREEN} stopOpacity={0} />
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
                        tickFormatter={(str: string) => {
                          const d = new Date(str);
                          return Number.isNaN(d.getTime()) ? str : shortDate(str);
                        }}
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
                        cursor={{ stroke: GREEN, strokeWidth: 1, strokeDasharray: '4 4' }}
                      />
                      <Area
                        key={trendSeries}
                        type="monotone"
                        dataKey={trendSeries}
                        stroke={GREEN}
                        strokeWidth={2.5}
                        fill="url(#dashGreen)"
                        activeDot={{ r: 5, fill: GREEN, stroke: '#fff', strokeWidth: 2 }}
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
                            stroke={GREEN}
                            strokeWidth={2.5}
                            label={{
                              value: `${p.animalsChange > 0 ? '+' : '−'}${formatNumber(Math.abs(p.animalsChange))} ${p.animalsChange > 0 ? 'altas' : 'salidas'}`,
                              position: 'left',
                              offset: 10,
                              fontSize: 12,
                              fontWeight: 700,
                              fill: GREEN,
                            }}
                          />
                        ))}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-4 flex min-h-[240px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
                  <Info className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm font-bold text-foreground">Sin histórico todavía</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Registra pesajes y movimientos financieros para ver la evolución
                  </p>
                </div>
              )}
            </Card>

            {/* Foto de la finca con la ficha flotando encima. */}
            <div className="group relative min-h-[320px] overflow-hidden rounded-2xl border border-border shadow-sm max-md:hidden">
              <img
                src="/agro_hero_bg.png"
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
              <div className="absolute inset-x-3 bottom-3 rounded-xl bg-card/95 p-4 shadow-lg backdrop-blur-sm sm:inset-x-4 sm:bottom-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {heroFarm?.name ?? 'Todas las fincas'}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {heroFarm
                        ? `${FARM_TYPE_LABELS[heroFarm.farmType] ?? heroFarm.farmType}${heroPlace ? ` · ${heroPlace}` : ''}`
                        : `${formatNumber(farms?.length ?? 0)} predios`}
                    </p>
                  </div>
                  <Link
                    to={heroFarm ? `/farms/${heroFarm.id}/animals` : '/farms'}
                    className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
                  >
                    Ver detalle
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    {
                      label: 'Preñez',
                      help: 'tasaPrenez' as const,
                      value: isGlobalLoading ? '—' : `${formatNumber(kpis?.pregnancyRate ?? 0, 1)} %`,
                    },
                    {
                      label: 'GMD',
                      help: 'gmd' as const,
                      value: kpis?.avgDailyGainKg ? `${formatNumber(kpis.avgDailyGainKg, 3)} kg` : '—',
                    },
                    {
                      label: 'Int. partos',
                      help: 'iep' as const,
                      value: kpis?.avgCalvingInterval ? `${formatNumber(kpis.avgCalvingInterval)} d` : '—',
                    },
                  ].map((cell) => (
                    <div key={cell.label} className="rounded-lg border border-border/70 px-2.5 py-2">
                      <p className="flex items-center gap-0.5 truncate text-xs font-medium text-muted-foreground">
                        {cell.label}
                        <HelpTip term={cell.help} />
                      </p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-foreground">{cell.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Selector de vista para la mitad de abajo. */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 max-md:hidden">
            <p className="text-sm font-semibold text-muted-foreground">Trabajo, decisiones y resultados</p>
            <ViewSwitch value={lowerView} onChange={changeLowerView} />
          </div>

          {lowerView === 'detallada' ? (
            <>
              {/* 4 · Tareas y lo que exige decisión. En el celular, arriba en tarjetas. */}
              <div className="grid grid-cols-1 gap-5 max-md:hidden lg:grid-cols-[1.6fr_1fr]">
                <Card className="flex min-w-0 flex-col rounded-2xl p-5">
                  <CardHead title="Tareas">
                    <div className="flex items-center gap-2">
                      <Button
                        asChild
                        size="sm"
                        className="bg-green-600 text-white shadow-sm shadow-green-600/30 hover:bg-green-700"
                      >
                        <Link to={tasksLink}>
                          Nueva tarea
                          <Plus className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to={tasksLink}>Ver todas</Link>
                      </Button>
                    </div>
                  </CardHead>

                  <div className="-mx-5 mt-3 flex-1 overflow-x-auto px-5">
                    {tasksLoading ? (
                      <div className="space-y-2">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
                        ))}
                      </div>
                    ) : openTasks.length === 0 ? (
                      <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
                        <CheckCircle2 className="mb-2 h-7 w-7 text-green-600 dark:text-green-400" />
                        <p className="text-sm font-bold text-foreground">Sin tareas abiertas</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">Todo el trabajo programado está al día</p>
                      </div>
                    ) : (
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-muted/60 text-xs font-semibold text-muted-foreground">
                            <th className="rounded-l-lg px-3 py-2 text-left font-semibold">Tarea</th>
                            <th className="hidden px-3 py-2 text-left font-semibold sm:table-cell">Asignada a</th>
                            <th className="px-3 py-2 text-left font-semibold">Vence</th>
                            <th className="rounded-r-lg px-3 py-2 text-left font-semibold">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {openTasks.slice(0, 6).map((t: Task) => {
                            const left = t.dueDate ? daysUntil(t.dueDate) : null;
                            const overdue = left !== null && left < 0;
                            const status = TASK_STATUS[t.status] ?? TASK_STATUS.PENDING!;
                            return (
                              <tr key={t.id} className="border-b border-border/60 last:border-b-0">
                                <td className="max-w-[220px] px-3 py-2.5">
                                  <Link
                                    to={`/farms/${t.farmId}/tasks`}
                                    className="block truncate text-sm font-medium text-foreground hover:underline"
                                  >
                                    {t.title}
                                  </Link>
                                </td>
                                <td className="hidden px-3 py-2.5 text-sm text-muted-foreground sm:table-cell">
                                  {t.worker?.fullName ?? 'Sin asignar'}
                                </td>
                                <td
                                  className={cn(
                                    'whitespace-nowrap px-3 py-2.5 text-sm tabular-nums',
                                    overdue ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground',
                                  )}
                                >
                                  {left === null
                                    ? 'Sin fecha'
                                    : overdue
                                      ? `Atrasada ${Math.abs(left)} d`
                                      : left === 0
                                        ? 'Hoy'
                                        : shortDate(t.dueDate!)}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span
                                    className={cn(
                                      'inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                                      status.className,
                                    )}
                                  >
                                    {status.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                  {openTasks.length > 6 && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      y {formatNumber(openTasks.length - 6)} más · {tasksDueToday} vencen hoy
                    </p>
                  )}
                </Card>

                <Card className="flex min-w-0 flex-col rounded-2xl p-5">
                  <CardHead title="Requiere decisión">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatNumber(alerts.length)} alertas
                    </span>
                  </CardHead>
                  <div className="mt-2">
                    <DecisionRow
                      icon={ShieldAlert}
                      tone="critical"
                      title="Retiros ICA"
                      count={withholdCount}
                      to="/compliance"
                    />
                    <DecisionRow
                      icon={Heart}
                      tone="warning"
                      title="Preñeces por confirmar"
                      count={pregnancyCount}
                      to={selectedFarmId ? `/farms/${selectedFarmId}/reproduction` : '/farms'}
                    />
                    <DecisionRow
                      icon={Syringe}
                      tone="warning"
                      title="Vacunaciones"
                      count={vaccineCount}
                      to={selectedFarmId ? `/farms/${selectedFarmId}/health` : '/farms'}
                    />
                    <DecisionRow
                      icon={Info}
                      tone="info"
                      title={soloOtras ? 'Otras alertas · quitar filtro' : 'Otras alertas'}
                      count={otherAlerts.length}
                      active={soloOtras}
                      {...(otherAlerts.length > 0 ? { onClick: () => setSoloOtras((v) => !v) } : {})}
                    />
                    <DecisionRow
                      icon={Clock}
                      tone={tasksOverdue > 0 ? 'critical' : 'info'}
                      title={tasksOverdue > 0 ? `Tareas atrasadas` : 'Tareas abiertas'}
                      count={tasksOverdue > 0 ? tasksOverdue : openTasks.length}
                      to={tasksLink}
                    />
                  </div>

                  {!alertsLoading && recentAlerts.length > 0 && (
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {soloOtras ? 'Otras alertas' : 'Más urgentes'}
                      </p>
                      <div className="mt-1.5 flex flex-col gap-1">
                        {recentAlerts.map((g) => {
                          const Icon = NOTIFICATION_ICONS[g.first.type] ?? Info;
                          // Las RFID no traen enlace: se mandan al tablero RFID de la finca.
                          const rfidFarm = g.first.farmId ?? heroFarm?.id;
                          const to =
                            g.first.link ??
                            (/RFID|chapeta/i.test(g.title) && rfidFarm ? `/farms/${rfidFarm}/rfid` : '/dashboard');
                          return (
                            <Link
                              key={g.key}
                              to={to}
                              className="flex items-start gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/50"
                            >
                              <span
                                className={cn(
                                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md',
                                  CHIP_TONES[SEVERITY_TONE[g.severity]],
                                )}
                              >
                                <Icon className="h-3 w-3" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-medium text-foreground">{g.title}</span>
                                  {g.count > 1 && (
                                    <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs font-bold tabular-nums text-muted-foreground">
                                      ×{formatNumber(g.count)}
                                    </span>
                                  )}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  {g.count > 1 ? `Último: ${g.first.message}` : g.first.message}
                                </span>
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground">{shortDate(g.latest)}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </Card>
              </div>

              {/* 5 · Ordeño y finanzas del año. */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
                <MilkCard farmId={heroFarm?.id} farmName={heroFarm?.name} />

                <Card className="rounded-2xl p-5">
                  <CardHead title="Finanzas del año">
                    <span className="text-xs text-muted-foreground">1 de enero a hoy</span>
                  </CardHead>
                  <div className="mt-4 flex flex-col gap-3.5">
                    {[
                      { label: 'Ingresos', value: incomeYtd, share: incomeYtd > 0 ? 1 : 0, bar: 'bg-green-600/25' },
                      { label: 'Egresos', value: expenseYtd, share: expenseShare, bar: 'bg-amber-500/60' },
                      { label: 'Utilidad neta', value: netYtd, share: netShare, bar: 'bg-green-600' },
                    ].map((row) => (
                      <div key={row.label}>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-sm text-muted-foreground">{row.label}</span>
                          <span className="text-sm font-bold tabular-nums text-foreground">
                            {isGlobalLoading ? '—' : formatCurrency(row.value)}
                          </span>
                        </div>
                        <span className="relative mt-1.5 block h-2 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn(
                              'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none',
                              row.bar,
                            )}
                            style={{ width: mounted ? `${(row.share * 100).toFixed(1)}%` : '0%' }}
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                        Margen neto
                        <HelpTip term="margenNeto" />
                      </span>
                      <span className="font-bold tabular-nums text-foreground">
                        {incomeYtd > 0 ? `${formatNumber((netYtd / incomeYtd) * 100, 1)} %` : '—'}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-muted-foreground">Venta de leche</span>
                      <span className="font-bold tabular-nums text-foreground">
                        {formatCurrency(kpis?.milkSalesYtd ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-muted-foreground">Costo operativo por cabeza</span>
                      <span className="font-bold tabular-nums text-foreground">
                        {kpis?.totalAnimals ? formatCurrency(expenseYtd / kpis.totalAnimals) : '—'}
                      </span>
                    </div>
                    {canSeeReceivables && receivables && (
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-muted-foreground">Cartera vencida</span>
                        <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                          {formatCurrency(receivables.receivable.overdue)}
                        </span>
                      </div>
                    )}
                  </div>
                </Card>

              </div>

              {/* 6 · Fincas: con un solo predio sobra, porque ya está en la foto de arriba. */}
              {(farms?.length ?? 0) > 1 && (
                <Card className="rounded-2xl p-5">
                  <CardHead title="Fincas">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatNumber(farms?.length ?? 0)} {farms?.length === 1 ? 'predio' : 'predios'}
                    </span>
                  </CardHead>
                  <div className="-mx-5 mt-3 overflow-x-auto px-5">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-muted/60 text-xs font-semibold text-muted-foreground">
                          <th className="rounded-l-lg px-3 py-2 text-left font-semibold">Finca</th>
                          <th className="hidden px-3 py-2 text-left font-semibold md:table-cell">Tipo</th>
                          <th className="px-3 py-2 text-right font-semibold">Cabezas</th>
                          <th className="hidden px-3 py-2 text-right font-semibold md:table-cell">Preñez</th>
                          <th className="hidden px-3 py-2 text-right font-semibold lg:table-cell">Carga</th>
                          <th className="px-3 py-2 text-right font-semibold">Utilidad</th>
                          <th className="w-7 rounded-r-lg py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {(farms ?? []).map((farm) => {
                          const row = comparison?.find((c) => c.farmId === farm.id);
                          const isCurrent = farm.id === selectedFarmId;
                          return (
                            <tr
                              key={farm.id}
                              className={cn(
                                'border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/40',
                                isCurrent && 'bg-green-600/5',
                              )}
                            >
                              <td className="px-3 py-2.5">
                                <Link
                                  to={`/farms/${farm.id}/animals`}
                                  className="block text-sm font-semibold text-foreground hover:underline"
                                >
                                  {farm.name}
                                </Link>
                                <p className="text-xs text-muted-foreground">
                                  {[farm.municipality, farm.department].filter(Boolean).join(', ') || 'Sin ubicación'}
                                  {farm.hectares ? ` · ${formatNumber(farm.hectares, 1)} ha` : ''}
                                </p>
                              </td>
                              <td className="hidden px-3 py-2.5 md:table-cell">
                                <Badge variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}>
                                  {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                                </Badge>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-bold tabular-nums text-foreground">
                                {formatNumber(row?.totalAnimals ?? farm._count?.animals ?? 0)}
                              </td>
                              <td className="hidden px-3 py-2.5 text-right text-sm tabular-nums text-foreground/80 md:table-cell">
                                {row ? `${formatNumber(row.pregnancyRate, 1)} %` : '—'}
                              </td>
                              <td className="hidden whitespace-nowrap px-3 py-2.5 text-right text-sm tabular-nums text-foreground/80 lg:table-cell">
                                {row?.stockingRate ? `${formatNumber(row.stockingRate, 2)} cab/ha` : '—'}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm font-bold tabular-nums text-foreground">
                                {row ? formatCompactCurrency(row.netYtd) : '—'}
                              </td>
                              <td className="py-2.5 pr-1 text-right">
                                <Link
                                  to={`/farms/${farm.id}/animals`}
                                  aria-label={`Abrir ${farm.name}`}
                                  className="inline-flex text-muted-foreground transition-colors hover:text-green-600"
                                >
                                  <ChevronRight className="h-4 w-4" />
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </>
          ) : (
            <>
              {/* A · Agenda: las tareas abiertas repartidas por urgencia. */}
              <Card className="rounded-2xl p-5">
                <CardHead title="Agenda de trabajo">
                  <div className="flex items-center gap-2">
                    <Button
                      asChild
                      size="sm"
                      className="bg-green-600 text-white shadow-sm shadow-green-600/30 hover:bg-green-700"
                    >
                      <Link to={tasksLink}>
                        Nueva tarea
                        <Plus className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link to={tasksLink}>Ver todas</Link>
                    </Button>
                  </div>
                </CardHead>
                {tasksLoading ? (
                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
                    ))}
                  </div>
                ) : openTasks.length === 0 ? (
                  <div className="mt-4 flex min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center">
                    <CheckCircle2 className="mb-2 h-7 w-7 text-green-600 dark:text-green-400" />
                    <p className="text-sm font-bold text-foreground">Sin tareas abiertas</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">Todo el trabajo programado está al día</p>
                  </div>
                ) : (
                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                    <AgendaColumn
                      title="Atrasadas"
                      dot="bg-rose-500"
                      tasks={openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0)}
                      empty="Nada atrasado"
                      tasksLink={tasksLink}
                    />
                    <AgendaColumn
                      title="Hoy"
                      dot="bg-amber-500"
                      tasks={openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) === 0)}
                      empty="Nada vence hoy"
                      tasksLink={tasksLink}
                    />
                    <AgendaColumn
                      title="Próximas"
                      dot="bg-green-600"
                      tasks={openTasks.filter((t) => !t.dueDate || daysUntil(t.dueDate) > 0)}
                      empty="Nada programado"
                      tasksLink={tasksLink}
                    />
                  </div>
                )}
              </Card>

              {/* B · Decisiones en fichas y el año en una sola barra. */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card className="flex min-w-0 flex-col rounded-2xl p-5">
                  <CardHead title="Requiere decisión">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatNumber(alerts.length)} alertas
                      {criticalCount > 0 ? ` · ${formatNumber(criticalCount)} críticas` : ''}
                    </span>
                  </CardHead>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <DecisionTile icon={ShieldAlert} tone="critical" title="Retiros ICA" count={withholdCount} to="/compliance" />
                    <DecisionTile
                      icon={Heart}
                      tone="warning"
                      title="Preñeces por confirmar"
                      count={pregnancyCount}
                      to={selectedFarmId ? `/farms/${selectedFarmId}/reproduction` : '/farms'}
                    />
                    <DecisionTile
                      icon={Syringe}
                      tone="warning"
                      title="Vacunaciones"
                      count={vaccineCount}
                      to={selectedFarmId ? `/farms/${selectedFarmId}/health` : '/farms'}
                    />
                    <DecisionTile
                      icon={Info}
                      tone="info"
                      title={soloOtras ? 'Otras · quitar filtro' : 'Otras alertas'}
                      count={otherAlerts.length}
                      active={soloOtras}
                      {...(otherAlerts.length > 0 ? { onClick: () => setSoloOtras((v) => !v) } : {})}
                    />
                  </div>
                  {!alertsLoading && recentAlerts.length > 0 && (
                    <div className="mt-4 flex flex-col gap-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {soloOtras ? 'Otras alertas' : 'Más urgentes'}
                      </p>
                      {recentAlerts.map((g) => {
                        const rfidFarm = g.first.farmId ?? heroFarm?.id;
                        const to =
                          g.first.link ??
                          (/RFID|chapeta/i.test(g.title) && rfidFarm ? `/farms/${rfidFarm}/rfid` : '/dashboard');
                        return (
                          <Link
                            key={g.key}
                            to={to}
                            className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/50"
                          >
                            <span
                              className={cn(
                                'h-2 w-2 shrink-0 rounded-full',
                                g.severity === 'CRITICAL'
                                  ? 'bg-rose-500'
                                  : g.severity === 'WARNING'
                                    ? 'bg-amber-500'
                                    : 'bg-sky-500',
                              )}
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{g.title}</span>
                            {g.count > 1 && (
                              <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs font-bold tabular-nums text-muted-foreground">
                                ×{formatNumber(g.count)}
                              </span>
                            )}
                            <span className="shrink-0 text-xs text-muted-foreground">{shortDate(g.latest)}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card className="flex min-w-0 flex-col rounded-2xl p-5">
                  <CardHead title="Finanzas del año">
                    <span className="text-xs text-muted-foreground">1 de enero a hoy</span>
                  </CardHead>
                  <p className="mt-3 text-xs font-medium text-muted-foreground">Utilidad neta</p>
                  <p
                    className={cn(
                      'mt-0.5 text-3xl font-bold leading-none tracking-tight tabular-nums',
                      netYtd < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground',
                    )}
                  >
                    {isGlobalLoading ? '—' : formatCurrency(netYtd)}
                  </p>
                  {/* Una barra: de lo que entró, cuánto se fue en egresos y cuánto quedó. */}
                  <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted">
                    <span
                      className="h-full bg-amber-500/70 transition-[width] duration-700 ease-out motion-reduce:transition-none"
                      style={{ width: mounted ? `${(expenseShare * 100).toFixed(1)}%` : '0%' }}
                    />
                    <span
                      className="h-full bg-green-600 transition-[width] duration-700 ease-out motion-reduce:transition-none"
                      style={{ width: mounted ? `${(netShare * 100).toFixed(1)}%` : '0%' }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {incomeYtd > 0
                      ? netYtd >= 0
                        ? `De cada $100 que entraron, ${formatNumber(expenseShare * 100)} se fueron en egresos y ${formatNumber(netShare * 100)} quedaron.`
                        : 'Los egresos superan a los ingresos del año.'
                      : 'Sin ingresos registrados este año.'}
                  </p>
                  <div className="mt-4 grid flex-1 grid-cols-2 gap-2.5">
                    {[
                      { label: 'Ingresos', value: formatCurrency(incomeYtd), dot: 'bg-green-600/30' },
                      { label: 'Egresos', value: formatCurrency(expenseYtd), dot: 'bg-amber-500/70' },
                      {
                        label: 'Margen neto',
                        value: incomeYtd > 0 ? `${formatNumber((netYtd / incomeYtd) * 100, 1)} %` : '—',
                      },
                      { label: 'Venta de leche', value: formatCurrency(kpis?.milkSalesYtd ?? 0) },
                      {
                        label: 'Costo por cabeza',
                        value: kpis?.totalAnimals ? formatCurrency(expenseYtd / kpis.totalAnimals) : '—',
                      },
                      ...(canSeeReceivables && receivables
                        ? [{ label: 'Cartera vencida', value: formatCurrency(receivables.receivable.overdue), danger: true }]
                        : []),
                    ].map((c) => (
                      <div key={c.label} className="rounded-xl bg-muted/50 px-3 py-2">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          {'dot' in c && c.dot && <span className={cn('h-2 w-2 rounded-full', c.dot)} />}
                          {c.label}
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 truncate text-sm font-bold tabular-nums',
                            'danger' in c && c.danger ? 'text-rose-600 dark:text-rose-400' : 'text-foreground',
                          )}
                        >
                          {isGlobalLoading ? '—' : c.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              {/* C · Ordeño a todo lo ancho. */}
              <MilkCard farmId={heroFarm?.id} farmName={heroFarm?.name} />

              {/* D · Fincas en fichas en vez de tabla. */}
              {(farms?.length ?? 0) > 1 && (
                <div>
                  <p className="mb-2.5 text-sm font-semibold text-muted-foreground">
                    Fincas · {formatNumber(farms?.length ?? 0)} predios
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {(farms ?? []).map((farm) => {
                      const row = comparison?.find((c) => c.farmId === farm.id);
                      const isCurrent = farm.id === selectedFarmId;
                      return (
                        <Link
                          key={farm.id}
                          to={`/farms/${farm.id}/animals`}
                          className={cn(
                            'group rounded-2xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md',
                            isCurrent ? 'border-green-600/50 ring-1 ring-green-600/30' : 'border-border',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-foreground group-hover:underline">{farm.name}</p>
                              <p className="truncate text-xs text-muted-foreground">
                                {[farm.municipality, farm.department].filter(Boolean).join(', ') || 'Sin ubicación'}
                                {farm.hectares ? ` · ${formatNumber(farm.hectares, 1)} ha` : ''}
                              </p>
                            </div>
                            <Badge variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}>
                              {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                            </Badge>
                          </div>
                          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/60 pt-3">
                            {[
                              { label: 'Cabezas', value: formatNumber(row?.totalAnimals ?? farm._count?.animals ?? 0) },
                              { label: 'Preñez', value: row ? `${formatNumber(row.pregnancyRate, 1)} %` : '—' },
                              { label: 'Utilidad', value: row ? formatCompactCurrency(row.netYtd) : '—' },
                            ].map((m) => (
                              <div key={m.label}>
                                <p className="text-xs text-muted-foreground">{m.label}</p>
                                <p className="truncate text-sm font-bold tabular-nums text-foreground">{m.value}</p>
                              </div>
                            ))}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 7 · Las palabras del Panel, explicadas. Plegado: quien ya las sabe no las ve. */}
          <Glosario
            claves={[
              'cargaAnimal',
              'gmd',
              'iep',
              'tasaPrenez',
              'kilosEnPie',
              'utilidadNeta',
              'margenNeto',
              'ytd',
            ]}
          />
        </div>
      )}
    </PageContainer>
    </>
  );
}

