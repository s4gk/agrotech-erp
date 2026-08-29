import { Suspense, lazy, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileBarChart,
  Download,
  TrendingUp,
  TrendingDown,
  Percent,
  Wallet,
  Package,
  FileSpreadsheet,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  BarChart3,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import { useSupplies } from '@/hooks/useSupplies';
import {
  useIncomeStatement,
  useKardex,
  useTaxSummary,
  downloadReport,
  type IncomeStatementLine,
  type TaxGroup,
} from '@/hooks/useReports';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Glosario, HelpTip } from '@/components/ui/help-tip';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { todayLocalISO } from '@/lib/dates';

type Tab = 'income' | 'tax' | 'kardex' | 'hato';

/**
 * "Cómo va el hato" (antes "Inteligencia de negocio") vive aquí como una
 * pestaña más: era una pantalla suelta en el menú que nadie relacionaba con
 * los reportes, y son lo mismo visto de dos maneras. Se carga aparte porque
 * arrastra recharts.
 */
const AnalyticsPage = lazy(() =>
  import('@/pages/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);

/** Primer día del mes, N meses atrás. */
function monthsAgoISO(n: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  return d.toISOString().slice(0, 10);
}

function VariationBadge({ line }: { line: IncomeStatementLine }) {
  if (line.priorAmount === 0) return <Badge variant="info">nuevo</Badge>;
  if (line.variation === 0) return <span className="text-sm text-muted-foreground">=</span>;
  const up = line.variation > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-sm font-medium',
        up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      )}
    >
      <Icon className="h-3 w-3" />
      {line.variationPercent != null ? `${Math.abs(line.variationPercent)}%` : '—'}
    </span>
  );
}

/** Botones Excel/PDF que comparten destino y parámetros. */
function DownloadPair({
  path,
  params,
  base,
}: {
  path: string;
  params: Record<string, string | undefined>;
  base: string;
}) {
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  async function go(format: 'xlsx' | 'pdf') {
    setBusy(format);
    try {
      await downloadReport(path, { ...params, format }, `${base}.${format}`);
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => go('xlsx')}>
        {busy === 'xlsx' ? <Download className="h-3.5 w-3.5 animate-pulse" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
        Excel
      </Button>
      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => go('pdf')}>
        {busy === 'pdf' ? <Download className="h-3.5 w-3.5 animate-pulse" /> : <FileText className="h-3.5 w-3.5" />}
        PDF
      </Button>
    </div>
  );
}

export function ReportsPage() {
  const { currentOrganizationId } = useAuthStore();
  // La pestaña vive en la URL para poder enlazar directo a "cómo va el hato".
  const [params, setParams] = useSearchParams();
  const tab: Tab = (['income', 'tax', 'kardex', 'hato'] as const).includes(
    params.get('ver') as Tab,
  )
    ? (params.get('ver') as Tab)
    : 'income';
  const setTab = (next: Tab) => setParams(next === 'income' ? {} : { ver: next }, { replace: true });
  const [from, setFrom] = useState(monthsAgoISO(5));
  const [to, setTo] = useState(todayLocalISO());
  const [farmFilter, setFarmFilter] = useState('');

  const { data: farms = [] } = useFarms(currentOrganizationId);
  const farmId = farmFilter || undefined;
  const { data: statement, isLoading } = useIncomeStatement({ from, to, farmId });

  const { data: taxes } = useTaxSummary({ from, to, farmId });
  const { data: supplies = [] } = useSupplies();
  const [supplyId, setSupplyId] = useState('');
  const { data: kardex } = useKardex(tab === 'kardex' && supplyId ? supplyId : null, { from, to });

  return (
    <PageContainer>
      <PageHeader
        icon={FileBarChart}
        title="Reportes"
        description="Estado de resultados, IVA, kardex y cómo va el hato. Todo descargable en Excel y PDF."
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5">
          {(
            [
              ['income', 'Estado de resultados'],
              ['tax', 'IVA'],
              ['kardex', 'Kardex'],
              ['hato', 'Cómo va el hato'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setTab(val)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                tab === val
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {tab !== 'hato' && (
          <>
            <Field label="Desde">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </>
        )}
        {tab === 'hato' ? null : tab !== 'kardex' ? (
          <Field label="Finca">
            <Select value={farmFilter} onChange={(e) => setFarmFilter(e.target.value)}>
              <option value="">Todas</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Insumo">
            <Select value={supplyId} onChange={(e) => setSupplyId(e.target.value)}>
              <option value="">Selecciona un insumo…</option>
              {supplies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {tab === 'hato' && (
        <Suspense
          fallback={
            <Card className="p-6 text-center text-base text-muted-foreground">
              <BarChart3 className="mx-auto mb-2 h-6 w-6 animate-pulse" />
              Cargando los números del hato…
            </Card>
          }
        >
          <AnalyticsPage embedded />
        </Suspense>
      )}

      {tab === 'income' && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
            <StatCard
              label="Ingresos"
              value={statement ? formatCurrency(statement.income.total) : '—'}
              hint={statement ? `antes ${formatCurrency(statement.income.priorTotal)}` : undefined}
              icon={TrendingUp}
              tone="primary"
            />
            <StatCard
              label="Egresos"
              value={statement ? formatCurrency(statement.expense.total) : '—'}
              hint={statement ? `antes ${formatCurrency(statement.expense.priorTotal)}` : undefined}
              icon={TrendingDown}
              tone="rose"
            />
            <StatCard
              label={<span className="inline-flex items-center gap-0.5">Utilidad<HelpTip term="utilidadNeta" /></span>}
              value={statement ? formatCurrency(statement.profit) : '—'}
              hint={statement ? `antes ${formatCurrency(statement.priorProfit)}` : undefined}
              icon={Wallet}
              tone={(statement?.profit ?? 0) >= 0 ? 'primary' : 'rose'}
            />
            <StatCard
              label={<span className="inline-flex items-center gap-0.5">Margen neto<HelpTip term="margenNeto" /></span>}
              value={statement?.marginPercent != null ? `${statement.marginPercent}%` : '—'}
              hint={
                statement?.priorMarginPercent != null
                  ? `antes ${statement.priorMarginPercent}%`
                  : undefined
              }
              icon={Percent}
              tone="blue"
            />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Estado de resultados</h2>
                {statement && (
                  <p className="text-sm text-muted-foreground">
                    {statement.period.from} → {statement.period.to} · comparado con{' '}
                    {statement.comparedTo.from} → {statement.comparedTo.to}
                  </p>
                )}
              </div>
              <DownloadPair
                path="/reports/income-statement/export"
                params={{ from, to, farmId }}
                base="estado-resultados"
              />
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Calculando…</div>
            ) : !statement || (statement.income.lines.length === 0 && statement.expense.lines.length === 0) ? (
              <EmptyState
                icon={FileBarChart}
                title="Sin movimientos en el periodo"
                description="Amplía el rango de fechas o registra ventas y compras."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Categoría</th>
                      <th className="px-4 py-3 text-right font-medium">Periodo anterior</th>
                      <th className="px-4 py-3 text-right font-medium">Periodo</th>
                      <th className="px-4 py-3 text-right font-medium">Variación</th>
                      <th className="px-4 py-3 text-right font-medium">% del total</th>
                    </tr>
                  </thead>
                  {(
                    [
                      ['INGRESOS', statement.income, 'text-emerald-600 dark:text-emerald-400'],
                      ['EGRESOS', statement.expense, 'text-rose-600 dark:text-rose-400'],
                    ] as const
                  ).map(([label, group, tone]) => (
                    <tbody key={label}>
                      <tr className="bg-muted/40">
                        <td colSpan={5} className={cn('px-4 py-2 text-sm font-semibold', tone)}>
                          {label}
                        </td>
                      </tr>
                      {group.lines.map((l) => (
                        <tr key={l.category} className="border-b border-border/50">
                          <td className="px-4 py-2.5 text-foreground">
                            {l.category}
                            <span className="ml-2 text-sm text-muted-foreground">
                              {l.count} mov.
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                            {formatCurrency(l.priorAmount)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                            {formatCurrency(l.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <VariationBadge line={l} />
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                            {l.sharePercent}%
                          </td>
                        </tr>
                      ))}
                      <tr className="border-b border-border font-semibold">
                        <td className="px-4 py-2.5 text-foreground">Total {label.toLowerCase()}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {formatCurrency(group.priorTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                          {formatCurrency(group.total)}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tbody>
                  ))}
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/30">
                      <td className="px-4 py-3 font-bold text-foreground">Utilidad del periodo</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-muted-foreground">
                        {formatCurrency(statement.priorProfit)}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3 text-right text-base font-bold tabular-nums',
                          statement.profit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        {formatCurrency(statement.profit)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        {formatCurrency(statement.profitVariation)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {statement.marginPercent != null ? `${statement.marginPercent}%` : '—'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                  Agrega los movimientos financieros por categoría. No sustituye la contabilidad
                  formal: aún no hay plan de cuentas ni partida doble.
                </p>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'tax' && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
            <StatCard
              label="IVA generado"
              value={taxes ? formatCurrency(taxes.generated.tax) : '—'}
              hint={taxes ? `${taxes.generated.documentCount} ventas` : undefined}
              icon={TrendingUp}
              tone="primary"
            />
            <StatCard
              label="IVA descontable"
              value={taxes ? formatCurrency(taxes.deductible.tax) : '—'}
              hint={taxes ? `${taxes.deductible.documentCount} compras` : undefined}
              icon={TrendingDown}
              tone="violet"
            />
            <StatCard
              label={taxes?.balanceLabel ?? 'Saldo'}
              value={taxes ? formatCurrency(Math.abs(taxes.balance)) : '—'}
              hint="Generado − descontable"
              icon={Percent}
              tone={(taxes?.balance ?? 0) >= 0 ? 'amber' : 'primary'}
            />
            <StatCard
              label="Base gravada"
              value={taxes ? formatCurrency(taxes.generated.base) : '—'}
              hint="Ventas del periodo"
              icon={Wallet}
              tone="blue"
            />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Resumen de IVA</h2>
                {taxes && (
                  <p className="text-sm text-muted-foreground">
                    {taxes.period.from} → {taxes.period.to} · desglosado por tarifa
                  </p>
                )}
              </div>
              <DownloadPair
                path="/reports/tax-summary/export"
                params={{ from, to, farmId }}
                base="resumen-iva"
              />
            </div>

            {!taxes ||
            (taxes.generated.lines.length === 0 && taxes.deductible.lines.length === 0) ? (
              <EmptyState
                icon={Percent}
                title="Sin documentos en el periodo"
                description="Registra ventas o compras para ver el IVA del periodo."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Tarifa</th>
                      <th className="px-4 py-3 text-right font-medium">Documentos</th>
                      <th className="px-4 py-3 text-right font-medium">Base gravable</th>
                      <th className="px-4 py-3 text-right font-medium">IVA</th>
                      <th className="px-4 py-3 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  {(
                    [
                      ['IVA GENERADO — VENTAS', taxes.generated, 'text-emerald-600 dark:text-emerald-400'],
                      ['IVA DESCONTABLE — COMPRAS CONFIRMADAS', taxes.deductible, 'text-violet-600 dark:text-violet-400'],
                    ] as Array<[string, TaxGroup, string]>
                  ).map(([label, group, tone]) => (
                    <tbody key={label}>
                      <tr className="bg-muted/40">
                        <td colSpan={5} className={cn('px-4 py-2 text-sm font-semibold', tone)}>
                          {label}
                        </td>
                      </tr>
                      {group.lines.length === 0 ? (
                        <tr className="border-b border-border/50">
                          <td colSpan={5} className="px-4 py-2.5 text-sm text-muted-foreground">
                            Sin documentos
                          </td>
                        </tr>
                      ) : (
                        group.lines.map((l) => (
                          <tr key={l.taxRate} className="border-b border-border/50">
                            <td className="px-4 py-2.5">
                              <Badge variant={l.taxRate === 0 ? 'neutral' : 'info'}>
                                {l.taxRate}%
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                              {l.documentCount}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                              {formatCurrency(l.base)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                              {formatCurrency(l.tax)}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                              {formatCurrency(l.total)}
                            </td>
                          </tr>
                        ))
                      )}
                      <tr className="border-b border-border font-semibold">
                        <td className="px-4 py-2.5 text-foreground">Total</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {group.documentCount}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                          {formatCurrency(group.base)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                          {formatCurrency(group.tax)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {formatCurrency(group.total)}
                        </td>
                      </tr>
                    </tbody>
                  ))}
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/30">
                      <td colSpan={3} className="px-4 py-3 font-bold text-foreground">
                        {taxes.balanceLabel}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3 text-right text-base font-bold tabular-nums',
                          taxes.balance >= 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400',
                        )}
                      >
                        {formatCurrency(Math.abs(taxes.balance))}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
                <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                  Ordena la información por tarifa; no liquida el impuesto. No contempla
                  retenciones, prorrateo de IVA común a operaciones gravadas y excluidas, ni
                  ajustes por devoluciones. Solo entran compras confirmadas.
                </p>
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'kardex' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {kardex ? `Kardex — ${kardex.supply.name}` : 'Kardex de inventario'}
              </h2>
              {kardex && (
                <p className="text-sm text-muted-foreground">
                  Saldo inicial {kardex.openingBalance} · entradas {kardex.totalIn} · salidas{' '}
                  {kardex.totalOut} · final{' '}
                  <strong className="text-foreground">
                    {kardex.closingBalance} {kardex.supply.unit}
                  </strong>
                </p>
              )}
            </div>
            {supplyId && (
              <DownloadPair
                path={`/reports/kardex/${supplyId}/export`}
                params={{ from, to }}
                base="kardex"
              />
            )}
          </div>

          {!supplyId ? (
            <EmptyState
              icon={Package}
              title="Selecciona un insumo"
              description="El kardex muestra cada entrada y salida con su saldo corrido."
            />
          ) : !kardex || kardex.rows.length === 0 ? (
            <EmptyState
              icon={Package}
              title="Sin movimientos en el periodo"
              description="Este insumo no registró entradas ni salidas en el rango seleccionado."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Fecha</th>
                    <th className="px-4 py-3 font-medium">Concepto</th>
                    <th className="px-4 py-3 font-medium">Referencia</th>
                    <th className="px-4 py-3 text-right font-medium">Entrada</th>
                    <th className="px-4 py-3 text-right font-medium">Salida</th>
                    <th className="px-4 py-3 text-right font-medium">Costo unit.</th>
                    <th className="px-4 py-3 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/50 bg-muted/30">
                    <td colSpan={6} className="px-4 py-2 text-sm font-medium text-muted-foreground">
                      Saldo inicial
                    </td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                      {kardex.openingBalance}
                    </td>
                  </tr>
                  {kardex.rows.map((r) => (
                    <tr key={r.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2.5 text-muted-foreground">{r.txDate.slice(0, 10)}</td>
                      <td className="px-4 py-2.5 text-foreground">{r.reason ?? '—'}</td>
                      <td className="px-4 py-2.5 text-sm text-muted-foreground">
                        {r.reference ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                        {r.quantityIn > 0 ? r.quantityIn : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {r.quantityOut > 0 ? r.quantityOut : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {r.unitPrice != null ? formatCurrency(r.unitPrice) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                        {r.balance}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                    <td colSpan={3} className="px-4 py-3 text-foreground">
                      Saldo final
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {kardex.totalIn}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {kardex.totalOut}
                    </td>
                    <td />
                    <td className="px-4 py-3 text-right tabular-nums text-foreground">
                      {kardex.closingBalance} {kardex.supply.unit}
                    </td>
                  </tr>
                </tfoot>
              </table>
              <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                Cada línea se valoriza al precio de su propio movimiento. Aún no hay costeo promedio
                ponderado ni PEPS.
              </p>
            </div>
          )}
        </Card>
      )}

      {/* La pestaña "Cómo va el hato" trae su propio glosario (el de
          AnalyticsPage); repetirlo aquí dejaría dos listas seguidas. */}
      {tab !== 'hato' && <Glosario claves={['utilidadNeta', 'margenNeto', 'ytd']} />}
    </PageContainer>
  );
}
