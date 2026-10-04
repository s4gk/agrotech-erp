import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid,
  AreaChart,
  Area,
  ComposedChart,
} from 'recharts';
import {
  Beef,
  Heart,
  TrendingUp,
  Droplets,
  Baby,
  RefreshCw,
  Download,
  BarChart3,
  Banknote,
  Layers,
  ChevronUp,
  ChevronDown,
  Info,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import {
  useExecutiveDashboard,
  useReproductiveSeries,
  useProductiveSeries,
  useFarmComparison,
  useRecomputeKpis,
  type FarmComparisonRow,
} from '@/hooks/useAnalytics';
import { cn, formatCurrency, formatNumber } from '@/lib/utils';
import { exportToExcel } from '@/lib/export';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Glosario, HelpTip } from '@/components/ui/help-tip';
import type { ClaveGlosario } from '@/lib/glosario';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { CHART_COLORS } from '@/lib/chart';

function Panel({ title, help, children, action }: { title: string; help?: ClaveGlosario; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="p-5 flex flex-col hover:shadow-md transition-shadow duration-200">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-0.5 text-xs font-bold uppercase tracking-wider text-foreground">
          {title}
          {help && <HelpTip term={help} />}
        </h3>
        {action}
      </div>
      <div className="flex-1">{children}</div>
    </Card>
  );
}

const FARM_TYPE_LABELS: Record<string, string> = {
  DUAL_PURPOSE: 'Doble propósito',
  BEEF: 'Ceba',
  DAIRY: 'Leche',
};

type SortField = 'name' | 'totalAnimals' | 'stockingRate' | 'pregnancyRate' | 'avgDailyGainKg' | 'avgCalvingInterval' | 'netYtd';
type SortOrder = 'asc' | 'desc';

/**
 * Cómo va el hato.
 *
 * Se llamaba "Inteligencia de negocio", que en una finca no quiere decir nada.
 * Con `embedded` se pinta sin encabezado propio: así vive también como una
 * pestaña dentro de Reportes, que es donde la busca quien lleva las cuentas.
 */
export function AnalyticsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { currentOrganizationId } = useAuthStore();
  const { data: farms } = useFarms(currentOrganizationId);
  const [farmId, setFarmId] = useState<string>('');
  const scope = farmId || undefined;

  const { data: dashboard, isLoading: dashLoading } = useExecutiveDashboard(scope);
  const { data: repro, isLoading: reproLoading } = useReproductiveSeries(scope);
  const { data: prod, isLoading: prodLoading } = useProductiveSeries(scope);
  const { data: comparison, isLoading: compLoading } = useFarmComparison();
  const recompute = useRecomputeKpis();

  const [activeTab, setActiveTab] = useState<'exec' | 'repro' | 'prod' | 'comp'>('exec');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const t = dashboard?.totals;
  const isLoading = dashLoading || reproLoading || prodLoading || compLoading;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const sortedComparison = useMemo(() => {
    if (!comparison) return [];
    return [...comparison].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      // Handle nulls
      if (valA === null || valA === undefined) return sortOrder === 'asc' ? 1 : -1;
      if (valB === null || valB === undefined) return sortOrder === 'asc' ? -1 : 1;

      if (typeof valA === 'string' && typeof valB === 'string') {
        return sortOrder === 'asc'
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }

      return sortOrder === 'asc'
        ? (valA as number) - (valB as number)
        : (valB as number) - (valA as number);
    });
  }, [comparison, sortField, sortOrder]);

  // Max values for inline progress bars
  const maxStats = useMemo(() => {
    if (!comparison || comparison.length === 0) return { animals: 1, rate: 1, gmd: 1 };
    return {
      animals: Math.max(...comparison.map((r) => r.totalAnimals), 1),
      rate: Math.max(...comparison.map((r) => r.stockingRate ?? 0), 1),
      gmd: Math.max(...comparison.map((r) => r.avgDailyGainKg ?? 0), 1),
    };
  }, [comparison]);

  const RenderSortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return null;
    return sortOrder === 'asc' ? (
      <ChevronUp className="h-3 w-3 inline ml-1" />
    ) : (
      <ChevronDown className="h-3 w-3 inline ml-1" />
    );
  };

  const controls = (
    <>
      <Select
        value={farmId}
        onChange={(e) => setFarmId(e.target.value)}
        className="max-w-[200px] bg-card border-border font-bold text-sm"
      >
        <option value="">Todas las fincas</option>
        {farms?.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>
      <Button
        variant="outline"
        onClick={() => recompute.mutate()}
        disabled={recompute.isPending}
        className="font-bold gap-1 text-sm shadow-sm bg-card border-border"
      >
        <RefreshCw className={cn('h-3.5 w-3.5', recompute.isPending && 'animate-spin')} />
        Sincronizar
      </Button>
    </>
  );

  return (
    <PageContainer>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-end gap-3">{controls}</div>
      ) : (
        <PageHeader
          icon={BarChart3}
          title="Cómo va el hato"
          description="Los números del hato y la comparación entre fincas"
          actions={<div className="flex flex-wrap items-center gap-3">{controls}</div>}
        />
      )}

      {/* Tabs por área estilo premium */}
      <div className="flex border-b border-border overflow-x-auto gap-1 pb-px scrollbar-none">
        <button
          onClick={() => setActiveTab('exec')}
          className={cn(
            "flex items-center gap-2 py-3 px-4 text-xs font-bold border-b-2 tracking-wide uppercase transition-all whitespace-nowrap",
            activeTab === 'exec'
              ? "border-primary text-primary dark:text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/10"
          )}
        >
          <Layers className="h-4 w-4" />
          Resumen
        </button>
        <button
          onClick={() => setActiveTab('repro')}
          className={cn(
            "flex items-center gap-2 py-3 px-4 text-xs font-bold border-b-2 tracking-wide uppercase transition-all whitespace-nowrap",
            activeTab === 'repro'
              ? "border-primary text-primary dark:text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/10"
          )}
        >
          <Heart className="h-4 w-4" />
          Preñez y partos
        </button>
        <button
          onClick={() => setActiveTab('prod')}
          className={cn(
            "flex items-center gap-2 py-3 px-4 text-xs font-bold border-b-2 tracking-wide uppercase transition-all whitespace-nowrap",
            activeTab === 'prod'
              ? "border-primary text-primary dark:text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/10"
          )}
        >
          <TrendingUp className="h-4 w-4" />
          Engorde y leche
        </button>
        <button
          onClick={() => setActiveTab('comp')}
          className={cn(
            "flex items-center gap-2 py-3 px-4 text-xs font-bold border-b-2 tracking-wide uppercase transition-all whitespace-nowrap",
            activeTab === 'comp'
              ? "border-primary text-primary dark:text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/10"
          )}
        >
          <Beef className="h-4 w-4" />
          Comparar fincas
        </button>
      </div>

      <div className="space-y-6 mt-4">
        {/* TAB EJECUTIVO */}
        {activeTab === 'exec' && (
          <div className="space-y-6">
            {/* KPI consolidated cards */}
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
              <StatCard
                label="Total animales"
                value={isLoading ? '—' : formatNumber(t?.totalAnimals ?? 0)}
                icon={Beef}
                tone="primary"
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
              />
              <StatCard
                label={<span className="inline-flex items-center gap-0.5">Tasa preñez<HelpTip term="tasaPrenez" /></span>}
                value={isLoading ? '—' : `${formatNumber(t?.pregnancyRate ?? 0, 1)}%`}
                icon={Heart}
                tone="rose"
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
                hint={`${t?.pregnant ?? 0} gestantes`}
              />
              <StatCard
                label={<span className="inline-flex items-center gap-0.5">GMD promedio<HelpTip term="gmd" /></span>}
                value={isLoading ? '—' : `${formatNumber(t?.avgDailyGainKg ?? 0, 3)} kg`}
                icon={TrendingUp}
                tone="blue"
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
                hint="Ganancia Diaria"
              />
              <StatCard
                label={<span className="inline-flex items-center gap-0.5">IEP promedio<HelpTip term="iep" /></span>}
                value={isLoading ? '—' : t?.avgCalvingInterval ? `${formatNumber(t.avgCalvingInterval, 0)} d` : '—'}
                icon={Baby}
                tone="violet"
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
                hint="Días entre partos"
              />
              <StatCard
                label="Leche vendida"
                value={isLoading ? '—' : formatCurrency(t?.milkSalesYtd ?? 0)}
                icon={Droplets}
                tone="blue"
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
                hint="del 1 de enero a hoy"
              />
              <StatCard
                label="Utilidad neta"
                value={isLoading ? '—' : formatCurrency(t?.netYtd ?? 0)}
                icon={Banknote}
                tone={t?.netYtd && t.netYtd >= 0 ? 'primary' : 'rose'}
                className="hover:-translate-y-0.5 hover:shadow-sm transition-all"
                hint="del 1 de enero a hoy"
              />
            </div>

            {/* Overview consolidation panel */}
            <Card className="p-6 bg-gradient-to-r from-muted/30 via-background to-muted/20 border border-border">
              <div className="flex flex-col md:flex-row md:items-center gap-6">
                <div className="bg-success/10 text-success-foreground p-4 rounded-2xl self-start md:self-auto shrink-0">
                  <BarChart3 className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Qué estás viendo</h3>
                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                    Los números de todas tus fincas juntos: cuánto ganado hay, cómo va la preñez,
                    cuánto engorda y cuánto queda de plata. Con el selector de arriba miras una
                    sola finca. Si trabajaste sin señal, lo que apuntaste entra en cuanto vuelva.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* TAB REPRODUCTIVO */}
        {activeTab === 'repro' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Panel title="Intervalo entre partos (IEP) por mes" help="iep">
              {reproLoading ? (
                <div className="h-[240px] w-full animate-pulse rounded bg-muted" />
              ) : repro?.calvingInterval?.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={repro.calvingInterval}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" />
                    <YAxis fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" unit=" d" />
                    <ChartTooltip
                      content={({ active, payload, label }) => {
                        if (active && payload && payload.length && payload[0]) {
                          return (
                            <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                              <p className="text-xs font-bold text-muted-foreground uppercase">{label}</p>
                              <p className="text-sm font-bold text-chart-5 mt-1">IEP: {payload[0]?.value} días</p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Line type="monotone" dataKey="avgDays" stroke={CHART_COLORS[2]} strokeWidth={2.5} dot={{ strokeWidth: 2, r: 4 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart text="Sin partos repetidos suficientes en el periodo" />
              )}
            </Panel>

            <Panel title="Nacimientos por mes">
              {reproLoading ? (
                <div className="h-[240px] w-full animate-pulse rounded bg-muted" />
              ) : repro?.birthsSeries?.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={repro.birthsSeries}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" />
                    <YAxis fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" allowDecimals={false} />
                    <ChartTooltip
                      content={({ active, payload, label }) => {
                        if (active && payload && payload.length && payload[0]) {
                          return (
                            <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                              <p className="text-xs font-bold text-muted-foreground uppercase">{label}</p>
                              <p className="text-sm font-bold text-success-foreground mt-1">Nacimientos: {payload[0]?.value} crías</p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar dataKey="count" fill={CHART_COLORS[1]} radius={[4, 4, 0, 0]} maxBarSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart text="Sin nacimientos registrados en el periodo" />
              )}
            </Panel>
          </div>
        )}

        {/* TAB PRODUCTIVO */}
        {activeTab === 'prod' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* GMD Promedio */}
              <Panel title="GMD promedio mensual (kg/día)" help="gmd">
                {prodLoading ? (
                  <div className="h-[240px] w-full animate-pulse rounded bg-muted" />
                ) : prod?.gmdSeries?.length ? (
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={prod.gmdSeries}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="month" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" />
                      <YAxis fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" unit=" kg" />
                      <ChartTooltip
                        content={({ active, payload, label }) => {
                          if (active && payload && payload.length && payload[0]) {
                            return (
                              <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                                <p className="text-xs font-bold text-muted-foreground uppercase">{label}</p>
                                <p className="text-sm font-bold text-info-foreground mt-1">GMD: {formatNumber(payload[0]?.value as number, 3)} kg/d</p>
                                {payload[0]?.payload?.samples && (
                                  <p className="text-sm text-muted-foreground mt-0.5">Muestras: {payload[0]?.payload?.samples}</p>
                                )}
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Line type="monotone" dataKey="avgGmd" stroke={CHART_COLORS[1]} strokeWidth={2.5} dot={{ strokeWidth: 2, r: 4 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyChart text="Registra pesajes para ver la ganancia de peso histórica" />
                )}
              </Panel>

              {/* Curva de Lactancia modelo de Wood */}
              <Panel
                title="Curva de lactancia ajustada (modelo de Wood)"
                help="curvaWood"
                action={
                  prod?.lactationParams ? (
                    <span className="text-sm font-bold text-muted-foreground bg-muted px-2.5 py-1 rounded-lg">
                      Pico: {prod.lactationParams.peakLiters} L (día {prod.lactationParams.peakDay}) · Total 305d: {formatNumber(prod.lactationParams.total305)} L
                    </span>
                  ) : null
                }
              >
                {prodLoading ? (
                  <div className="h-[240px] w-full animate-pulse rounded bg-muted" />
                ) : prod?.lactationCurve?.length ? (
                  <ResponsiveContainer width="100%" height={240}>
                    <AreaChart data={prod.lactationCurve}>
                      <defs>
                        <linearGradient id="woodFillCurve" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={CHART_COLORS[3]} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={CHART_COLORS[3]} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="day" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" unit=" d" />
                      <YAxis fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" unit=" L" />
                      <ChartTooltip
                        content={({ active, payload, label }) => {
                          if (active && payload && payload.length && payload[0]) {
                            return (
                              <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                                <p className="text-sm font-bold text-muted-foreground">Día {label} de lactancia</p>
                                <p className="text-sm font-bold text-info-foreground mt-1">Prod: {formatNumber(payload[0]?.value as number, 1)} L</p>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Area type="monotone" dataKey="liters" stroke={CHART_COLORS[3]} strokeWidth={2.5} fill="url(#woodFillCurve)" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyChart text="Sin ordeños registrados para modelar curva de lactancia" />
                )}
              </Panel>
            </div>

            {/* Leche vendida - Combined chart (amount and liters) */}
            {prod?.milkSeries && prod.milkSeries.length > 0 && (
              <Panel title="Leche vendida por mes (Volumen y facturación)">
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={prod.milkSeries}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" />
                    <YAxis yAxisId="left" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" unit=" L" />
                    <YAxis yAxisId="right" orientation="right" fontSize={12} tickLine={false} className="font-semibold text-muted-foreground" tickFormatter={(v) => `$${formatNumber(v / 1e6, 0)}M`} />
                    <ChartTooltip
                      content={({ active, payload, label }) => {
                        if (active && payload && payload.length && payload[0] && payload[1]) {
                          return (
                            <div className="rounded-xl border border-border bg-card p-2.5 shadow-xl">
                              <p className="text-xs font-bold text-muted-foreground uppercase">{label}</p>
                              <div className="space-y-0.5 mt-1.5">
                                <p className="text-sm font-bold text-info-foreground">Volumen: {formatNumber(payload[0]?.value as number, 0)} L</p>
                                <p className="text-sm font-bold text-success-foreground">Valor: {formatCurrency(payload[1]?.value as number)}</p>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar yAxisId="left" dataKey="liters" fill={CHART_COLORS[3]} radius={[4, 4, 0, 0]} maxBarSize={32} />
                    <Line yAxisId="right" type="monotone" dataKey="amount" stroke={CHART_COLORS[2]} strokeWidth={2.5} dot={{ strokeWidth: 2, r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </Panel>
            )}
          </div>
        )}

        {/* TAB COMPARATIVO DE FINCAS */}
        {activeTab === 'comp' && (
          <Panel
            title="Comparativa y benchmarks del predio"
            action={
              sortedComparison.length > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="font-bold text-sm gap-1 shadow-sm bg-card border-border"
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
              ) : null
            }
          >
            {compLoading ? (
              <div className="space-y-3 py-6">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-10 animate-pulse rounded bg-muted" />
                ))}
              </div>
            ) : sortedComparison.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-bold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 pr-3 cursor-pointer hover:text-foreground" onClick={() => handleSort('name')}>
                        Finca <RenderSortIcon field="name" />
                      </th>
                      <th className="px-3 py-3">Tipo</th>
                      <th className="px-3 py-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('totalAnimals')}>
                        Animales <RenderSortIcon field="totalAnimals" />
                      </th>
                      <th className="px-3 py-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('stockingRate')}>
                        Carga (cab/ha) <RenderSortIcon field="stockingRate" />
                      </th>
                      <th className="px-3 py-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('pregnancyRate')}>
                        Tasa Preñez <RenderSortIcon field="pregnancyRate" />
                      </th>
                      <th className="px-3 py-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('avgDailyGainKg')}>
                        GMD (kg/d) <RenderSortIcon field="avgDailyGainKg" />
                      </th>
                      <th className="px-3 py-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('avgCalvingInterval')}>
                        IEP (días) <RenderSortIcon field="avgCalvingInterval" />
                      </th>
                      <th className="py-3 pl-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleSort('netYtd')}>
                        Utilidad Neta <RenderSortIcon field="netYtd" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedComparison.map((r) => {
                      const animalsPct = Math.min((r.totalAnimals / maxStats.animals) * 100, 100);
                      const loadingPct = Math.min(((r.stockingRate ?? 0) / maxStats.rate) * 100, 100);
                      const gmdPct = Math.min(((r.avgDailyGainKg ?? 0) / maxStats.gmd) * 100, 100);

                      return (
                        <tr key={r.farmId} className="border-b border-border/50 hover:bg-muted/10 last:border-0 transition-colors">
                          <td className="py-3.5 pr-3 font-bold text-foreground">{r.name}</td>
                          <td className="px-3 py-3.5">
                            <span className="text-sm font-semibold px-2 py-0.5 bg-muted rounded-full">
                              {FARM_TYPE_LABELS[r.farmType] ?? r.farmType}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 text-right font-medium">
                            <div>
                              <span>{r.totalAnimals}</span>
                              <div className="w-16 h-1 bg-muted rounded-full ml-auto mt-1 overflow-hidden hidden sm:block">
                                <div className="h-full bg-success" style={{ width: `${animalsPct}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right font-medium">
                            <div>
                              <span>{r.stockingRate != null ? formatNumber(r.stockingRate, 2) : '—'}</span>
                              {r.stockingRate != null && (
                                <div className="w-16 h-1 bg-muted rounded-full ml-auto mt-1 overflow-hidden hidden sm:block">
                                  <div className="h-full bg-info" style={{ width: `${loadingPct}%` }} />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right font-medium text-danger-foreground">
                            {formatNumber(r.pregnancyRate, 1)}%
                          </td>
                          <td className="px-3 py-3.5 text-right font-medium">
                            <div>
                              <span>{r.avgDailyGainKg != null ? `${formatNumber(r.avgDailyGainKg, 3)}` : '—'}</span>
                              {r.avgDailyGainKg != null && (
                                <div className="w-16 h-1 bg-muted rounded-full ml-auto mt-1 overflow-hidden hidden sm:block">
                                  <div className="h-full bg-warning" style={{ width: `${gmdPct}%` }} />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right font-medium text-chart-5">
                            {r.avgCalvingInterval != null ? `${Math.round(r.avgCalvingInterval)} d` : '—'}
                          </td>
                          <td className={cn('py-3.5 pl-3 text-right font-bold', r.netYtd >= 0 ? 'text-success-foreground' : 'text-destructive')}>
                            {formatCurrency(r.netYtd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyChart text="Sin fincas para comparar en el grupo" />
            )}
          </Panel>
        )}

        {/* Las siglas de esta pantalla, en cristiano. */}
        <Glosario
          claves={['gmd', 'iep', 'cargaAnimal', 'tasaPrenez', 'curvaWood', 'utilidadNeta', 'ytd']}
        />
      </div>
    </PageContainer>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-border p-6 text-center">
      <Info className="h-6 w-6 text-muted-foreground mb-1.5" />
      <p className="text-sm font-semibold text-muted-foreground">{text}</p>
    </div>
  );
}
