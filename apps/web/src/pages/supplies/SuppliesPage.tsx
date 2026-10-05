import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Package,
  Plus,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  X,
  PackageX,
  PackageCheck,
} from 'lucide-react';
import {
  useSupplies,
  useSuppliesSummary,
  useCreateSupply,
  useAddSupplyTransaction,
  type Supply,
  type SupplyCategory,
} from '@/hooks/useSupplies';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { LoadingCard } from '@/components/ui/loading';
import { parseLocalDate, todayLocalISO } from '@/lib/dates';

const CATEGORY_LABELS: Record<SupplyCategory, string> = {
  MEDICATION: 'Medicamento',
  FEED: 'Alimento',
  MINERAL_SALT: 'Sal mineral',
  FERTILIZER: 'Fertilizante',
  SEED: 'Semilla',
  CONSUMABLE: 'Consumible',
  OTHER: 'Otro',
};

const CATEGORY_VARIANTS: Record<
  SupplyCategory,
  'default' | 'neutral' | 'success' | 'warning' | 'danger' | 'info'
> = {
  MEDICATION: 'danger',
  FEED: 'warning',
  MINERAL_SALT: 'info',
  FERTILIZER: 'warning',
  SEED: 'success',
  CONSUMABLE: 'info',
  OTHER: 'neutral',
};

const createSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(120),
  category: z.enum([
    'MEDICATION',
    'FEED',
    'MINERAL_SALT',
    'FERTILIZER',
    'SEED',
    'CONSUMABLE',
    'OTHER',
  ]),
  unit: z.string().min(1).max(20),
  currentStock: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? 0 : Number(v))),
  minStock: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? 0 : Number(v))),
  unitPrice: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  expiresAt: z.string().optional().or(z.literal('')),
  supplierLot: z.string().optional().or(z.literal('')),
});

const txSchema = z.object({
  supplyId: z.string().uuid(),
  type: z.enum(['IN', 'OUT']),
  quantity: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Debe ser > 0'),
  unitPrice: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  reason: z.string().optional().or(z.literal('')),
  reference: z.string().optional().or(z.literal('')),
  txDate: z.string().min(8),
});

export function SuppliesPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [txTarget, setTxTarget] = useState<{ supply: Supply; type: 'IN' | 'OUT' } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<SupplyCategory | ''>('');

  const { data: supplies = [], isLoading } = useSupplies({
    category: categoryFilter || undefined,
  });
  const { data: summary } = useSuppliesSummary();
  const createMutation = useCreateSupply();
  const txMutation = useAddSupplyTransaction();

  const createForm = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { category: 'MEDICATION', unit: 'UN', currentStock: 0, minStock: 0 },
  });
  const txForm = useForm<z.infer<typeof txSchema>>({
    resolver: zodResolver(txSchema),
    defaultValues: { txDate: todayLocalISO() },
  });

  async function handleCreate(values: z.infer<typeof createSchema>) {
    await createMutation.mutateAsync({
      name: values.name,
      category: values.category,
      unit: values.unit,
      currentStock: values.currentStock,
      minStock: values.minStock,
      unitPrice: typeof values.unitPrice === 'number' ? values.unitPrice : undefined,
      expiresAt: values.expiresAt || undefined,
      supplierLot: values.supplierLot || undefined,
    });
    createForm.reset({ category: 'MEDICATION', unit: 'UN', currentStock: 0, minStock: 0 });
    setShowCreate(false);
  }

  async function handleTx(values: z.infer<typeof txSchema>) {
    await txMutation.mutateAsync({
      supplyId: values.supplyId,
      type: values.type,
      quantity: values.quantity,
      unitPrice: typeof values.unitPrice === 'number' ? values.unitPrice : undefined,
      reason: values.reason || undefined,
      reference: values.reference || undefined,
      txDate: values.txDate,
    });
    txForm.reset({ txDate: todayLocalISO() });
    setTxTarget(null);
  }

  return (
    <PageContainer>
      <PageHeader
        icon={Package}
        title="Insumos"
        description="Inventario de medicamentos, alimentos, fertilizantes y consumibles."
        actions={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nuevo insumo
          </Button>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <StatCard label="Total insumos" value={summary?.totalSupplies ?? 0} icon={Package} tone="slate" />
        <StatCard label="Stock bajo" value={summary?.lowStockCount ?? 0} icon={PackageX} tone="rose" />
        <StatCard label="Próximos a vencer" value={summary?.expiringSoonCount ?? 0} icon={AlertTriangle} tone="amber" />
        <StatCard
          label="Valor inventario"
          value={formatCurrency(summary?.totalValue ?? 0)}
          icon={PackageCheck}
          tone="primary"
        />
      </div>

      {summary && summary.lowStock.length > 0 && (
        <Card className="flex items-start gap-3 border-destructive/20 bg-destructive/10 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <div className="text-sm text-destructive">
            <p className="mb-1 font-semibold">Insumos por debajo del stock mínimo</p>
            <ul className="space-y-0.5">
              {summary.lowStock.map((s) => (
                <li key={s.id}>
                  <strong>{s.name}</strong>: {s.currentStock} {s.unit} (mínimo: {s.minStock} {s.unit}).
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap gap-2">
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as SupplyCategory)}
          className="max-w-[200px]"
        >
          <option value="">Todas las categorías</option>
          {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </div>

      {/* Form crear */}
      {showCreate && (
        <Card>
          <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Nuevo insumo</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Nombre *" error={createForm.formState.errors.name?.message} className="col-span-2">
                <Input {...createForm.register('name')} />
              </Field>
              <Field label="Categoría *">
                <Select {...createForm.register('category')}>
                  {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Field label="Unidad *">
                <Input {...createForm.register('unit')} placeholder="ml, kg, bulto" />
              </Field>
              <Field label="Stock inicial">
                <Input type="number" step="0.001" {...createForm.register('currentStock')} />
              </Field>
              <Field label="Stock mínimo">
                <Input type="number" step="0.001" {...createForm.register('minStock')} />
              </Field>
              <Field label="Precio unitario">
                <MoneyInput {...createForm.register('unitPrice')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Vence">
                <Input type="date" {...createForm.register('expiresAt')} />
              </Field>
              <Field label="Lote del empaque">
                <Input {...createForm.register('supplierLot')} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando…' : 'Crear insumo'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Tabla de insumos */}
      {isLoading ? (
        <LoadingCard label="Cargando los insumos…" />
      ) : supplies.length === 0 ? (
        <EmptyState icon={Package} title="No hay insumos registrados todavía." />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
            <span>Insumo</span>
            <span>Categoría</span>
            <span>Stock</span>
            <span>Mínimo</span>
            <span>Vence</span>
            <span>Acciones</span>
          </div>
          {supplies.map((s) => {
            const current = Number(s.currentStock);
            const min = Number(s.minStock);
            const lowStock = current <= min && min > 0;
            return (
              <div
                key={s.id}
                className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{s.name}</p>
                  {s.supplierLot && (
                    <p className="truncate text-sm text-muted-foreground">Lote del empaque {s.supplierLot}</p>
                  )}
                </div>
                <span data-col="Categoría">
                  <Badge variant={CATEGORY_VARIANTS[s.category]} className="w-fit">
                    {CATEGORY_LABELS[s.category]}
                  </Badge>
                </span>
                <span
                  data-col="Stock"
                  className={lowStock ? 'font-semibold text-destructive' : 'font-semibold text-foreground'}
                >
                  {current} {s.unit}
                </span>
                <span data-col="Mínimo" className="text-sm text-muted-foreground">
                  {min} {s.unit}
                </span>
                <span data-col="Vence" className="text-sm text-muted-foreground">
                  {s.expiresAt ? parseLocalDate(s.expiresAt).toLocaleDateString('es-CO') : '—'}
                </span>
                <div className="flex justify-end gap-1.5 md:justify-start">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setTxTarget({ supply: s, type: 'IN' })}
                    aria-label={`Apuntar una entrada de ${s.name}`}
                  >
                    <TrendingUp className="h-3 w-3" />
                    Entrada
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setTxTarget({ supply: s, type: 'OUT' })}
                    aria-label={`Apuntar una salida de ${s.name}`}
                  >
                    <TrendingDown className="h-3 w-3" />
                    Salida
                  </Button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Modal transacción */}
      {txTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md shadow-xl">
            <form onSubmit={txForm.handleSubmit(handleTx)} className="space-y-3 p-5">
              <input type="hidden" {...txForm.register('supplyId')} value={txTarget.supply.id} />
              <input type="hidden" {...txForm.register('type')} value={txTarget.type} />
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-base font-semibold inline-flex items-center gap-2 text-foreground">
                  {txTarget.type === 'IN' ? (
                    <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-destructive" />
                  )}
                  {txTarget.type === 'IN' ? 'Entrada' : 'Salida'} de {txTarget.supply.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setTxTarget(null)}
                  className={cn(iconActionClass, 'text-muted-foreground hover:text-foreground')}
                  aria-label="Cerrar"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-sm text-muted-foreground">
                Stock actual: <strong>{Number(txTarget.supply.currentStock)} {txTarget.supply.unit}</strong>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Cantidad *">
                  <Input type="number" step="0.001" min="0" {...txForm.register('quantity')} />
                </Field>
                <Field label="Fecha *">
                  <Input type="date" {...txForm.register('txDate')} />
                </Field>
              </div>
              <Field label={txTarget.type === 'IN' ? 'Precio unitario' : 'Precio (si aplica)'}>
                <MoneyInput {...txForm.register('unitPrice')} />
              </Field>
              <Field label={txTarget.type === 'IN' ? 'Proveedor / motivo' : 'Motivo de salida'}>
                <Input
                  {...txForm.register('reason')}
                  placeholder={txTarget.type === 'IN' ? 'Compra a proveedor X' : 'Tratamiento / consumo'}
                />
              </Field>
              <Field label="Referencia">
                <Input {...txForm.register('reference')} placeholder="Factura # / orden" />
              </Field>
              {txMutation.isError && (
                <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  No se pudo registrar la transacción (¿stock insuficiente?).
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => setTxTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={txMutation.isPending}>
                  {txMutation.isPending ? 'Guardando…' : 'Registrar'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
