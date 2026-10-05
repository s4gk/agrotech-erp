import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  DollarSign,
  Plus,
  TrendingUp,
  Beef,
  Droplet,
  Trash2,
  Receipt,
  Building2,
  Percent,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import { useAnimals } from '@/hooks/useAnimals';
import { useCounterparties } from '@/hooks/useCounterparties';
import {
  useSales,
  useCreateSale,
  useDeleteSale,
  useProfitability,
  type SaleType,
} from '@/hooks/useSales';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { LoadingCard } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';
import { VentasHero, VentasLista } from '@/pages/sales/VentasMovil';

const TYPE_LABELS: Record<SaleType, string> = {
  MILK: 'Leche',
  LIVE_CATTLE: 'Carne en pie',
  CARCASS: 'Carne en canal',
  BREEDING_ANIMAL: 'Reproductor',
  OTHER: 'Otra',
};

const TYPE_ICONS: Record<SaleType, React.ComponentType<{ className?: string }>> = {
  MILK: Droplet,
  LIVE_CATTLE: Beef,
  CARCASS: Beef,
  BREEDING_ANIMAL: Beef,
  OTHER: DollarSign,
};

const schema = z.object({
  farmId: z.string().uuid('Selecciona finca'),
  counterpartyId: z.string().optional().or(z.literal('')),
  saleType: z.enum(['MILK', 'LIVE_CATTLE', 'BREEDING_ANIMAL', 'CARCASS', 'OTHER']),
  saleDate: z.string().min(8),
  quantity: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Cantidad > 0'),
  unit: z.string().min(1).max(20),
  unitPrice: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v >= 0, 'Precio inválido'),
  taxRate: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v >= 0 && v <= 100, 'Tarifa inválida'),
  paymentTermDays: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' ? undefined : Number(v)))
    .optional(),
  invoiceNumber: z.string().optional().or(z.literal('')),
  paymentMethod: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export function SalesPage() {
  const { currentOrganizationId } = useAuthStore();
  const [showForm, setShowForm] = useState(false);
  const [farmFilter, setFarmFilter] = useState<string>('');
  const [selectedAnimals, setSelectedAnimals] = useState<Set<string>>(new Set());

  const { data: farms = [] } = useFarms(currentOrganizationId);
  const { data: counterparties = [] } = useCounterparties({ kind: 'CLIENT' });
  const { data: sales = [], isLoading } = useSales({ farmId: farmFilter || undefined });
  const { data: profitability } = useProfitability(farmFilter || undefined);
  const createMutation = useCreateSale();
  const deleteMutation = useDeleteSale();

  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<
    z.infer<typeof schema>
  >({
    resolver: zodResolver(schema),
    defaultValues: {
      saleType: 'MILK',
      unit: 'L',
      taxRate: 0,
      saleDate: todayLocalISO(),
      farmId: farms[0]?.id,
    },
  });
  const saleType = watch('saleType') as SaleType;
  const formFarmId = watch('farmId');

  // Espeja el cálculo del servidor: base = cantidad × precio, IVA sobre la base.
  // El servidor lo recalcula igual y su resultado es el que manda.
  const previewBase = (Number(watch('quantity')) || 0) * (Number(watch('unitPrice')) || 0);
  const previewTax = Math.round(previewBase * (Number(watch('taxRate')) || 0)) / 100;

  useEffect(() => {
    if (!formFarmId && farms[0]) reset((v) => ({ ...v, farmId: farms[0]!.id }));
  }, [farms, formFarmId, reset]);

  const isAnimalSale = saleType !== 'MILK' && saleType !== 'OTHER';

  const { data: animalsData } = useAnimals(formFarmId ?? '', { limit: 200 });
  const animals = useMemo(() => (isAnimalSale ? (animalsData?.data ?? []) : []), [animalsData, isAnimalSale]);

  function toggleAnimal(id: string) {
    setSelectedAnimals((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreate(values: z.infer<typeof schema>) {
    // El servidor calcula el total definitivo desde la base y la tarifa.
    const totalAmount = values.quantity * values.unitPrice;
    const items =
      isAnimalSale && selectedAnimals.size > 0
        ? Array.from(selectedAnimals).map((animalId) => {
            const a = animals.find((x) => x.id === animalId);
            const tag = a?.officialTag ?? a?.privateTag ?? animalId.slice(0, 8);
            return {
              animalId,
              description: `Animal ${tag}${a?.breed ? ` (${a.breed})` : ''}`,
              unitPrice: values.unitPrice,
              totalAmount: values.unitPrice * (values.quantity / Math.max(selectedAnimals.size, 1)),
            };
          })
        : undefined;

    try {
      await createMutation.mutateAsync({
        farmId: values.farmId,
        counterpartyId: values.counterpartyId || undefined,
        saleType: values.saleType,
        saleDate: values.saleDate,
        quantity: values.quantity,
        unit: values.unit,
        unitPrice: values.unitPrice,
        totalAmount,
        taxRate: values.taxRate,
        paymentTermDays: values.paymentTermDays,
        paymentMethod: values.paymentMethod || undefined,
        invoiceNumber: values.invoiceNumber || undefined,
        notes: values.notes || undefined,
        items,
      });
      reset({
        farmId: values.farmId,
        saleType: values.saleType,
        unit: values.unit,
        taxRate: values.taxRate,
        saleDate: todayLocalISO(),
      });
      setSelectedAnimals(new Set());
      setShowForm(false);
    } catch {
      // error mostrado en createMutation.error
    }
  }

  return (
    <>
      <VentasHero
        sales={sales}
        farms={farms}
        farmFilter={farmFilter}
        onFarmFilter={setFarmFilter}
        onNew={() => setShowForm(true)}
      />

    <PageContainer>
      <PageHeader
        className="max-md:hidden"
        icon={Receipt}
        title="Ventas y rentabilidad"
        description="Registro de ventas con cálculo automático de margen y movimiento financiero."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva venta
          </Button>
        }
      />

      {/* KPIs. En el celular el encabezado verde muestra lo por cobrar. */}
      <div className="grid grid-cols-1 gap-4 max-md:hidden sm:grid-cols-2 md:grid-cols-4">
        <StatCard
          label="Ingresos YTD"
          value={profitability ? formatCurrency(profitability.ytdRevenue) : '—'}
          icon={DollarSign}
          tone="primary"
        />
        <StatCard
          label="Egresos YTD"
          value={profitability ? formatCurrency(profitability.ytdExpense) : '—'}
          icon={TrendingUp}
          tone="rose"
        />
        <StatCard
          label="Utilidad YTD"
          value={profitability ? formatCurrency(profitability.ytdProfit) : '—'}
          icon={Receipt}
          tone={(profitability?.ytdProfit ?? 0) >= 0 ? 'primary' : 'amber'}
        />
        <StatCard
          label="Margen %"
          value={
            profitability?.profitMarginPercent != null
              ? `${profitability.profitMarginPercent}%`
              : '—'
          }
          icon={Percent}
          tone="blue"
        />
      </div>

      <div className="flex flex-wrap gap-2 max-md:hidden">
        <Select
          value={farmFilter}
          onChange={(e) => setFarmFilter(e.target.value)}
          className="max-w-[260px]"
        >
          <option value="">Todas las fincas</option>
          {farms.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </Select>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Registrar venta</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Finca *" error={errors.farmId?.message}>
                <Select {...register('farmId')}>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Tipo de venta *">
                <Select {...register('saleType')}>
                  <option value="MILK">Leche</option>
                  <option value="LIVE_CATTLE">Carne en pie</option>
                  <option value="CARCASS">Carne en canal</option>
                  <option value="BREEDING_ANIMAL">Animal reproductor</option>
                  <option value="OTHER">Otra</option>
                </Select>
              </Field>
              <Field label="Fecha *">
                <Input type="date" {...register('saleDate')} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Cliente">
                <Select {...register('counterpartyId')}>
                  <option value="">Sin asignar</option>
                  {counterparties.map((c) => (
                    <option key={c.id} value={c.id}>{c.legalName}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Cantidad *" error={errors.quantity?.message}>
                <Input type="number" step="0.001" min="0" {...register('quantity')} />
              </Field>
              <Field label="Unidad *">
                <Input {...register('unit')} placeholder="L / kg / cabeza" />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Precio unitario *">
                <MoneyInput {...register('unitPrice')} />
              </Field>
              <Field label="N° factura">
                <Input {...register('invoiceNumber')} />
              </Field>
              <Field label="Forma de pago">
                <Input {...register('paymentMethod')} placeholder="Efectivo, transferencia…" />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="IVA">
                <Select {...register('taxRate')}>
                  <option value="0">Excluido / exento (0%)</option>
                  <option value="5">5%</option>
                  <option value="19">19%</option>
                </Select>
              </Field>
              <Field label="Plazo de pago">
                <Select {...register('paymentTermDays')}>
                  <option value="">Según el cliente</option>
                  <option value="0">Contado</option>
                  <option value="15">15 días</option>
                  <option value="30">30 días</option>
                  <option value="45">45 días</option>
                  <option value="60">60 días</option>
                </Select>
              </Field>
              <div className="flex flex-col justify-end gap-0.5 text-right">
                <p className="text-sm text-muted-foreground">
                  Base {formatCurrency(previewBase)}
                </p>
                {previewTax > 0 && (
                  <p className="text-sm text-muted-foreground">IVA {formatCurrency(previewTax)}</p>
                )}
                <p className="text-lg font-bold tracking-tight text-foreground">
                  Total {formatCurrency(previewBase + previewTax)}
                </p>
              </div>
            </div>

            {isAnimalSale && animals.length > 0 && (
              <Field label="Animales vendidos (al guardar se marcan como inactivos y se valida que no estén en retiro)">
                <div className="max-h-44 overflow-auto rounded-lg border border-border">
                  {animals.map((a) => {
                    const checked = selectedAnimals.has(a.id);
                    const tag = a.officialTag ?? a.privateTag ?? '(sin chapeta)';
                    return (
                      <label
                        key={a.id}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 border-b border-border/60 px-3 py-1.5 text-sm last:border-0',
                          checked ? 'bg-primary/10' : 'hover:bg-muted',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAnimal(a.id)}
                          className="h-5 w-5 rounded border-input text-primary"
                        />
                        <span className="font-medium text-foreground">{tag}</span>
                        <span className="text-sm text-muted-foreground">
                          {a.name ?? ''} {a.breed ? `· ${a.breed}` : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selectedAnimals.size} seleccionado{selectedAnimals.size === 1 ? '' : 's'}
                </p>
              </Field>
            )}

            <Field label="Notas">
              <Textarea {...register('notes')} rows={2} />
            </Field>

            {createMutation.isError && (
              <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {((createMutation.error as { response?: { data?: { message?: string } } })?.response?.data?.message) ??
                  'No se pudo registrar la venta.'}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando…' : 'Registrar venta'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <LoadingCard label="Cargando las ventas…" />
      ) : sales.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No hay ventas registradas todavía."
          description="Registra tu primera venta para ver ingresos, margen y rentabilidad."
        />
      ) : (
        <Card className="overflow-hidden max-md:hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[1fr_1fr_2fr_1fr_1fr_auto]">
            <span>Fecha</span>
            <span>Tipo</span>
            <span>Cliente</span>
            <span>Cantidad</span>
            <span className="text-right">Total</span>
            <span>Acción</span>
          </div>
          {sales.map((s) => {
            const Icon = TYPE_ICONS[s.saleType];
            return (
              <div
                key={s.id}
                className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[1fr_1fr_2fr_1fr_1fr_auto] md:items-center"
              >
                <span data-col="Fecha" className="text-sm text-muted-foreground">
                  {new Date(s.saleDate).toLocaleDateString('es-CO')}
                </span>
                <span data-col="Tipo">
                  <Badge variant="neutral" className="w-fit">
                    <Icon className="h-3 w-3" />
                    {TYPE_LABELS[s.saleType]}
                  </Badge>
                </span>
                <span data-col="Cliente" className="min-w-0 text-sm text-muted-foreground">
                  {s.counterparty?.legalName ? (
                    <span className="flex items-center gap-1.5">
                      <Building2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                      <span className="truncate">{s.counterparty.legalName}</span>
                    </span>
                  ) : (
                    '—'
                  )}
                </span>
                <span data-col="Cantidad" className="text-sm text-foreground">
                  {Number(s.quantity)} {s.unit}
                </span>
                <span data-col="Total" className="flex flex-col items-start gap-0.5 md:items-end md:text-right">
                  <span className="font-bold text-primary">
                    {formatCurrency(Number(s.totalAmount))}
                  </span>
                  {Number(s.taxAmount) > 0 && (
                    <span className="text-sm text-muted-foreground">
                      incl. IVA {formatCurrency(Number(s.taxAmount))}
                    </span>
                  )}
                  {s.paymentStatus && s.paymentStatus !== 'PAID' && (
                    <Badge
                      variant={
                        s.dueDate && new Date(s.dueDate) < new Date() ? 'danger' : 'warning'
                      }
                    >
                      {s.paymentStatus === 'PARTIAL' ? 'abono parcial' : 'por cobrar'}
                      {s.dueDate ? ` · vence ${String(s.dueDate).slice(5, 10)}` : ''}
                    </Badge>
                  )}
                </span>
                <button
                  onClick={() => deleteMutation.mutate(s.id)}
                  aria-label={`Eliminar la venta del ${new Date(s.saleDate).toLocaleDateString('es-CO')}`}
                  className={cn(
                    iconActionClass,
                    'self-end text-muted-foreground/50 hover:text-destructive md:self-auto',
                  )}
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
            );
          })}
        </Card>
      )}
    </PageContainer>

      {/* Celular: tarjetas por factura, después del formulario de «Nueva venta». */}
      {!isLoading && sales.length > 0 && (
        <VentasLista sales={sales} onDelete={(s) => deleteMutation.mutate(s.id)} />
      )}
    </>
  );
}
