import { useMemo, useRef, useState } from 'react';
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
  Camera,
  ImagePlus,
  Search,
  Trash2,
  ArrowUpDown,
} from 'lucide-react';
import {
  useSupplies,
  useSuppliesSummary,
  useCreateSupply,
  useAddSupplyTransaction,
  useSetSupplyImage,
  useRemoveSupplyImage,
  resizeImageToDataUrl,
  type Supply,
  type SupplyCategory,
} from '@/hooks/useSupplies';
import { formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { parseLocalDate, todayLocalISO } from '@/lib/dates';
import { API_BASE } from '@/lib/api-client';

/** La API devuelve rutas relativas (/api/v1/...); en la app nativa hay que anteponer el servidor. */
function imageSrc(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:/i.test(API_BASE) && url.startsWith('/api/')) {
    return new URL(url, API_BASE).toString();
  }
  return url;
}

type SortKey = 'name' | 'stock' | 'expires';
const DAY = 86_400_000;

function SupplyThumb({
  supply,
  busy,
  onPick,
  onRemove,
}: {
  supply: Supply;
  busy: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [broken, setBroken] = useState(false);
  const src = broken ? null : imageSrc(supply.imageUrl);
  return (
    <div className="group relative h-12 w-12 shrink-0">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        title={src ? 'Cambiar foto' : 'Agregar foto'}
        className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground transition hover:border-primary hover:text-primary disabled:opacity-60"
      >
        {src ? (
          <img
            src={src}
            alt={supply.name}
            loading="lazy"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
          />
        ) : busy ? (
          <span className="text-[10px]">…</span>
        ) : (
          <Camera className="h-5 w-5" />
        )}
      </button>
      {src && !busy && (
        <button
          type="button"
          onClick={onRemove}
          title="Quitar foto"
          className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-destructive text-white shadow group-hover:flex"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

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
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [newImage, setNewImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);

  const { data: supplies = [], isLoading } = useSupplies({
    category: categoryFilter || undefined,
  });
  const { data: summary } = useSuppliesSummary();
  const createMutation = useCreateSupply();
  const txMutation = useAddSupplyTransaction();
  const setImage = useSetSupplyImage();
  const removeImage = useRemoveSupplyImage();

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const list = supplies.filter((s) => {
      if (q && !`${s.name} ${s.supplierLot ?? ''}`.toLowerCase().includes(q)) return false;
      if (onlyAlerts) {
        const low = Number(s.minStock) > 0 && Number(s.currentStock) <= Number(s.minStock);
        const exp = s.expiresAt ? parseLocalDate(s.expiresAt).getTime() - now < 30 * DAY : false;
        if (!low && !exp) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortKey === 'stock') return Number(a.currentStock) - Number(b.currentStock);
      if (sortKey === 'expires') {
        const ta = a.expiresAt ? parseLocalDate(a.expiresAt).getTime() : Infinity;
        const tb = b.expiresAt ? parseLocalDate(b.expiresAt).getTime() : Infinity;
        return ta - tb;
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }, [supplies, search, sortKey, onlyAlerts]);

  async function uploadImage(id: string, source: File | string) {
    setImageError(null);
    setBusyImageId(id);
    try {
      const dataUrl = typeof source === 'string' ? source : await resizeImageToDataUrl(source);
      await setImage.mutateAsync({ id, dataUrl });
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'No se pudo subir la foto');
    } finally {
      setBusyImageId(null);
    }
  }

  async function pickNewImage(file: File) {
    setImageError(null);
    try {
      setNewImage(await resizeImageToDataUrl(file));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'No se pudo leer la imagen');
    }
  }

  const createForm = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { category: 'MEDICATION', unit: 'UN', currentStock: 0, minStock: 0 },
  });
  const txForm = useForm<z.infer<typeof txSchema>>({
    resolver: zodResolver(txSchema),
    defaultValues: { txDate: todayLocalISO() },
  });

  async function handleCreate(values: z.infer<typeof createSchema>) {
    const res = await createMutation.mutateAsync({
      name: values.name,
      category: values.category,
      unit: values.unit,
      currentStock: values.currentStock,
      minStock: values.minStock,
      unitPrice: typeof values.unitPrice === 'number' ? values.unitPrice : undefined,
      expiresAt: values.expiresAt || undefined,
      supplierLot: values.supplierLot || undefined,
    });
    if (newImage) {
      const id = (res.data as { data?: { id?: string } })?.data?.id;
      if (id) await uploadImage(id, newImage);
    }
    setNewImage(null);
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
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o lote"
            className="pl-9"
          />
        </div>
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
        <Select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
          className="max-w-[190px]"
          aria-label="Ordenar"
        >
          <option value="name">Orden: nombre</option>
          <option value="stock">Orden: menor stock</option>
          <option value="expires">Orden: vence primero</option>
        </Select>
        <Button
          type="button"
          size="sm"
          variant={onlyAlerts ? 'default' : 'outline'}
          onClick={() => setOnlyAlerts((v) => !v)}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Solo alertas
        </Button>
      </div>
      {imageError && (
        <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {imageError}
        </p>
      )}

      {/* Form crear */}
      {showCreate && (
        <Card>
          <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="font-semibold text-foreground">Nuevo insumo</h2>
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
                <Input type="number" step="0.01" {...createForm.register('unitPrice')} />
              </Field>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted text-muted-foreground hover:border-primary hover:text-primary">
                {newImage ? (
                  <img src={newImage} alt="Vista previa" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus className="h-6 w-6" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void pickNewImage(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <div className="text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Foto del insumo (opcional)</p>
                <p>Toma una foto o elige una de la galería.</p>
                {newImage && (
                  <button type="button" className="mt-1 text-destructive underline" onClick={() => setNewImage(null)}>
                    Quitar
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vence">
                <Input type="date" {...createForm.register('expiresAt')} />
              </Field>
              <Field label="Lote proveedor">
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
        <Card className="p-6 text-center text-sm text-muted-foreground">Cargando…</Card>
      ) : supplies.length === 0 ? (
        <EmptyState icon={Package} title="No hay insumos registrados todavía." />
      ) : visible.length === 0 ? (
        <EmptyState icon={Search} title="Ningún insumo coincide con la búsqueda." />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
            <span>{visible.length} de {supplies.length} insumos</span>
            <span className="inline-flex items-center gap-1"><ArrowUpDown className="h-3 w-3" /> {sortKey === 'name' ? 'por nombre' : sortKey === 'stock' ? 'menor stock primero' : 'vence primero'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-semibold uppercase text-muted-foreground">
                  <th className="px-4 py-2.5">Insumo</th>
                  <th className="px-3 py-2.5">Categoría</th>
                  <th className="px-3 py-2.5">Stock</th>
                  <th className="px-3 py-2.5">Vence</th>
                  <th className="px-3 py-2.5 text-right">Precio</th>
                  <th className="px-4 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((s) => {
                  const current = Number(s.currentStock);
                  const min = Number(s.minStock);
                  const lowStock = current <= min && min > 0;
                  const pct = min > 0 ? Math.min(100, (current / (min * 2)) * 100) : null;
                  const days = s.expiresAt
                    ? Math.ceil((parseLocalDate(s.expiresAt).getTime() - Date.now()) / DAY)
                    : null;
                  const expired = days !== null && days < 0;
                  const soon = days !== null && days >= 0 && days <= 30;
                  return (
                    <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <SupplyThumb
                            supply={s}
                            busy={busyImageId === s.id}
                            onPick={(f) => void uploadImage(s.id, f)}
                            onRemove={() => removeImage.mutate(s.id)}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{s.name}</p>
                            {s.supplierLot && (
                              <p className="truncate text-xs text-muted-foreground">Lote {s.supplierLot}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={CATEGORY_VARIANTS[s.category]} className="w-fit">
                          {CATEGORY_LABELS[s.category]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <p className={lowStock ? 'font-semibold text-destructive' : 'font-semibold text-foreground'}>
                          {current} {s.unit}
                        </p>
                        {pct !== null && (
                          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${lowStock ? 'bg-destructive' : 'bg-emerald-500'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {min > 0 ? `mín. ${min} ${s.unit}` : 'sin mínimo'}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {s.expiresAt ? (
                          <>
                            <p className="text-xs text-foreground">
                              {parseLocalDate(s.expiresAt).toLocaleDateString('es-CO')}
                            </p>
                            {expired && <Badge variant="danger" className="mt-0.5 w-fit">Vencido</Badge>}
                            {soon && <Badge variant="warning" className="mt-0.5 w-fit">En {days} d</Badge>}
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-muted-foreground">
                        {s.unitPrice != null ? formatCurrency(Number(s.unitPrice)) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => setTxTarget({ supply: s, type: 'IN' })}>
                            <TrendingUp className="h-3 w-3" />
                            Entrada
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setTxTarget({ supply: s, type: 'OUT' })}>
                            <TrendingDown className="h-3 w-3" />
                            Salida
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
                <h2 className="inline-flex items-center gap-2 font-semibold text-foreground">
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
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Stock actual: <strong>{Number(txTarget.supply.currentStock)} {txTarget.supply.unit}</strong>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Cantidad *">
                  <Input type="number" step="0.001" min="0" {...txForm.register('quantity')} />
                </Field>
                <Field label="Fecha *">
                  <Input type="date" {...txForm.register('txDate')} />
                </Field>
              </div>
              <Field label={txTarget.type === 'IN' ? 'Precio unitario' : 'Precio (si aplica)'}>
                <Input type="number" step="0.01" {...txForm.register('unitPrice')} />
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
