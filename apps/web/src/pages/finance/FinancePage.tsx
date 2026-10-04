import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { axisProps, gridProps, tooltipProps, CHART_COLORS } from '@/lib/chart';
import {
  Plus,
  ArrowDownRight,
  ArrowUpRight,
  Wallet,
  Trash2,
  Receipt,
} from 'lucide-react';
import {
  useFinancialMovements,
  useMonthlyCashflow,
  useCreateMovement,
  useDeleteMovement,
  type FinancialMovementType,
} from '@/hooks/useFinance';
import { cn, formatCurrency } from '@/lib/utils';
import { useCountry } from '@/hooks/useCountry';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { LoadingCard } from '@/components/ui/loading';
import { useDeferredDelete } from '@/hooks/useDeferredDelete';
import { todayLocalISO } from '@/lib/dates';

const MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const COMMON_CATEGORIES_INCOME = [
  'Venta de animales',
  'Venta de leche',
  'Venta de carne',
  'Otros ingresos',
];
const COMMON_CATEGORIES_EXPENSE = [
  'Concentrado',
  'Medicamentos',
  'Fertilizante',
  'Salarios',
  'Combustible',
  'Servicios',
  'Mantenimiento',
  'Otros gastos',
];

const schema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  category: z.string().min(2, 'Requerido'),
  amount: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Monto > 0'),
  txDate: z.string().min(8),
  description: z.string().optional().or(z.literal('')),
  costCenter: z.string().optional().or(z.literal('')),
  reference: z.string().optional().or(z.literal('')),
});

export function FinancePage() {
  const { profile } = useCountry();
  const [showForm, setShowForm] = useState(false);
  const [year, setYear] = useState(new Date().getFullYear());

  const { data: cashflow } = useMonthlyCashflow(year);
  const { data: movementsData, isLoading } = useFinancialMovements({ limit: 30 });
  const createMutation = useCreateMovement();
  const deleteMutation = useDeleteMovement();
  const confirm = useConfirm();

  // El borrado se pregunta primero y se ejecuta ocho segundos después: hasta
  // entonces la fila solo está escondida y el aviso ofrece Deshacer.
  const deferred = useDeferredDelete({ onCommit: (id) => deleteMutation.mutate(id) });

  const movements = (movementsData?.data ?? []).filter((m) => !deferred.isHidden(m.id));

  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<
    z.infer<typeof schema>
  >({
    resolver: zodResolver(schema),
    defaultValues: { type: 'EXPENSE', txDate: todayLocalISO() },
  });
  const txType = watch('type') as FinancialMovementType;
  const categories =
    txType === 'INCOME' ? COMMON_CATEGORIES_INCOME : COMMON_CATEGORIES_EXPENSE;

  async function handleDelete(m: { id: string; category: string; amount: unknown }) {
    const ok = await confirm({
      title: '¿Borrar este movimiento?',
      description: `${m.category} por ${formatCurrency(Number(m.amount))}. Tendrás ocho segundos para deshacerlo.`,
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (!ok) return;
    deferred.schedule(m.id, `Se borró ${m.category}.`);
  }

  async function handleCreate(values: z.infer<typeof schema>) {
    await createMutation.mutateAsync({
      type: values.type,
      category: values.category,
      amount: values.amount,
      txDate: values.txDate,
      description: values.description || undefined,
      costCenter: values.costCenter || undefined,
      reference: values.reference || undefined,
    });
    reset({ type: 'EXPENSE', txDate: todayLocalISO() });
    setShowForm(false);
    toast.ok('Movimiento registrado.');
  }

  const income = cashflow?.ytdIncome ?? 0;
  const expense = cashflow?.ytdExpense ?? 0;
  const net = cashflow?.ytdNet ?? 0;

  const chartData = (cashflow?.months ?? []).map((m) => ({
    month: MONTHS[m.month - 1],
    Ingresos: m.income,
    Egresos: m.expense,
    Balance: m.balance,
  }));

  return (
    <PageContainer>
      <PageHeader
        icon={Wallet}
        title="Finanzas"
        description="Movimientos de ingresos y egresos. Flujo de caja por mes."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nuevo movimiento
          </Button>
        }
      />

      {showForm && (
        <Card className="ring-2 ring-primary/20">
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-xl font-semibold text-foreground">Nuevo movimiento</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Tipo *">
                <Select {...register('type')}>
                  <option value="INCOME">Ingreso</option>
                  <option value="EXPENSE">Egreso</option>
                </Select>
              </Field>
              <Field label="Categoría *" error={errors.category?.message}>
                <Input
                  {...register('category')}
                  list="categories"
                  placeholder="Selecciona o escribe…"
                />
                <datalist id="categories">
                  {categories.map((c) => <option key={c} value={c} />)}
                </datalist>
              </Field>
              <Field label={`Monto (${profile.currency}) *`} error={errors.amount?.message}>
                <MoneyInput {...register('amount')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Fecha *">
                <Input type="date" {...register('txDate')} />
              </Field>
              <Field label="Centro de costo">
                <Input
                  {...register('costCenter')}
                  placeholder="Finca / lote / potrero"
                />
              </Field>
              <Field label="Referencia">
                <Input
                  {...register('reference')}
                  placeholder="Factura # / comprobante"
                />
              </Field>
            </div>
            <Field label="Descripción">
              <Textarea {...register('description')} rows={2} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando…' : 'Registrar'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Resultado del año: la pregunta de fondo de esta pantalla. */}
        <Card className="flex flex-col border-0 bg-primary p-6 text-primary-foreground">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground/70">
            Resultado neto {year}
          </p>
          <p
            className={cn(
              'mt-4 font-display text-4xl font-semibold leading-none [overflow-wrap:anywhere] sm:text-5xl',
              net < 0 && 'text-brand-accent',
            )}
          >
            {formatCurrency(net)}
          </p>
          {income > 0 && (
            <p className="mt-2 text-base text-primary-foreground/80">
              Margen de {((net / income) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} % sobre lo vendido
            </p>
          )}

          <div className="mt-6 space-y-4 border-t border-primary-foreground/15 pt-5 lg:mt-auto">
            <MoneyBar label="Ingresos" value={income} share={1} tone="ingreso" />
            <MoneyBar label="Egresos" value={expense} share={income > 0 ? expense / income : expense > 0 ? 1 : 0} tone="egreso" />
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Flujo de caja</h2>
              <div className="mt-1 flex gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-success" /> Ingresos
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-danger" /> Egresos
                </span>
              </div>
            </div>
            <Select
              value={year}
              onChange={(e) => setYear(+e.target.value)}
              className="w-auto"
              aria-label="Año"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </Select>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ left: -8, right: 4, top: 5, bottom: 0 }} barGap={2}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="month" {...axisProps} />
                <YAxis
                  {...axisProps}
                  tickFormatter={(v: number) =>
                    v >= 1_000_000 ? `${(v / 1_000_000).toFixed(0)} M` : v >= 1_000 ? `${v / 1_000} k` : String(v)
                  }
                />
                <Tooltip {...tooltipProps} formatter={(v: number) => formatCurrency(v)} />
                <Bar dataKey="Ingresos" fill={CHART_COLORS.ingreso} radius={[5, 5, 0, 0]} maxBarSize={22} />
                <Bar dataKey="Egresos" fill={CHART_COLORS.egreso} radius={[5, 5, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Tabla movimientos */}
      {isLoading ? (
        <LoadingCard label="Cargando los movimientos…" />
      ) : movements.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No hay movimientos registrados todavía."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-baseline justify-between px-5 pb-3 pt-5">
            <h2 className="text-xl font-semibold text-foreground">Últimos movimientos</h2>
            <span className="text-sm text-muted-foreground">{movements.length}</span>
          </div>
          <div className="hidden gap-3 border-y border-border bg-muted/50 px-5 py-3 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground md:grid md:grid-cols-[1fr_2fr_2fr_1fr_1.2fr_auto]">
            <span>Fecha</span>
            <span>Categoría</span>
            <span>Descripción</span>
            <span>Centro</span>
            <span className="text-right">Monto</span>
            <span>Acción</span>
          </div>
          {movements.map((m) => (
            <div
              key={m.id}
              className="fila-tabla gap-3 border-b border-border/60 px-5 py-3 text-sm last:border-0 hover:bg-accent/40 md:grid md:grid-cols-[1fr_2fr_2fr_1fr_1.2fr_auto] md:items-center"
            >
              <span data-col="Fecha" className="text-sm text-muted-foreground">
                {new Date(m.txDate).toLocaleDateString('es-CO')}
              </span>
              <span data-col="Categoría" className="flex min-w-0 items-center gap-2.5 font-semibold text-foreground">
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    m.type === 'INCOME' ? 'bg-success/12 text-success' : 'bg-danger/12 text-danger',
                  )}
                >
                  {m.type === 'INCOME' ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                </span>
                <span className="truncate">{m.category}</span>
              </span>
              <span data-col="Descripción" className="truncate text-sm text-muted-foreground">
                {m.description ?? '—'}
              </span>
              <span data-col="Centro" className="truncate text-sm text-muted-foreground">
                {m.costCenter ?? '—'}
              </span>
              <span
                data-col="Monto"
                className={cn(
                  'text-base font-bold tabular-nums md:text-right',
                  m.type === 'INCOME' ? 'text-success-foreground' : 'text-danger-foreground',
                )}
              >
                {m.type === 'INCOME' ? '+' : '−'}
                {formatCurrency(Number(m.amount))}
              </span>
              <button
                onClick={() => void handleDelete(m)}
                className={cn(
                  iconActionClass,
                  'self-end text-muted-foreground/50 hover:text-destructive md:self-auto',
                )}
                title="Eliminar"
                aria-label={`Eliminar el movimiento ${m.category}`}
              >
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
          ))}
        </Card>
      )}
    </PageContainer>
  );
}

/** Una barra de la tarjeta de resultado, sobre fondo bosque. */
function MoneyBar({
  label,
  value,
  share,
  tone,
}: {
  label: string;
  value: number;
  share: number;
  tone: 'ingreso' | 'egreso';
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-primary-foreground/75">{label}</span>
        <span className="font-bold tabular-nums">{formatCurrency(value)}</span>
      </div>
      <span className="mt-1.5 block h-2 rounded-full bg-primary-foreground/15">
        <span
          className={cn('block h-full rounded-full', tone === 'ingreso' ? 'bg-primary-foreground' : 'bg-brand-accent')}
          style={{ width: `${Math.min(100, share * 100).toFixed(1)}%` }}
        />
      </span>
    </div>
  );
}
