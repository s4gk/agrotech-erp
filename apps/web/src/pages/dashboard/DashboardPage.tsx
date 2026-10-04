import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Droplets,
  Heart,
  Info,
  MapPin,
  Plus,
  ShieldAlert,
  Syringe,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid,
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
import { Glosario, HelpTip } from '@/components/ui/help-tip';
import type { ClaveGlosario } from '@/lib/glosario';
import { cn, formatCompactCurrency, formatCurrency, formatNumber } from '@/lib/utils';
import { saludo } from '@/lib/saludo';

/* ─────────────────────────────────────────────────────────────────────────────
   Panel

   Una sola vista, sin pestañas: primero lo que exige una decisión, luego los
   indicadores, luego el detalle. Reemplaza al panel anterior, que repartía la
   misma información en tres pestañas y escondía las alertas tras un clic.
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
  { days: 30, label: 'Últimos 30 días' },
  { days: 90, label: 'Últimos 90 días' },
  { days: 365, label: 'Últimos 12 meses' },
];

const FINANCE_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ACCOUNTANT];

/** Tono de estado. El color nunca va solo: siempre lo acompaña un ícono o una etiqueta. */
type Tone = 'critical' | 'warning' | 'info' | 'muted';

const DOT_TONES: Record<Tone, string> = {
  critical: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
  muted: 'bg-muted-foreground/40',
};

const CHIP_TONES: Record<Tone, string> = {
  critical: 'bg-danger/10 text-danger-foreground',
  warning: 'bg-warning/10 text-warning-foreground',
  info: 'bg-info/10 text-info-foreground',
  muted: 'bg-muted text-muted-foreground',
};

const TEXT_TONES: Record<Tone, string> = {
  critical: 'text-danger-foreground',
  warning: 'text-warning-foreground',
  info: 'text-info-foreground',
  muted: 'text-muted-foreground',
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

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

/** Días entre hoy y una fecha, en días completos (negativo = ya pasó). */
function daysUntil(value: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(value);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/* ── Piezas ──────────────────────────────────────────────────────────────── */

/** Microtendencia de 64 px. Solo se dibuja si hay serie histórica real. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = 64 / (values.length - 1);
  const point = (v: number, i: number) => ({
    x: Number((i * step).toFixed(1)),
    y: Number((17 - 13 * ((v - min) / range)).toFixed(1)),
  });
  const points = values.map(point);
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
  const last = points[points.length - 1]!;

  return (
    <svg width="67" height="21" viewBox="0 0 67 21" fill="none" aria-hidden className="shrink-0">
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-primary/45"
      />
      <circle cx={last.x} cy={last.y} r="2.5" fill="currentColor" className="text-primary" />
    </svg>
  );
}

interface KpiCellProps {
  label: string;
  /** Término del glosario que explica el rótulo. */
  help?: ClaveGlosario;
  value: React.ReactNode;
  unit?: string;
  /** Variación en el periodo. Solo se pasa cuando hay serie para calcularla. */
  delta?: { value: string; direction: 'up' | 'down' };
  hint?: React.ReactNode;
  series?: number[];
  className?: string;
}

/** Una celda de la franja de indicadores. Sin caja ni ícono de color: el peso lo lleva la cifra. */
function KpiCell({ label, help, value, unit, delta, hint, series, className }: KpiCellProps) {
  return (
    <div className={cn('bg-card p-5 sm:p-6', className)}>
      <p className="flex items-center gap-0.5 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
        {help && <HelpTip term={help} />}
      </p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
        <p className="whitespace-nowrap font-display text-3xl font-semibold leading-none tracking-tight text-foreground">
          {value}
          {unit && <span className="ml-1 font-sans text-sm font-semibold text-muted-foreground">{unit}</span>}
        </p>
        {series && <Sparkline values={series} />}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {delta && (
          <span
            className={cn(
              'flex items-center gap-1 text-sm font-bold',
              delta.direction === 'up'
                ? 'text-success-foreground'
                : 'text-danger-foreground',
            )}
          >
            {delta.direction === 'up' ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : (
              <ArrowDownRight className="h-3 w-3" />
            )}
            {delta.value}
          </span>
        )}
        {hint && <span className="text-sm text-muted-foreground">{hint}</span>}
      </div>
    </div>
  );
}

interface TriageItemProps {
  count: number;
  title: string;
  subtitle: string;
  tone: Tone;
  /** Sin destino se pinta como texto: no todas las categorías tienen página propia. */
  to?: string;
  /** Alternativa a `to` cuando el destino está en esta misma pantalla. */
  onClick?: () => void;
  /** Marca la casilla como el filtro que está aplicado ahora mismo. */
  activo?: boolean;
  className?: string;
}

/** Un contador de la franja de triaje. En cero baja a tono neutro en vez de gritar. */
function TriageItem({ count, title, subtitle, tone, to, onClick, activo, className: extra }: TriageItemProps) {
  const actualTone: Tone = count === 0 ? 'muted' : tone;
  const className = cn(
    'group relative flex w-full items-center gap-4 bg-card p-5 text-left',
    (to || onClick) && 'transition-colors hover:bg-accent/60',
    activo && 'bg-accent',
    extra,
  );
  // El contenido va aparte y la envoltura se elige abajo. Definir aquí un
  // componente `Wrapper` sería más corto, pero React lo trata como un tipo
  // nuevo en cada render y desmonta el botón: al pulsarlo se pierde el foco
  // justo cuando el lector de pantalla iba a leer el cambio.
  const contenido = (
    <>
      {/* Filo de color a la izquierda: el tono se lee de reojo sin depender
          solo del número, y en cero desaparece en vez de gritar. */}
      <span className={cn('absolute inset-y-6 left-0 w-1 rounded-r-full', DOT_TONES[actualTone], count === 0 && 'opacity-0')} />
      <span
        className={cn(
          'min-w-[2ch] font-display text-4xl font-semibold leading-none tabular-nums',
          count === 0 ? 'text-muted-foreground/60' : TEXT_TONES[actualTone],
        )}
      >
        {count}
      </span>
      <span className="min-w-0">
        {/* line-clamp en vez de truncate: con la letra a 14 px el título de la
            fila de triaje ya no cabe en una línea y «Preñeces por confirmar»
            se cortaba en «Preñeces por confir…», que no dice nada. */}
        <span className="block line-clamp-2 text-sm font-semibold text-foreground">{title}</span>
        <span className="block line-clamp-2 text-sm text-muted-foreground">{subtitle}</span>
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
      <button type="button" onClick={onClick} aria-pressed={activo} className={className}>
        {contenido}
      </button>
    );
  }
  return <div className={className}>{contenido}</div>;
}

interface QueueRowProps {
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  title: string;
  subtitle: string;
  meta: string;
  metaTone: Tone;
  to: string;
}

function QueueRow({ icon: Icon, tone, title, subtitle, meta, metaTone, to }: QueueRowProps) {
  return (
    <Link
      to={to}
      className="flex items-start gap-2.5 border-b border-border/60 py-3 last:border-b-0 transition-colors hover:bg-muted/40"
    >
      <span
        className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md', CHIP_TONES[tone])}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
        {/* En el celular el aviso es el mensaje: cortarlo a una línea dejaba
            «Tag desconocido leí…» y había que abrirlo para saber de qué iba.
            Se deja caer a dos líneas, como ya hace el triaje de arriba. */}
        <span className="block line-clamp-2 text-sm text-muted-foreground md:truncate">
          {subtitle}
        </span>
      </span>
      <span className={cn('shrink-0 pt-0.5 text-sm font-bold', TEXT_TONES[metaTone])}>{meta}</span>
    </Link>
  );
}

/** Fila de la tarjeta de composición: etiqueta, barra de proporción y cifra. */
function ProportionRow({ label, value, share }: { label: string; value: number; share: number | null }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-sm text-muted-foreground sm:w-32">{label}</span>
      <span className="relative block h-1.5 flex-1 rounded-full bg-muted">
        {share !== null && (
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/50"
            style={{ width: `${Math.min(100, share * 100).toFixed(1)}%` }}
          />
        )}
      </span>
      <span className="w-24 shrink-0 text-right text-sm font-bold tabular-nums text-foreground sm:w-28">
        {formatNumber(value)}
        {share !== null && (
          <span className="font-medium text-muted-foreground"> · {formatNumber(share * 100, 1)} %</span>
        )}
      </span>
    </div>
  );
}

function MoneyRow({ label, value, accent }: { label: React.ReactNode; value: string; accent?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={cn('text-sm font-bold tabular-nums text-foreground', accent)}>{value}</span>
    </div>
  );
}

/* ── Página ──────────────────────────────────────────────────────────────── */

export function DashboardPage() {
  const { currentOrganizationId, role, user } = useAuthStore();
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [trendDays, setTrendDays] = useState<number>(30);

  const rawToday = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const today = rawToday.charAt(0).toUpperCase() + rawToday.slice(1);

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

  const { data: alertsData, isLoading: alertsLoading } = useNotifications({
    limit: 50,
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

  /* Series y variaciones: solo las que el histórico permite calcular de verdad. */
  const trend = trendData ?? [];
  const animalSeries = trend.map((p) => p.totalAnimals);
  const netSeries = trend.map((p) => p.netYtd);
  const firstPoint = trend[0];
  const lastPoint = trend[trend.length - 1];
  const rangeLabel = TREND_RANGES.find((r) => r.days === trendDays)?.label ?? '';
  const periodHint = trendDays === 365 ? 'en 12 meses' : `en ${trendDays} días`;

  const animalDelta =
    firstPoint && lastPoint ? lastPoint.totalAnimals - firstPoint.totalAnimals : null;
  const netDelta = firstPoint && lastPoint ? lastPoint.netYtd - firstPoint.netYtd : null;
  const stockingDelta =
    firstPoint && lastPoint && firstPoint.totalAnimals > 0
      ? (lastPoint.totalAnimals / firstPoint.totalAnimals - 1) * 100
      : null;
  const stockingRate = hectares && hectares > 0 ? (kpis?.totalAnimals ?? 0) / hectares : null;
  const stockingSeries =
    hectares && hectares > 0 ? animalSeries.map((v) => v / hectares) : undefined;

  /* Triaje: se cuenta por tipo de alerta, que es lo que el backend ya clasifica. */
  const alerts = useMemo(() => alertsData?.data ?? [], [alertsData]);
  const countByType = (types: Notification['type'][]) =>
    alerts.filter((a) => types.includes(a.type)).length;
  const WITHHOLD_TYPES: Notification['type'][] = ['WITHHOLD_ENDING', 'WITHHOLD_ACTIVE'];
  const PREGNANCY_TYPES: Notification['type'][] = ['PREGNANCY_DIAGNOSIS_DUE'];
  const VACCINE_TYPES: Notification['type'][] = ['VACCINE_DUE'];
  const CLASSIFIED = [...WITHHOLD_TYPES, ...PREGNANCY_TYPES, ...VACCINE_TYPES];

  const withholdCount = countByType(WITHHOLD_TYPES);
  const pregnancyCount = countByType(PREGNANCY_TYPES);
  const vaccineCount = countByType(VACCINE_TYPES);
  // Resto (partos, celos, secado, seguimientos, sistema): sin esta casilla no
  // aparecerían en ningún contador.
  // CLASSIFIED se rearma en cada render pero su contenido es constante: no
  // entra en las dependencias a propósito, o el memo no memorizaría nada.
  const otherAlerts = useMemo(() => alerts.filter((a) => !CLASSIFIED.includes(a.type)), [alerts]);
  const otherAlertsCount = otherAlerts.length;

  /* Las otras cuatro casillas del triaje llevan a una pantalla; "Otras alertas"
     no tiene ninguna, porque mezcla partos, celos, secado y avisos del sistema
     y no hay un módulo que los reúna. Antes eso la dejaba muerta: un número que
     no se podía abrir. Ahora filtra la cola de pendientes de aquí abajo, que es
     el único sitio donde esas alertas se ven una por una. */
  const [soloOtras, setSoloOtras] = useState(false);
  const colaRef = useRef<HTMLDivElement>(null);

  function verOtrasAlertas() {
    setSoloOtras((v) => !v);
    // El Panel es largo: sin esto se pulsa arriba y el efecto ocurre fuera de
    // pantalla. requestAnimationFrame para que la cola ya esté repintada.
    requestAnimationFrame(() => colaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  const openTasks = useMemo(
    () => allTasks.filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS'),
    [allTasks],
  );
  const tasksDueToday = openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) === 0).length;
  const tasksOverdue = openTasks.filter((t) => t.dueDate && daysUntil(t.dueDate) < 0).length;

  /* Cola única: alertas y tareas mezcladas y ordenadas por urgencia. */
  type QueueEntry = QueueRowProps & { rank: number; sortKey: number };

  const queue = useMemo<QueueEntry[]>(() => {
    const fromAlerts: QueueEntry[] = (soloOtras ? otherAlerts : alerts).map((a) => {
      const tone = SEVERITY_TONE[a.severity];
      return {
        icon: NOTIFICATION_ICONS[a.type] ?? Info,
        tone,
        title: a.title,
        subtitle: a.message,
        meta: shortDate(a.createdAt),
        metaTone: 'muted' as Tone,
        to: a.link ?? '/dashboard',
        rank: a.severity === 'CRITICAL' ? 0 : a.severity === 'WARNING' ? 1 : 2,
        sortKey: new Date(a.createdAt).getTime(),
      };
    });

    const fromTasks: QueueEntry[] = openTasks.map((t: Task) => {
      const left = t.dueDate ? daysUntil(t.dueDate) : null;
      const overdue = left !== null && left < 0;
      const dueToday = left === 0;
      const meta =
        left === null
          ? 'Sin fecha'
          : overdue
            ? `Atrasada ${Math.abs(left)} d`
            : dueToday
              ? 'Hoy'
              : left === 1
                ? 'Mañana'
                : `En ${left} días`;
      return {
        icon: Clock,
        tone: overdue ? 'critical' : dueToday ? 'warning' : 'info',
        title: t.title,
        subtitle: t.worker ? `Tarea · ${t.worker.fullName}` : 'Tarea sin asignar',
        meta,
        metaTone: overdue ? 'critical' : dueToday ? 'warning' : 'muted',
        to: `/farms/${t.farmId}/tasks`,
        rank: overdue ? 0 : dueToday ? 1 : 2,
        sortKey: t.dueDate ? new Date(t.dueDate).getTime() : Number.MAX_SAFE_INTEGER,
      };
    });

    // Con el filtro puesto las tareas sobran: lo que se pidió ver son alertas.
    const entradas = soloOtras ? fromAlerts : [...fromAlerts, ...fromTasks];
    return entradas.sort((a, b) => a.rank - b.rank || a.sortKey - b.sortKey);
  }, [alerts, otherAlerts, soloOtras, openTasks]);

  const queueTop = queue.slice(0, 6);
  const queueLoading = alertsLoading || tasksLoading;

  /* Composición del hato. Los porcentajes son sobre hembras, no sobre el total. */
  const females = kpis?.females ?? 0;
  const males = kpis?.males ?? 0;
  const sexed = females + males;
  const femaleShare = sexed > 0 ? females / sexed : 0;
  const shareOfFemales = (n: number) => (females > 0 ? n / females : null);
  const avgWeight =
    kpis?.totalWeightKg && kpis.totalAnimals > 0 ? kpis.totalWeightKg / kpis.totalAnimals : null;

  const incomeYtd = kpis?.incomeYtd ?? 0;
  const expenseYtd = kpis?.expenseYtd ?? 0;
  const netYtd = kpis?.netYtd ?? 0;
  const expenseShare = incomeYtd > 0 ? Math.min(1, expenseYtd / incomeYtd) : 0;
  const netShare = incomeYtd > 0 ? Math.max(0, Math.min(1, netYtd / incomeYtd)) : 0;
  const milkShare = incomeYtd > 0 ? (kpis?.milkSalesYtd ?? 0) / incomeYtd : null;

  const chartTooltip = (label: string, format: (v: number) => string) =>
    function TooltipContent({ active, payload }: { active?: boolean; payload?: Array<{ value?: unknown; payload?: { date?: string } }> }) {
      if (!active || !payload?.length) return null;
      const point = payload[0];
      const date = point?.payload?.date;
      return (
        <div className="rounded-lg border border-border bg-card p-2.5 shadow-md">
          {date && (
            <p className="mb-1 text-sm font-semibold text-muted-foreground">
              {new Date(date).toLocaleDateString('es-CO', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          )}
          <p className="text-sm font-bold text-foreground">
            {label}: {format(Number(point?.value ?? 0))}
          </p>
        </div>
      );
    };

  return (
    <PageContainer>
      {/* 1 · Cabecera y filtros. Una sola fila arriba, y alcanza a todo lo de abajo. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {/* Cortar a una línea en el celular se comía la fecha entera:
              «Hacienda La Esperanza — DEMO ·» y ahí terminaba. */}
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-accent md:truncate">
            {today}
          </p>
          <h1 className="mt-1.5 text-3xl font-semibold leading-tight text-foreground sm:text-4xl">
            {saludo()}
            {user?.firstName ? `, ${user.firstName}` : ''}
          </h1>
          {activeOrg?.name && <p className="mt-1 text-base text-muted-foreground">{activeOrg.name}</p>}
        </div>

        {showContent && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="farm-selector" className="sr-only">
              Finca
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <select
                id="farm-selector"
                value={selectedFarmId}
                onChange={(e) => setSelectedFarmId(e.target.value)}
                className="h-11 cursor-pointer rounded-xl border border-input bg-card pl-9 pr-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/25"
              >
                <option value="">Todas las fincas</option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <label htmlFor="range-selector" className="sr-only">
              Periodo del histórico
            </label>
            <select
              id="range-selector"
              value={trendDays}
              onChange={(e) => setTrendDays(Number(e.target.value))}
              className="h-11 cursor-pointer rounded-xl border border-input bg-card px-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring/25"
            >
              {TREND_RANGES.map((r) => (
                <option key={r.days} value={r.days}>
                  {r.label}
                </option>
              ))}
            </select>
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
          {/* 2 · Triaje: lo que exige una decisión, antes que cualquier indicador. */}
          <Card className="overflow-hidden">
            <div className="flex items-center gap-3 px-5 py-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-danger/12">
                <AlertTriangle className="h-4 w-4 text-danger" />
              </span>
              <h2 className="text-xl font-semibold text-foreground">Requiere decisión</h2>
              <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                {formatNumber(alerts.length)} alertas · {formatNumber(openTasks.length)} tareas
              </span>
            </div>

            <div className="grid grid-cols-1 gap-px border-t border-border bg-border sm:grid-cols-2 xl:grid-cols-5">
              <TriageItem
                count={withholdCount}
                title="Retiros ICA"
                subtitle="Tiempos de retiro activos o por vencer"
                tone="critical"
                to="/compliance"
              />
              <TriageItem
                count={pregnancyCount}
                title="Preñeces por confirmar"
                subtitle="Diagnóstico pendiente tras el servicio"
                tone="warning"
                {...(selectedFarmId ? { to: `/farms/${selectedFarmId}/reproduction` } : { to: '/farms' })}
              />
              <TriageItem
                count={vaccineCount}
                title="Vacunaciones"
                subtitle="Dosis programadas o vencidas"
                tone="warning"
                {...(selectedFarmId ? { to: `/farms/${selectedFarmId}/health` } : { to: '/farms' })}
              />
              <TriageItem
                count={otherAlertsCount}
                title="Otras alertas"
                subtitle={soloOtras ? 'Mostrándose abajo · toca para quitar el filtro' : 'Partos, celos, secado y avisos del sistema'}
                tone="info"
                activo={soloOtras}
                {...(otherAlertsCount > 0 ? { onClick: verOtrasAlertas } : {})}
              />
              <TriageItem
                className="sm:col-span-2 xl:col-span-1"
                count={openTasks.length}
                title="Tareas abiertas"
                subtitle={
                  tasksOverdue > 0
                    ? `${tasksDueToday} vencen hoy · ${tasksOverdue} atrasadas`
                    : `${tasksDueToday} vencen hoy`
                }
                tone="info"
                {...(selectedFarmId ? { to: `/farms/${selectedFarmId}/tasks` } : { to: '/farms' })}
              />
            </div>
          </Card>

          {/* 3 · Indicadores: una sola tarjeta, cinco columnas, sin cajas de color. */}
          <Card className="overflow-hidden">
            <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-5">
              <KpiCell
                label="Cabezas"
                value={isGlobalLoading ? '—' : formatNumber(kpis?.totalAnimals ?? 0)}
                series={animalSeries.length > 1 ? animalSeries : undefined}
                {...(animalDelta !== null && animalDelta !== 0
                  ? {
                      delta: {
                        value: `${animalDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(animalDelta))}`,
                        direction: animalDelta > 0 ? ('up' as const) : ('down' as const),
                      },
                    }
                  : {})}
                hint={periodHint}
              />

              <KpiCell
                label="Carga animal"
                help="cargaAnimal"
                value={isGlobalLoading || stockingRate === null ? '—' : formatNumber(stockingRate, 2)}
                {...(stockingRate !== null ? { unit: 'cab/ha' } : {})}
                {...(stockingSeries && stockingSeries.length > 1 ? { series: stockingSeries } : {})}
                {...(stockingDelta !== null && Math.abs(stockingDelta) >= 0.05
                  ? {
                      delta: {
                        value: `${stockingDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(stockingDelta), 1)} %`,
                        direction: stockingDelta > 0 ? ('up' as const) : ('down' as const),
                      },
                    }
                  : {})}
                hint={
                  hectares && hectares > 0
                    ? `${formatNumber(hectares, 1)} ha`
                    : 'Sin superficie registrada'
                }
              />

              <KpiCell
                label="GMD del hato"
                help="gmd"
                value={
                  isGlobalLoading || !kpis?.avgDailyGainKg ? '—' : formatNumber(kpis.avgDailyGainKg, 3)
                }
                {...(kpis?.avgDailyGainKg ? { unit: 'kg/d' } : {})}
                hint="Ganancia media diaria por animal"
              />

              <KpiCell
                label="Tasa de preñez"
                help="tasaPrenez"
                value={isGlobalLoading ? '—' : formatNumber(kpis?.pregnancyRate ?? 0, 1)}
                unit="%"
                hint={`${formatNumber(kpis?.pregnant ?? 0)} preñadas de ${formatNumber(females)} hembras`}
              />

              <KpiCell
                className="col-span-2 md:col-span-1"
                label="Utilidad del año"
                help="utilidadNeta"
                value={isGlobalLoading ? '—' : formatCompactCurrency(netYtd)}
                series={netSeries.length > 1 ? netSeries : undefined}
                {...(netDelta !== null && netDelta !== 0
                  ? {
                      delta: {
                        value: `${netDelta > 0 ? '+' : '−'}${formatCompactCurrency(Math.abs(netDelta))}`,
                        direction: netDelta > 0 ? ('up' as const) : ('down' as const),
                      },
                    }
                  : {})}
                hint={periodHint}
              />
              {/* Relleno del hueco que dejan cinco celdas en una rejilla de tres. */}
              <div className="hidden bg-card md:block xl:hidden" />
            </div>
          </Card>

          {/* 4 · Histórico y cola de pendientes. */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Dos gráficas apiladas con una escala cada una: nunca dos ejes Y en un mismo plot. */}
            <Card className="flex flex-col p-5 lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold text-foreground">Evolución</h2>
                <span className="text-sm text-muted-foreground">
                  {rangeLabel} · una escala por gráfica
                </span>
              </div>

              {trendLoading ? (
                <div className="mt-4 min-h-[236px] flex-1 animate-pulse rounded-lg bg-muted" />
              ) : trend.length > 1 ? (
                <>
                  <div className="mt-5 flex flex-1 flex-col">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-[0.06em] text-foreground/70">
                        Cabezas en inventario
                      </span>
                      <span className="text-sm tabular-nums text-muted-foreground">
                        {formatNumber(firstPoint?.totalAnimals ?? 0)} →{' '}
                        {formatNumber(lastPoint?.totalAnimals ?? 0)}
                      </span>
                    </div>
                    <div className="mt-1.5 min-h-[96px] w-full flex-1">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trend} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
                          <defs>
                            <linearGradient id="dashAnimals" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.25} />
                              <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} className="stroke-border/60" />
                          <XAxis dataKey="date" hide />
                          <YAxis hide domain={['dataMin', 'dataMax']} />
                          <ChartTooltip
                            content={chartTooltip('Cabezas', (v) => formatNumber(v))}
                            cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeWidth: 1 }}
                          />
                          <Area
                            type="monotone"
                            dataKey="totalAnimals"
                            stroke="hsl(var(--chart-1))"
                            strokeWidth={2.5}
                            fill="url(#dashAnimals)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-1 flex-col border-t border-border pt-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-[0.06em] text-foreground/70">
                        Utilidad neta acumulada
                      </span>
                      <span className="text-sm tabular-nums text-muted-foreground">
                        {formatCompactCurrency(firstPoint?.netYtd ?? 0)} →{' '}
                        {formatCompactCurrency(lastPoint?.netYtd ?? 0)}
                      </span>
                    </div>
                    <div className="mt-1.5 min-h-[116px] w-full flex-1">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trend} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
                          <defs>
                            <linearGradient id="dashNet" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="hsl(var(--chart-2))" stopOpacity={0.25} />
                              <stop offset="100%" stopColor="hsl(var(--chart-2))" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} className="stroke-border/60" />
                          <XAxis
                            dataKey="date"
                            tickLine={false}
                            axisLine={false}
                            fontSize={12}
                            minTickGap={40}
                            className="fill-muted-foreground"
                            tickFormatter={(str: string) => {
                              const d = new Date(str);
                              return Number.isNaN(d.getTime()) ? str : shortDate(str);
                            }}
                          />
                          <YAxis hide domain={['dataMin', 'dataMax']} />
                          <ChartTooltip
                            content={chartTooltip('Utilidad', (v) => formatCurrency(v))}
                            cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeWidth: 1 }}
                          />
                          <Area
                            type="monotone"
                            dataKey="netYtd"
                            stroke="hsl(var(--chart-2))"
                            strokeWidth={2.5}
                            fill="url(#dashNet)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-4 flex min-h-[236px] flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border p-6 text-center">
                  <Info className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm font-bold text-foreground">Sin histórico todavía</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Registra pesajes y movimientos financieros para ver la evolución
                  </p>
                </div>
              )}
            </Card>

            {/* Alertas y tareas en una sola cola, ordenada por urgencia. */}
            <Card ref={colaRef} className="flex flex-col p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold text-foreground">
                  {soloOtras ? 'Otras alertas' : 'Cola de pendientes'}
                </h2>
                {soloOtras ? (
                  <button
                    type="button"
                    onClick={() => setSoloOtras(false)}
                    className="text-sm font-semibold text-primary hover:underline"
                  >
                    Ver todo
                  </button>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {queue.length > 0 ? `${queue.length} en total` : 'al día'}
                  </span>
                )}
              </div>

              <div className="mt-2 flex-1">
                {queueLoading ? (
                  <div className="space-y-2 pt-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />
                    ))}
                  </div>
                ) : queueTop.length === 0 ? (
                  <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-border p-6 text-center">
                    <CheckCircle2 className="mb-2 h-7 w-7 text-success-foreground" />
                    <p className="text-sm font-bold text-foreground">
                      {soloOtras ? 'Ninguna otra alerta' : 'Sin pendientes'}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {soloOtras
                        ? 'No hay partos, celos, secados ni avisos del sistema'
                        : 'Ni alertas sanitarias ni tareas abiertas'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {queueTop.map((entry, i) => (
                      <QueueRow key={`${entry.title}-${i}`} {...entry} />
                    ))}
                  </div>
                )}
              </div>

              <Button asChild variant="outline" className="mt-4 w-full">
                <Link to={selectedFarmId ? `/farms/${selectedFarmId}/tasks` : '/farms'}>
                  Abrir tablero de tareas
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </Card>
          </div>

          {/* 5 · Composición del hato y finanzas del año. */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold text-foreground">Composición del hato</h2>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {formatNumber(kpis?.totalAnimals ?? 0)} cabezas
                </span>
              </div>

              {sexed > 0 ? (
                <>
                  <div className="mt-4 flex h-9 gap-0.5">
                    <div
                      className="rounded-l-md rounded-r-sm bg-chart-1"
                      style={{ width: `calc(${(femaleShare * 100).toFixed(1)}% - 1px)` }}
                    />
                    <div
                      className="rounded-l-sm rounded-r-md bg-chart-2"
                      style={{ width: `calc(${((1 - femaleShare) * 100).toFixed(1)}% - 1px)` }}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1">
                    <span className="flex items-center gap-1.5 text-sm tabular-nums text-muted-foreground">
                      <span className="h-2.5 w-2.5 rounded-sm bg-chart-1" />
                      Hembras · <strong className="font-bold text-foreground">{formatNumber(females)}</strong> ·{' '}
                      {formatNumber(femaleShare * 100, 1)} %
                    </span>
                    <span className="flex items-center gap-1.5 text-sm tabular-nums text-muted-foreground">
                      <span className="h-2.5 w-2.5 rounded-sm bg-chart-2" />
                      Machos · <strong className="font-bold text-foreground">{formatNumber(males)}</strong> ·{' '}
                      {formatNumber((1 - femaleShare) * 100, 1)} %
                    </span>
                  </div>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">Sin animales registrados todavía.</p>
              )}

              <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
                <ProportionRow
                  label="En ordeño"
                  value={kpis?.lactating ?? 0}
                  share={shareOfFemales(kpis?.lactating ?? 0)}
                />
                <ProportionRow
                  label="Preñadas"
                  value={kpis?.pregnant ?? 0}
                  share={shareOfFemales(kpis?.pregnant ?? 0)}
                />
                <ProportionRow
                  label="Crías últ. 12 meses"
                  value={kpis?.birthsLast12m ?? 0}
                  share={shareOfFemales(kpis?.birthsLast12m ?? 0)}
                />
                <p className="text-sm text-muted-foreground">
                  Los porcentajes son sobre las {formatNumber(females)} hembras.
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-4">
                <div>
                  <p className="flex items-center gap-0.5 text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Intervalo entre partos
                    <HelpTip term="iep" />
                  </p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {kpis?.avgCalvingInterval
                      ? `${formatNumber(kpis.avgCalvingInterval)} días`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-0.5 text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Kilos de ganado en pie
                    <HelpTip term="kilosEnPie" />
                  </p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {kpis?.totalWeightKg ? `${formatNumber(kpis.totalWeightKg)} kg` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    Peso promedio
                  </p>
                  <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                    {avgWeight ? `${formatNumber(avgWeight, 1)} kg` : '—'}
                  </p>
                </div>
              </div>
            </Card>

            {/* El color no distingue categorías aquí: solo destaca la utilidad. */}
            <Card className="p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold text-foreground">
                  Finanzas del año en curso
                </h2>
                <span className="text-sm text-muted-foreground">del 1 de enero a hoy</span>
              </div>

              <div className="mt-4 flex flex-col gap-3.5">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-muted-foreground">Ingresos</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {isGlobalLoading ? '—' : formatCurrency(incomeYtd)}
                    </span>
                  </div>
                  <span className="mt-1.5 block h-2 rounded-full bg-muted-foreground/25" />
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-muted-foreground">Egresos</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {isGlobalLoading ? '—' : formatCurrency(expenseYtd)}
                    </span>
                  </div>
                  <span className="relative mt-1.5 block h-2 rounded-full bg-muted">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/25"
                      style={{ width: `${(expenseShare * 100).toFixed(1)}%` }}
                    />
                  </span>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold text-foreground">Utilidad neta</span>
                    <span className="text-sm font-bold tabular-nums text-primary">
                      {isGlobalLoading ? '—' : formatCurrency(netYtd)}
                    </span>
                  </div>
                  <span className="relative mt-1.5 block h-2 rounded-full bg-muted">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-primary"
                      style={{ width: `${(netShare * 100).toFixed(1)}%` }}
                    />
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2.5 border-t border-border pt-4">
                <MoneyRow
                  label={
                    <span className="inline-flex items-center gap-0.5">
                      Margen neto
                      <HelpTip term="margenNeto" />
                    </span>
                  }
                  value={incomeYtd > 0 ? `${formatNumber((netYtd / incomeYtd) * 100, 1)} %` : '—'}
                />
                <MoneyRow
                  label={
                    milkShare !== null
                      ? `Venta de leche · ${formatNumber(milkShare * 100, 1)} % de los ingresos`
                      : 'Venta de leche'
                  }
                  value={formatCurrency(kpis?.milkSalesYtd ?? 0)}
                />
                <MoneyRow
                  label="Ingreso por hectárea"
                  value={
                    hectares && hectares > 0 ? formatCurrency(incomeYtd / hectares) : '—'
                  }
                />
                <MoneyRow
                  label="Costo operativo por cabeza"
                  value={
                    kpis?.totalAnimals ? formatCurrency(expenseYtd / kpis.totalAnimals) : '—'
                  }
                />
                {canSeeReceivables && receivables && (
                  <MoneyRow
                    label="Cartera vencida"
                    value={formatCurrency(receivables.receivable.overdue)}
                    accent="text-danger-foreground"
                  />
                )}
              </div>
            </Card>
          </div>

          {/* 6 · Fincas en tabla: con más de dos predios, las tarjetas no dejan comparar. */}
          <Card className="p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-foreground">Fincas</h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                {formatNumber(farms?.length ?? 0)} {farms?.length === 1 ? 'predio' : 'predios'}
                {hectares && hectares > 0 ? ` · ${formatNumber(hectares, 1)} ha` : ''}
              </span>
            </div>

            <div className="-mx-5 mt-3 overflow-x-auto px-5">
              <table className="w-full border-collapse lg:min-w-[860px]">
                <thead>
                  <tr className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="pb-2.5 text-left font-bold">Finca</th>
                    <th className="hidden pb-2.5 text-left font-bold lg:table-cell">Tipo</th>
                    <th className="pb-2.5 pl-4 text-right font-bold">Cabezas</th>
                    <th className="hidden pb-2.5 pl-4 text-right font-bold lg:table-cell">Preñez</th>
                    <th className="hidden pb-2.5 pl-4 text-right font-bold lg:table-cell">GMD kg/d</th>
                    <th className="hidden pb-2.5 pl-4 text-right font-bold lg:table-cell">
                      Carga cab/ha
                    </th>
                    <th className="hidden pb-2.5 pl-4 text-right font-bold lg:table-cell">
                      IEP días
                    </th>
                    <th className="pb-2.5 pl-4 text-right font-bold">Utilidad del año</th>
                    <th className="w-7 pb-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {(farms ?? []).map((farm) => {
                    const row = comparison?.find((c) => c.farmId === farm.id);
                    const isCurrent = farm.id === selectedFarmId;
                    const place = [farm.municipality, farm.department].filter(Boolean).join(', ');
                    return (
                      <tr
                        key={farm.id}
                        className={cn(
                          'border-t border-border transition-colors hover:bg-muted/40',
                          isCurrent && 'bg-muted/50',
                        )}
                      >
                        <td className="py-3">
                          <Link
                            to={`/farms/${farm.id}/animals`}
                            className="block text-sm font-semibold text-foreground hover:underline"
                          >
                            {farm.name}
                          </Link>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {place || 'Sin ubicación'}
                            {farm.hectares ? ` · ${formatNumber(farm.hectares, 1)} ha` : ''}
                          </p>
                          {/* En pantalla angosta las columnas de detalle se
                              esconden: en vez de perderlas, bajan aquí. */}
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground lg:hidden">
                            <Badge
                              variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}
                              className="text-sm"
                            >
                              {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                            </Badge>
                            {row && (
                              <>
                                <span>Preñez {formatNumber(row.pregnancyRate, 1)} %</span>
                                {row.avgDailyGainKg ? (
                                  <span>GMD {formatNumber(row.avgDailyGainKg, 3)} kg/d</span>
                                ) : null}
                                {row.stockingRate ? (
                                  <span>Carga {formatNumber(row.stockingRate, 2)} cab/ha</span>
                                ) : null}
                                {row.avgCalvingInterval ? (
                                  <span>IEP {formatNumber(row.avgCalvingInterval)} días</span>
                                ) : null}
                              </>
                            )}
                          </p>
                        </td>
                        <td className="hidden py-3 lg:table-cell">
                          <Badge
                            variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}
                            className="text-sm"
                          >
                            {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap py-3 pl-4 text-right text-sm font-bold tabular-nums text-foreground">
                          {formatNumber(row?.totalAnimals ?? farm._count?.animals ?? 0)}
                        </td>
                        <td className="hidden py-3 pl-4 text-right text-sm tabular-nums text-foreground/80 lg:table-cell">
                          {row ? `${formatNumber(row.pregnancyRate, 1)} %` : '—'}
                        </td>
                        <td className="hidden py-3 pl-4 text-right text-sm tabular-nums text-foreground/80 lg:table-cell">
                          {row?.avgDailyGainKg ? formatNumber(row.avgDailyGainKg, 3) : '—'}
                        </td>
                        <td className="hidden py-3 pl-4 text-right text-sm tabular-nums text-foreground/80 lg:table-cell">
                          {row?.stockingRate ? formatNumber(row.stockingRate, 2) : '—'}
                        </td>
                        <td className="hidden py-3 pl-4 text-right text-sm tabular-nums text-foreground/80 lg:table-cell">
                          {row?.avgCalvingInterval ? formatNumber(row.avgCalvingInterval) : '—'}
                        </td>
                        <td className="whitespace-nowrap py-3 pl-4 text-right text-sm font-bold tabular-nums text-foreground">
                          {row ? formatCompactCurrency(row.netYtd) : '—'}
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <Link
                            to={`/farms/${farm.id}/animals`}
                            aria-label={`Abrir ${farm.name}`}
                            className="inline-flex text-muted-foreground transition-colors hover:text-foreground"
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

          {/* 6 · Las palabras del Panel, explicadas. Plegado: quien ya las sabe
              no las ve, y quien no, no tiene que preguntarle a nadie. */}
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
  );
}
