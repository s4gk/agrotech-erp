import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Beef,
  MapPin,
  Heart,
  ArrowRight,
  Building2,
  TrendingUp,
  TrendingDown,
  Users,
  Sun,
  Coffee,
  Moon,
  Plus,
  Droplets,
  Scale,
  Calendar,
  Activity,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Info,
  Clock,
  LayoutDashboard,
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
import { useAuthStore } from '@/store/auth.store';
import { PageContainer } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Button } from '@/components/ui/button';
import { useFarms } from '@/hooks/useFarms';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useExecutiveDashboard, useKpiTrend } from '@/hooks/useAnalytics';
import { useNotifications } from '@/hooks/useNotifications';
import { useTasks } from '@/hooks/useWorkforce';
import { cn, formatCurrency, formatNumber } from '@/lib/utils';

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

const PRIORITY_VARIANTS: Record<string, 'danger' | 'warning' | 'info' | 'default' | 'neutral' | 'success' | null | undefined> = {
  HIGH: 'danger',
  MEDIUM: 'warning',
  LOW: 'info',
};

const PRIORITY_LABELS: Record<string, string> = {
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baja',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En curso',
  DONE: 'Completada',
  CANCELLED: 'Cancelada',
};

function getGreeting(firstName?: string) {
  const h = new Date().getHours();
  const name = firstName ? `, ${firstName}` : '';
  if (h < 12) return { text: `Buenos días${name}`, Icon: Sun };
  if (h < 18) return { text: `Buenas tardes${name}`, Icon: Coffee };
  return { text: `Buenas noches${name}`, Icon: Moon };
}

export function DashboardPage() {
  const { currentOrganizationId, user } = useAuthStore();
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'general' | 'herd' | 'financial'>('general');
  
  const { text: greeting, Icon: GreetingIcon } = getGreeting(user?.firstName);

  const today = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // Queries
  const { data: orgs } = useOrganizations();
  const activeOrg = orgs?.find((o) => o.id === currentOrganizationId);

  const {
    data: farms,
    isLoading: farmsLoading,
    isError: farmsError,
    refetch: refetchFarms,
  } = useFarms(currentOrganizationId);
  const activeFarm = farms?.find((f) => f.id === selectedFarmId);

  // Executive Dashboard KPIs
  const { data: dashboard, isLoading: dashboardLoading } = useExecutiveDashboard(
    selectedFarmId || undefined
  );

  // Trend line chart data
  const { data: trendData, isLoading: trendLoading } = useKpiTrend({
    farmId: selectedFarmId || undefined,
    days: 30,
  });

  // Alerts
  const { data: alertsData, isLoading: alertsLoading } = useNotifications({
    limit: 5,
    unreadOnly: true,
  });

  // Tasks (Only when a specific farm is active, or use tasks from first farm if "all" is active)
  const taskFarmId = selectedFarmId || (farms && farms.length > 0 ? farms[0]?.id : null);
  const { data: tasksData, isLoading: tasksLoading } = useTasks(taskFarmId);

  // Flat tasks array
  const recentTasks = useMemo(() => {
    if (!tasksData) return [];
    const all = [
      ...(tasksData.PENDING || []),
      ...(tasksData.IN_PROGRESS || []),
      ...(tasksData.DONE || []),
    ];
    // Sort tasks: pending first, then by priority (HIGH first)
    return all
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'PENDING' ? -1 : 1;
        }
        const priorityWeight = { HIGH: 3, MEDIUM: 2, LOW: 1 };
        return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      })
      .slice(0, 5);
  }, [tasksData]);

  const kpis = dashboard?.totals;
  const showContent = farms && farms.length > 0;
  const isGlobalLoading = farmsLoading || dashboardLoading;

  return (
    <PageContainer>
      {/* 1. Banner de Bienvenida Premium */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0f172a] via-[#121f3d] to-[#1e2e54] p-6 text-white shadow-xl dark:shadow-black/35 transition-all duration-300">
        <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-white/5 blur-2xl" />
        <div className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-white/5 blur-2xl" />
        
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between relative z-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 shadow-inner">
                <GreetingIcon className="h-5 w-5 text-amber-300 animate-pulse" />
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-tight md:text-2xl">{greeting}</h1>
                <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mt-0.5">
                  Organización: {activeOrg?.name ?? 'Cargando...'}
                </p>
              </div>
            </div>
            <p className="text-xs font-semibold text-slate-300 capitalize pl-13">{today}</p>
          </div>

          {/* Selector de Finca Interactivo */}
          {showContent && (
            <div className="flex items-center gap-3 self-start md:self-auto bg-black/20 p-2.5 rounded-xl border border-white/10 backdrop-blur-md">
              <label htmlFor="farm-selector" className="text-xs font-bold text-slate-200 whitespace-nowrap pl-1">
                Finca activa:
              </label>
              <select
                id="farm-selector"
                value={selectedFarmId}
                onChange={(e) => setSelectedFarmId(e.target.value)}
                className="bg-[#121e36] border border-white/10 text-white rounded-lg text-xs font-bold px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-all cursor-pointer min-w-[170px] hover:bg-[#1a2b4c]"
              >
                <option value="">Todas las fincas</option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {farmsError && !farms ? (
        <ErrorState
          title="No se pudo cargar el tablero"
          description="Hubo un problema al contactar el servidor. Revisa tu conexión e intenta de nuevo."
          onRetry={() => refetchFarms()}
        />
      ) : !farmsLoading && !showContent ? (
        <EmptyState
          icon={MapPin}
          title="Sin fincas registradas"
          description="Crea tu primera finca para empezar a gestionar tu hato y finanzas en AgriTech ERP"
          action={
            <Button asChild className="shadow-lg hover:shadow-primary-950/20">
              <Link to="/farms/new">
                <Plus className="h-4 w-4 mr-1.5" />
                Crear primera finca
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-6 mt-6">
          
          {/* Tabs Selector Premium */}
          <div className="flex border-b border-border/80 overflow-x-auto scrollbar-none gap-2">
            <button
              onClick={() => setActiveTab('general')}
              className={cn(
                "flex items-center gap-2 px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all duration-200 whitespace-nowrap outline-none",
                activeTab === 'general'
                  ? "border-primary-500 text-primary-600 dark:text-primary-400"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutDashboard className="h-4 w-4" />
              Vista General
            </button>
            <button
              onClick={() => setActiveTab('herd')}
              className={cn(
                "flex items-center gap-2 px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all duration-200 whitespace-nowrap outline-none",
                activeTab === 'herd'
                  ? "border-primary-500 text-primary-600 dark:text-primary-400"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Beef className="h-4 w-4" />
              Hato & Operaciones
            </button>
            <button
              onClick={() => setActiveTab('financial')}
              className={cn(
                "flex items-center gap-2 px-5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all duration-200 whitespace-nowrap outline-none",
                activeTab === 'financial'
                  ? "border-primary-500 text-primary-600 dark:text-primary-400"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <DollarSign className="h-4 w-4" />
              Finanzas & Rendimiento
            </button>
          </div>

          {/* VISTA GENERAL */}
          {activeTab === 'general' && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              {/* 4 Métricas Clave */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard
                  label="Total animales"
                  value={isGlobalLoading ? '—' : formatNumber(kpis?.totalAnimals ?? 0)}
                  icon={Beef}
                  tone="primary"
                  className="hover:-translate-y-1 hover:shadow-md transition-all duration-300 border-primary-500/10 dark:border-primary-500/5"
                  hint="Inventario activo"
                />
                <StatCard
                  label="Carga Animal"
                  value={
                    isGlobalLoading
                      ? '—'
                      : activeFarm && activeFarm.hectares
                      ? `${formatNumber((kpis?.totalAnimals ?? 0) / activeFarm.hectares, 2)} cab/ha`
                      : '—'
                  }
                  icon={Activity}
                  tone="amber"
                  className="hover:-translate-y-1 hover:shadow-md transition-all duration-300"
                  hint={activeFarm && activeFarm.hectares ? `${formatNumber(activeFarm.hectares, 1)} ha en uso` : 'Carga de pradera'}
                />
                <StatCard
                  label="Ganancia Diaria (GMD)"
                  value={isGlobalLoading ? '—' : kpis?.avgDailyGainKg ? `${formatNumber(kpis.avgDailyGainKg, 3)} kg` : '—'}
                  icon={TrendingUp}
                  tone="blue"
                  className="hover:-translate-y-1 hover:shadow-md transition-all duration-300"
                  hint="Promedio peso hato / día"
                />
                <StatCard
                  label="Tasa de Preñez"
                  value={isGlobalLoading ? '—' : kpis?.pregnant ? `${formatNumber(kpis.pregnant)} preñadas` : '—'}
                  icon={Heart}
                  tone="violet"
                  className="hover:-translate-y-1 hover:shadow-md transition-all duration-300"
                  hint={`${formatNumber(kpis?.pregnancyRate ?? 0, 1)}% Tasa de Preñez`}
                />
              </div>

              {/* Split Layout: Gráfico principal y alertas principales */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Gráfico de Evolución Histórica */}
                <div className="lg:col-span-2">
                  <Card className="p-5 flex flex-col justify-between h-full">
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                          Evolución del Hato & Balance YTD
                        </h3>
                        <p className="text-xs text-muted-foreground">Histórico de animales registrados y utilidad neta acumulada</p>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] font-semibold text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded bg-blue-500" /> Animales (Cabezas)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded bg-violet-600" /> Utilidad Acumulada (COP)
                        </span>
                      </div>
                    </div>

                    {trendLoading ? (
                      <div className="h-[280px] w-full animate-pulse rounded bg-muted flex items-center justify-center">
                        <p className="text-xs text-muted-foreground">Cargando gráfico de tendencias...</p>
                      </div>
                    ) : trendData && trendData.length > 0 ? (
                      <div className="h-[280px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}>
                            <defs>
                              <linearGradient id="colorAnimals" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                              </linearGradient>
                              <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.2} />
                                <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                            <XAxis
                              dataKey="date"
                              fontSize={10}
                              tickLine={false}
                              className="text-muted-foreground font-semibold"
                              tickFormatter={(str) => {
                                try {
                                  const dateObj = new Date(str);
                                  if (isNaN(dateObj.getTime())) return str;
                                  return dateObj.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
                                } catch {
                                  return str;
                                }
                              }}
                            />
                            <YAxis yAxisId="left" fontSize={10} tickLine={false} axisLine={false} className="font-semibold text-muted-foreground" />
                            <YAxis yAxisId="right" orientation="right" fontSize={10} tickLine={false} axisLine={false} className="font-semibold text-muted-foreground" tickFormatter={(v) => `$${formatNumber(v / 1e6, 0)}M`} />
                            <ChartTooltip
                              content={({ active, payload, label }) => {
                                if (active && payload && payload.length) {
                                  return (
                                    <div className="rounded-xl border border-border bg-card p-3 shadow-xl backdrop-blur-md">
                                      <p className="text-[11px] font-bold text-muted-foreground mb-1.5">
                                        {new Date(label).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}
                                      </p>
                                      <div className="space-y-1">
                                        <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
                                          Cabezas: {payload[0]?.value} cab
                                        </p>
                                        <p className="text-xs font-bold text-violet-600 dark:text-violet-400">
                                          Utilidad: {formatCurrency(payload[1]?.value as number)}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                }
                                return null;
                              }}
                            />
                            <Area
                              yAxisId="left"
                              type="monotone"
                              dataKey="totalAnimals"
                              stroke="#3b82f6"
                              strokeWidth={2.5}
                              fillOpacity={1}
                              fill="url(#colorAnimals)"
                            />
                            <Area
                              yAxisId="right"
                              type="monotone"
                              dataKey="netYtd"
                              stroke="#7c3aed"
                              strokeWidth={2.5}
                              fillOpacity={1}
                              fill="url(#colorNet)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="h-[280px] w-full rounded bg-muted/20 flex flex-col items-center justify-center p-6 text-center border border-dashed border-border">
                        <Info className="h-8 w-8 text-muted-foreground mb-2" />
                        <p className="text-xs font-bold text-foreground">Sin datos de tendencia históricos</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Realiza pesajes e ingresa transacciones financieras para ver esta gráfica</p>
                      </div>
                    )}
                  </Card>
                </div>

                {/* Alertas Médicas e ICA */}
                <div>
                  <Card className="p-5 flex flex-col justify-between h-full">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="h-4 w-4 text-amber-500 animate-bounce" />
                        Alertas Sanitarias
                      </h3>
                      <p className="text-xs text-muted-foreground mb-4">Vacunación y tiempos de retiro ICA</p>
                    </div>

                    <div className="space-y-3 flex-1 overflow-auto max-h-[260px] scrollbar-none">
                      {alertsLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                          <div key={i} className="h-14 animate-pulse rounded bg-muted" />
                        ))
                      ) : !alertsData || alertsData.data.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center bg-muted/10 rounded-xl border border-dashed border-border h-full min-h-[180px]">
                          <CheckCircle2 className="h-7 w-7 text-emerald-500 mb-2" />
                          <p className="text-xs font-bold">Sin alertas pendientes</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">Hato totalmente al día</p>
                        </div>
                      ) : (
                        alertsData.data.map((alert) => (
                          <div
                            key={alert.id}
                            className={cn(
                              "p-3 rounded-xl border transition-all duration-150 flex items-start gap-2.5 text-left",
                              alert.severity === 'CRITICAL'
                                ? "bg-rose-500/5 border-rose-500/20 hover:border-rose-500/40"
                                : alert.severity === 'WARNING'
                                ? "bg-amber-500/5 border-amber-500/20 hover:border-amber-500/40"
                                : "bg-blue-500/5 border-blue-500/20 hover:border-blue-500/40"
                            )}
                          >
                            <span className={cn(
                              "h-6 w-6 shrink-0 rounded-lg flex items-center justify-center mt-0.5",
                              alert.severity === 'CRITICAL'
                                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                : alert.severity === 'WARNING'
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                            )}>
                              <AlertTriangle className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-foreground truncate">{alert.title}</p>
                                <span className="text-[9px] text-muted-foreground">
                                  {new Date(alert.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                                </span>
                              </div>
                              <p className="text-[10px] text-muted-foreground truncate mt-0.5">{alert.message}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </Card>
                </div>
              </div>

              {/* Fincas del Grupo Agrícola */}
              <div className="pt-4">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground pl-1">
                      Fincas del Grupo Agrícola
                    </h2>
                    <p className="text-xs text-muted-foreground pl-1">Predios y ganadería asociada bajo tu gestión</p>
                  </div>
                  <span className="text-xs text-muted-foreground font-bold bg-muted/50 px-2.5 py-1 rounded-lg border border-border">{farms?.length} Predios</span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {farms?.map((farm) => {
                    const isCurrent = farm.id === selectedFarmId;
                    const farmKpis = dashboard?.farms?.find((f) => f.id === farm.id)?.kpis;
                    
                    return (
                      <Card
                        key={farm.id}
                        className={cn(
                          "flex flex-col p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-md border",
                          isCurrent
                            ? "border-primary-500 shadow-sm shadow-primary-500/5 bg-primary-650/5 dark:bg-primary-950/10"
                            : "border-border hover:border-muted-foreground/30"
                        )}
                      >
                        <div className="mb-3.5 flex items-start justify-between">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="font-bold text-foreground truncate">{farm.name}</h3>
                              {isCurrent && (
                                <span className="h-2 w-2 rounded-full bg-primary-500 animate-ping shrink-0" />
                              )}
                            </div>
                            {(farm.municipality || farm.department) && (
                              <div className="mt-0.5 flex items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" />
                                <p className="truncate text-xs text-muted-foreground">
                                  {[farm.municipality, farm.department].filter(Boolean).join(', ')}
                                </p>
                              </div>
                            )}
                          </div>
                          <Badge
                            variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}
                            className="ml-2 shrink-0 font-semibold uppercase text-[9px] tracking-wide"
                          >
                            {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                          </Badge>
                        </div>

                        <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-muted p-2.5">
                            <p className="text-base font-extrabold text-foreground">
                              {isGlobalLoading ? '—' : farmKpis?.totalAnimals ?? farm._count?.animals ?? 0}
                            </p>
                            <p className="text-[9px] font-bold text-muted-foreground uppercase">Cabezas</p>
                          </div>
                          <div className="rounded-xl bg-rose-500/10 p-2.5">
                            <p className="text-base font-extrabold text-rose-600 dark:text-rose-400">
                              {isGlobalLoading ? '—' : farmKpis?.females ?? 0}
                            </p>
                            <p className="text-[9px] font-bold text-rose-600/80 dark:text-rose-400/80 uppercase">Hembras</p>
                          </div>
                          <div className="rounded-xl bg-violet-500/10 p-2.5">
                            <p className="text-base font-extrabold text-violet-600 dark:text-violet-400">
                              {isGlobalLoading ? '—' : farmKpis?.pregnant ?? 0}
                            </p>
                            <p className="text-[9px] font-bold text-violet-600/80 dark:text-violet-400/80 uppercase">Preñadas</p>
                          </div>
                        </div>

                        <Button asChild variant="secondary" className="mt-auto w-full gap-1.5 font-bold shadow-sm hover:bg-muted">
                          <Link to={`/farms/${farm.id}/animals`}>
                            Gestionar finca
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </Button>
                      </Card>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* HATO & OPERACIONES */}
          {activeTab === 'herd' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 animate-in fade-in-50 duration-200">
              {/* Inventario Detallado (Izquierda 2/3) */}
              <div className="lg:col-span-2 space-y-6">
                <Card className="p-5">
                  <div className="mb-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                      Distribución Biológica del Ganado
                    </h3>
                    <p className="text-xs text-muted-foreground">Inventario consolidado y clasificación actual del hato</p>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <div className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col items-center justify-center hover:bg-muted/40 transition-all duration-200">
                      <div className="h-8 w-8 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center mb-2">
                        <Users className="h-4 w-4" />
                      </div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase text-center">Hembras</span>
                      <span className="text-xl font-extrabold text-foreground mt-1">
                        {isGlobalLoading ? '—' : formatNumber(kpis?.females ?? 0)}
                      </span>
                      <span className="text-[9px] text-muted-foreground mt-0.5 text-center">Vacas y novillas</span>
                    </div>

                    <div className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col items-center justify-center hover:bg-muted/40 transition-all duration-200">
                      <div className="h-8 w-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center mb-2">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase text-center">Machos</span>
                      <span className="text-xl font-extrabold text-foreground mt-1">
                        {isGlobalLoading ? '—' : formatNumber(kpis?.males ?? 0)}
                      </span>
                      <span className="text-[9px] text-muted-foreground mt-0.5 text-center">Toros y novillos</span>
                    </div>

                    <div className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col items-center justify-center hover:bg-muted/40 transition-all duration-200">
                      <div className="h-8 w-8 rounded-lg bg-sky-500/10 text-sky-600 flex items-center justify-center mb-2">
                        <Droplets className="h-4 w-4" />
                      </div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase text-center">En Ordeño</span>
                      <span className="text-xl font-extrabold text-foreground mt-1">
                        {isGlobalLoading ? '—' : formatNumber(kpis?.lactating ?? 0)}
                      </span>
                      <span className="text-[9px] text-muted-foreground mt-0.5 text-center">Hembras lactantes</span>
                    </div>

                    <div className="p-4 rounded-xl border border-border bg-muted/20 flex flex-col items-center justify-center hover:bg-muted/40 transition-all duration-200">
                      <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center mb-2">
                        <Beef className="h-4 w-4" />
                      </div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase text-center">Crías YTD</span>
                      <span className="text-xl font-extrabold text-foreground mt-1">
                        {isGlobalLoading ? '—' : formatNumber(kpis?.calvesYtd ?? 0)}
                      </span>
                      <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5 text-center">
                        +{formatNumber(kpis?.birthsLast12m ?? 0)} ult. 12m
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-border">
                    <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-muted/10 border border-border/50">
                      <span className="font-semibold text-muted-foreground">Intervalo entre Partos (IEP):</span>
                      <span className="font-extrabold text-foreground">{isGlobalLoading ? '—' : kpis?.avgCalvingInterval ? `${formatNumber(kpis.avgCalvingInterval, 0)} días` : '—'}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-muted/10 border border-border/50">
                      <span className="font-semibold text-muted-foreground">Tasa de Nacimientos (12m):</span>
                      <span className="font-extrabold text-foreground">{isGlobalLoading ? '—' : formatNumber(kpis?.birthsLast12m ?? 0)} crías</span>
                    </div>
                  </div>
                </Card>

                {/* Carga y Rendimiento Físico */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="p-4 flex items-center gap-4">
                    <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                      <Activity className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-muted-foreground uppercase">Carga Hato Promedio</p>
                      <p className="text-base font-extrabold text-foreground mt-0.5">
                        {isGlobalLoading ? '—' : activeFarm && activeFarm.hectares ? `${formatNumber((kpis?.totalAnimals ?? 0) / activeFarm.hectares, 2)} cab/ha` : '—'}
                      </p>
                      <p className="text-[9px] text-muted-foreground mt-0.5">{activeFarm && activeFarm.hectares ? `${formatNumber(activeFarm.hectares, 1)} ha del predio` : 'Sin superficie'}</p>
                    </div>
                  </Card>

                  <Card className="p-4 flex items-center gap-4">
                    <div className="h-10 w-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                      <Scale className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-muted-foreground uppercase">Peso Consolidado</p>
                      <p className="text-base font-extrabold text-foreground mt-0.5">
                        {isGlobalLoading ? '—' : kpis?.totalWeightKg ? `${formatNumber(kpis.totalWeightKg, 0)} kg` : '—'}
                      </p>
                      <p className="text-[9px] text-muted-foreground mt-0.5">Biomasa total estimada</p>
                    </div>
                  </Card>
                </div>
              </div>

              {/* Tareas y Kanban rápido (Derecha 1/3) */}
              <div className="space-y-6">
                <Card className="p-5 flex flex-col justify-between">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-violet-500" />
                        Tareas Pendientes
                      </h3>
                      <p className="text-xs text-muted-foreground">Kanban rápido de vacunación y labores</p>
                    </div>
                    <Button asChild size="sm" variant="ghost" className="h-7 text-xs pr-1">
                      <Link to={selectedFarmId ? `/farms/${selectedFarmId}/tasks` : '/dashboard'}>
                        Ver Kanban
                        <ArrowRight className="h-3.5 w-3.5 ml-1" />
                      </Link>
                    </Button>
                  </div>

                  <div className="space-y-3 flex-1 overflow-auto max-h-[360px] scrollbar-none">
                    {tasksLoading ? (
                      Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="h-14 animate-pulse rounded bg-muted" />
                      ))
                    ) : recentTasks.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-8 text-center bg-muted/10 rounded-xl border border-dashed border-border h-full min-h-[180px]">
                        <CheckCircle2 className="h-7 w-7 text-emerald-500 mb-2" />
                        <p className="text-xs font-bold">Sin tareas asignadas</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Hato totalmente al día</p>
                      </div>
                    ) : (
                      recentTasks.map((task) => (
                        <div
                          key={task.id}
                          className="p-3 rounded-xl border border-border hover:border-muted-foreground/30 bg-card hover:bg-muted/5 transition-all duration-150 flex items-center justify-between gap-3 shadow-inner shadow-muted/5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Badge variant={PRIORITY_VARIANTS[task.priority] ?? 'neutral'} className="text-[8px] px-1.5 py-0 scale-90 uppercase font-extrabold">
                                {PRIORITY_LABELS[task.priority] ?? task.priority}
                              </Badge>
                              <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wide">
                                {STATUS_LABELS[task.status] ?? task.status}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-foreground mt-1 truncate">{task.title}</p>
                            {task.worker && (
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                Operario: {task.worker.fullName}
                              </p>
                            )}
                          </div>

                          {task.dueDate && (
                            <div className="text-right shrink-0">
                              <span className="text-[9px] font-bold text-muted-foreground block uppercase">Vence</span>
                              <span className="text-[10px] font-extrabold text-foreground">
                                {new Date(task.dueDate).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                              </span>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {/* FINANZAS & RENDIMIENTO */}
          {activeTab === 'financial' && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              {/* Balance Financiero Principal */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {/* Ingresos */}
                <div className="p-5 rounded-xl border border-border bg-card flex flex-col justify-between hover:shadow-md transition-all duration-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Ingresos YTD</span>
                    <span className="text-emerald-600 bg-emerald-500/10 p-1.5 rounded-lg">
                      <TrendingUp className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-5">
                    <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                      {isGlobalLoading ? '—' : formatCurrency(kpis?.incomeYtd ?? 0)}
                    </p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Ventas YTD acumuladas</p>
                  </div>
                </div>

                {/* Egresos */}
                <div className="p-5 rounded-xl border border-border bg-card flex flex-col justify-between hover:shadow-md transition-all duration-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Egresos YTD</span>
                    <span className="text-rose-600 bg-rose-500/10 p-1.5 rounded-lg">
                      <TrendingDown className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-5">
                    <p className="text-xl font-extrabold text-rose-600 dark:text-rose-400">
                      {isGlobalLoading ? '—' : formatCurrency(kpis?.expenseYtd ?? 0)}
                    </p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Gastos operativos YTD</p>
                  </div>
                </div>

                {/* Utilidad */}
                <div className="p-5 rounded-xl border border-primary-500/20 bg-card flex flex-col justify-between hover:shadow-md transition-all duration-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Utilidad Neta YTD</span>
                    <span className="text-violet-600 bg-violet-500/10 p-1.5 rounded-lg">
                      <DollarSign className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-5">
                    <p className="text-xl font-extrabold text-violet-600 dark:text-violet-400">
                      {isGlobalLoading ? '—' : formatCurrency(kpis?.netYtd ?? 0)}
                    </p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Ganancia neta acumulada</p>
                  </div>
                </div>

                {/* Ventas Leche */}
                <div className="p-5 rounded-xl border border-border bg-card flex flex-col justify-between hover:shadow-md transition-all duration-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Ventas Leche YTD</span>
                    <span className="text-sky-600 bg-sky-500/10 p-1.5 rounded-lg">
                      <Droplets className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-5">
                    <p className="text-xl font-extrabold text-sky-600 dark:text-sky-400">
                      {isGlobalLoading ? '—' : formatCurrency(kpis?.milkSalesYtd ?? 0)}
                    </p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Producción láctea comercializada</p>
                  </div>
                </div>
              </div>

              {/* Eficiencia Financiera y Productiva */}
              <Card className="p-5">
                <div className="mb-4">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
                    Indicadores de Eficiencia y Conversión
                  </h3>
                  <p className="text-xs text-muted-foreground">KPIs que combinan la biomasa animal y la rentabilidad del predio</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="p-4 rounded-xl border border-border bg-muted/10">
                    <div className="flex items-center gap-2 text-primary-600 dark:text-primary-400">
                      <TrendingUp className="h-4 w-4" />
                      <span className="text-xs font-bold uppercase">GMD Hato Promedio</span>
                    </div>
                    <p className="text-2xl font-extrabold text-foreground mt-2">
                      {isGlobalLoading ? '—' : kpis?.avgDailyGainKg ? `${formatNumber(kpis.avgDailyGainKg, 3)} kg` : '—'}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">Ganancia Media Diaria por animal para el engorde óptimo.</p>
                  </div>

                  <div className="p-4 rounded-xl border border-border bg-muted/10">
                    <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                      <Activity className="h-4 w-4" />
                      <span className="text-xs font-bold uppercase">Eficiencia de Hectárea</span>
                    </div>
                    <p className="text-2xl font-extrabold text-foreground mt-2">
                      {isGlobalLoading ? '—' : activeFarm && activeFarm.hectares ? `${formatNumber(kpis?.incomeYtd ? kpis.incomeYtd / activeFarm.hectares : 0, 0)} COP/ha` : '—'}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">Ingreso generado YTD por cada hectárea del predio activo.</p>
                  </div>

                  <div className="p-4 rounded-xl border border-border bg-muted/10">
                    <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400">
                      <DollarSign className="h-4 w-4" />
                      <span className="text-xs font-bold uppercase">Inversión por Cabeza</span>
                    </div>
                    <p className="text-2xl font-extrabold text-foreground mt-2">
                      {isGlobalLoading ? '—' : kpis?.totalAnimals ? `${formatCurrency(kpis.expenseYtd / kpis.totalAnimals)}/cab` : '—'}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">Costo operativo YTD promedio invertido por cada animal registrado.</p>
                  </div>
                </div>
              </Card>
            </div>
          )}

        </div>
      )}
    </PageContainer>
  );
}
