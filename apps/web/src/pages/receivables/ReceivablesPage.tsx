import { useMemo, useState } from 'react';
import {
  Wallet,
  AlertTriangle,
  TrendingDown,
  Scale,
  HandCoins,
  X,
  ArrowRight,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import {
  useAging,
  useReceivablesSummary,
  useStatement,
  useCreatePayment,
  type AgingBucket,
  type PaymentDirection,
} from '@/hooks/useReceivables';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Loading } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';

/** Los cinco tramos, en el orden en que los lee un contador. */
const BUCKETS = [
  { key: 'current', label: 'Corriente', hint: 'Sin vencer' },
  { key: 'd1_30', label: '1–30', hint: 'días de mora' },
  { key: 'd31_60', label: '31–60', hint: 'días de mora' },
  { key: 'd61_90', label: '61–90', hint: 'días de mora' },
  { key: 'd90Plus', label: '+90', hint: 'días de mora' },
] as const;

/** El color comunica el riesgo: cuanto más vieja la deuda, más caliente. */
function toneForDays(days: number): 'success' | 'info' | 'warning' | 'danger' {
  if (days <= 0) return 'success';
  if (days <= 30) return 'info';
  if (days <= 90) return 'warning';
  return 'danger';
}

function severityBar(b: AgingBucket) {
  const segments = [
    { v: b.current, cls: 'bg-emerald-500' },
    { v: b.d1_30, cls: 'bg-blue-500' },
    { v: b.d31_60, cls: 'bg-amber-500' },
    { v: b.d61_90, cls: 'bg-orange-500' },
    { v: b.d90Plus, cls: 'bg-rose-500' },
  ].filter((s) => s.v > 0);
  const total = segments.reduce((a, s) => a + s.v, 0) || 1;
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      {segments.map((s, i) => (
        <div key={i} className={cn('h-full', s.cls)} style={{ width: `${(s.v / total) * 100}%` }} />
      ))}
    </div>
  );
}

export function ReceivablesPage() {
  const { currentOrganizationId } = useAuthStore();
  const [direction, setDirection] = useState<PaymentDirection>('INBOUND');
  const [farmFilter, setFarmFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const { data: farms = [] } = useFarms(currentOrganizationId);
  const farmId = farmFilter || undefined;
  const { data: summary } = useReceivablesSummary(farmId);
  const { data: aging, isLoading } = useAging(direction, farmId);

  const isInbound = direction === 'INBOUND';
  const totals = aging?.totals;

  return (
    <PageContainer>
      <PageHeader
        icon={Wallet}
        title="Cartera"
        description="Cuentas por cobrar y por pagar, con antigüedad de saldos y registro de abonos."
      />

      {/* KPIs — la foto del capital de trabajo */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <StatCard
          label="Por cobrar"
          value={summary ? formatCurrency(summary.receivable.total) : '—'}
          hint={summary ? `${summary.receivable.counterpartyCount} clientes con saldo` : undefined}
          icon={HandCoins}
          tone="primary"
        />
        <StatCard
          label="Vencido"
          value={summary ? formatCurrency(summary.receivable.overdue) : '—'}
          hint={summary ? `${summary.receivable.overduePercent}% de la cartera` : undefined}
          icon={AlertTriangle}
          tone={(summary?.receivable.overduePercent ?? 0) > 25 ? 'rose' : 'amber'}
        />
        <StatCard
          label="Por pagar"
          value={summary ? formatCurrency(summary.payable.total) : '—'}
          hint={summary ? `${summary.payable.counterpartyCount} proveedores` : undefined}
          icon={TrendingDown}
          tone="violet"
        />
        <StatCard
          label="Capital de trabajo"
          value={summary ? formatCurrency(summary.workingCapital) : '—'}
          hint="Por cobrar − por pagar"
          icon={Scale}
          tone={(summary?.workingCapital ?? 0) >= 0 ? 'blue' : 'rose'}
        />
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5">
          {(
            [
              ['INBOUND', 'Por cobrar'],
              ['OUTBOUND', 'Por pagar'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => {
                setDirection(val);
                setSelected(null);
              }}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                direction === val
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Select
          value={farmFilter}
          onChange={(e) => setFarmFilter(e.target.value)}
          className="max-w-[240px]"
        >
          <option value="">Todas las fincas</option>
          {farms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </Select>
        {aging && (
          <span className="text-sm text-muted-foreground">Corte: {aging.asOf}</span>
        )}
      </div>

      {/* Totales por tramo */}
      {totals && totals.total > 0 && (
        <Card className="p-5">
          <h2 className="text-base font-semibold mb-4 text-foreground">
            Antigüedad de saldos — {isInbound ? 'clientes' : 'proveedores'}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {BUCKETS.map((b) => {
              const value = totals[b.key];
              const pct = totals.total > 0 ? (value / totals.total) * 100 : 0;
              return (
                <div key={b.key} className="rounded-lg border border-border p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {b.label}
                  </p>
                  {/* Nueve dígitos en pesos no caben a 18 px en media pantalla
                      de 360 px: se salían de la casilla. */}
                  <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground [overflow-wrap:anywhere]">
                    {formatCurrency(value)}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {pct.toFixed(0)}% · {b.hint}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Detalle por tercero */}
      <Card>
        <div className="overflow-x-auto">
          {isLoading ? (
            <Loading label="Cargando la cartera…" className="p-8" />
          ) : !aging || aging.buckets.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title={isInbound ? 'Sin cartera pendiente' : 'Sin cuentas por pagar'}
              description={
                isInbound
                  ? 'Ningún cliente tiene saldo abierto. Las ventas de contado no generan cartera.'
                  : 'No hay facturas de proveedor pendientes de pago.'
              }
            />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3 font-medium">{isInbound ? 'Cliente' : 'Proveedor'}</th>
                  <th className="px-4 py-3 text-right font-medium">Corriente</th>
                  <th className="px-4 py-3 text-right font-medium">1–30</th>
                  <th className="px-4 py-3 text-right font-medium">31–60</th>
                  <th className="px-4 py-3 text-right font-medium">61–90</th>
                  <th className="px-4 py-3 text-right font-medium">+90</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {aging.buckets.map((b) => (
                  <tr
                    key={b.counterpartyId ?? b.legalName}
                    className="border-b border-border/50 last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-foreground">{b.legalName}</span>
                          {b.daysOverdue > 0 && (
                            <Badge variant={toneForDays(b.daysOverdue)}>
                              {b.daysOverdue}d de mora
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">
                            {b.docCount} {b.docCount === 1 ? 'documento' : 'documentos'}
                          </span>
                          <div className="w-24">{severityBar(b)}</div>
                        </div>
                      </div>
                    </td>
                    {(['current', 'd1_30', 'd31_60', 'd61_90', 'd90Plus'] as const).map((k) => (
                      <td
                        key={k}
                        className={cn(
                          'px-4 py-3 text-right tabular-nums',
                          b[k] > 0 ? 'text-foreground' : 'text-muted-foreground/40',
                        )}
                      >
                        {b[k] > 0 ? formatCurrency(b[k]) : '—'}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                      {formatCurrency(b.total)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.counterpartyId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelected(b.counterpartyId)}
                        >
                          Ver
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                  <td className="px-4 py-3 text-foreground">Total</td>
                  {(['current', 'd1_30', 'd31_60', 'd61_90', 'd90Plus'] as const).map((k) => (
                    <td key={k} className="px-4 py-3 text-right tabular-nums text-foreground">
                      {formatCurrency(aging.totals[k])}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right tabular-nums text-foreground">
                    {formatCurrency(aging.totals.total)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </Card>

      {selected && (
        <StatementPanel
          counterpartyId={selected}
          direction={direction}
          farmId={farmId}
          onClose={() => setSelected(null)}
        />
      )}
    </PageContainer>
  );
}

// ─── Estado de cuenta + registro de abono ────────────────────────────────────

function StatementPanel({
  counterpartyId,
  direction,
  farmId,
  onClose,
}: {
  counterpartyId: string;
  direction: PaymentDirection;
  farmId?: string;
  onClose: () => void;
}) {
  const { data: statement, isLoading } = useStatement(counterpartyId);
  const createPayment = useCreatePayment();
  const isInbound = direction === 'INBOUND';

  const [amount, setAmount] = useState('');
  const [paidAt, setPaidAt] = useState(todayLocalISO());
  const [method, setMethod] = useState('TRANSFER');
  const [reference, setReference] = useState('');

  const docs = useMemo(
    () => (isInbound ? (statement?.openSales ?? []) : (statement?.openPurchases ?? [])),
    [statement, isInbound],
  );
  const openBalance = isInbound ? (statement?.receivable ?? 0) : (statement?.payable ?? 0);

  /** Previsualiza el reparto FIFO que hará el servidor, para que no sea una caja negra. */
  const preview = useMemo(() => {
    let left = Number(amount) || 0;
    return docs.map((d) => {
      const take = Math.min(left, d.balance);
      left = Math.max(0, left - take);
      return { id: d.id, applied: take };
    });
  }, [amount, docs]);
  const unallocated = Math.max(0, (Number(amount) || 0) - preview.reduce((a, p) => a + p.applied, 0));

  async function submit() {
    const value = Number(amount);
    if (!value || value <= 0) return;
    await createPayment.mutateAsync({
      counterpartyId,
      direction,
      amount: value,
      paidAt,
      farmId,
      method: method as 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD' | 'OTHER',
      reference: reference || undefined,
    });
    setAmount('');
    setReference('');
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {isLoading ? 'Cargando…' : statement?.counterparty.legalName}
          </h2>
          {statement && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              {statement.counterparty.taxId ?? 'Sin NIT'} · plazo{' '}
              {statement.counterparty.paymentTermDays} días
              {statement.counterparty.creditLimit != null && (
                <>
                  {' · cupo '}
                  {formatCurrency(statement.counterparty.creditLimit)}
                </>
              )}
            </p>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cerrar el estado de cuenta">
          <X className="h-5 w-5" />
        </Button>
      </div>

      {statement?.creditExceeded && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-400">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Cupo de crédito excedido en{' '}
          {formatCurrency(Math.abs(statement.creditAvailable ?? 0))}. Las nuevas ventas a crédito
          quedarán bloqueadas.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* Documentos abiertos */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Documento</th>
                <th className="py-2 pr-4 font-medium">Vence</th>
                <th className="py-2 pr-4 text-right font-medium">Total</th>
                <th className="py-2 pr-4 text-right font-medium">Abonado</th>
                <th className="py-2 pr-4 text-right font-medium">Saldo</th>
                {Number(amount) > 0 && (
                  <th className="py-2 text-right font-medium text-primary">Se aplica</th>
                )}
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => {
                const applied = preview.find((p) => p.id === d.id)?.applied ?? 0;
                const overdue = d.dueDate ? new Date(d.dueDate) < new Date() : false;
                return (
                  <tr key={d.id} className="border-b border-border/50 last:border-0">
                    <td className="py-2 pr-4">
                      <span className="font-medium text-foreground">
                        {d.invoiceNumber ?? d.id.slice(0, 8)}
                      </span>
                      {d.paymentStatus === 'PARTIAL' && (
                        <Badge variant="info" className="ml-2">
                          parcial
                        </Badge>
                      )}
                    </td>
                    <td className="py-2 pr-4">
                      <span className={cn('text-sm', overdue ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>
                        {d.dueDate ? String(d.dueDate).slice(0, 10) : 'contado'}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">
                      {formatCurrency(Number(d.totalAmount))}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">
                      {formatCurrency(Number(d.paidAmount))}
                    </td>
                    <td className="py-2 pr-4 text-right font-medium tabular-nums text-foreground">
                      {formatCurrency(d.balance)}
                    </td>
                    {Number(amount) > 0 && (
                      <td
                        className={cn(
                          'py-2 text-right tabular-nums',
                          applied > 0 ? 'font-semibold text-primary' : 'text-muted-foreground/40',
                        )}
                      >
                        {applied > 0 ? formatCurrency(applied) : '—'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border font-semibold">
                <td className="py-2 pr-4 text-foreground" colSpan={4}>
                  Saldo abierto
                </td>
                <td className="py-2 pr-4 text-right tabular-nums text-foreground">
                  {formatCurrency(openBalance)}
                </td>
                {Number(amount) > 0 && <td />}
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Registrar abono */}
        <div className="rounded-lg border border-border p-4">
          <h3 className="text-base font-semibold mb-3 text-foreground">
            {isInbound ? 'Registrar abono' : 'Registrar pago'}
          </h3>
          <div className="space-y-3">
            <Field label="Monto *">
              <MoneyInput
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label="Fecha *">
              <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </Field>
            <Field label="Medio">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="TRANSFER">Transferencia</option>
                <option value="CASH">Efectivo</option>
                <option value="CHECK">Cheque</option>
                <option value="CARD">Tarjeta</option>
                <option value="OTHER">Otro</option>
              </Select>
            </Field>
            <Field label="Referencia">
              <Input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Nº de transferencia"
              />
            </Field>

            {Number(amount) > 0 && (
              <p className="text-sm text-muted-foreground">
                Se aplicará a los documentos más antiguos primero.
                {unallocated > 0 && (
                  <>
                    {' '}
                    <span className="font-medium text-amber-600 dark:text-amber-400">
                      {formatCurrency(unallocated)} quedará como saldo a favor.
                    </span>
                  </>
                )}
              </p>
            )}

            {createPayment.isError && (
              <p className="text-sm text-rose-600 dark:text-rose-400">
                No se pudo registrar el abono. Revisa el monto.
              </p>
            )}

            <Button
              className="w-full"
              onClick={submit}
              disabled={!Number(amount) || createPayment.isPending}
            >
              {createPayment.isPending ? 'Registrando…' : 'Registrar'}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
