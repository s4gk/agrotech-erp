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
  Legend,
} from 'recharts';
import {
  Plus,
  TrendingUp,
  TrendingDown,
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
import { StatCard } from '@/components/ui/stat-card';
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

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <StatCard
          label="Ingresos del año"
          value={formatCurrency(cashflow?.ytdIncome ?? 0)}
          icon={TrendingUp}
          tone="primary"
        />
        <StatCard
          label="Egresos del año"
          value={formatCurrency(cashflow?.ytdExpense ?? 0)}
          icon={TrendingDown}
          tone="rose"
        />
        <StatCard
          label="Resultado neto"
          value={formatCurrency(cashflow?.ytdNet ?? 0)}
          icon={Wallet}
          tone={(cashflow?.ytdNet ?? 0) >= 0 ? 'primary' : 'amber'}
        />
      </div>

      {/* Gráfica */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">Flujo de caja {year}</h2>
          <Select
            value={year}
            onChange={(e) => setYear(+e.target.value)}
            className="w-auto"
          >
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </Select>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ left: 8, right: 8, top: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
              <YAxis
                stroke="#94a3b8"
                fontSize={12}
                tickFormatter={(v) =>
                  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${v / 1_000}k` : v
                }
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
                formatter={(v: number) => formatCurrency(v)}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Ingresos" fill="#16a34a" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Egresos" fill="#dc2626" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Nuevo movimiento</h2>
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
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[1fr_2fr_2fr_1fr_1fr_auto]">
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
              className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[1fr_2fr_2fr_1fr_1fr_auto] md:items-center"
            >
              <span data-col="Fecha" className="text-sm text-muted-foreground">
                {new Date(m.txDate).toLocaleDateString('es-CO')}
              </span>
              <span data-col="Categoría" className="truncate font-medium text-foreground">
                {m.category}
              </span>
              <span data-col="Descripción" className="truncate text-sm text-muted-foreground">
                {m.description ?? '—'}
              </span>
              <span data-col="Centro" className="truncate text-sm text-muted-foreground">
                {m.costCenter ?? '—'}
              </span>
              <span
                data-col="Monto"
                className={`font-bold md:text-right ${
                  m.type === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
                }`}
              >
                {m.type === 'INCOME' ? '+' : '-'}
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
