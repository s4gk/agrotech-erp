import { useMemo, useState } from 'react';
import {
  ShoppingCart,
  Plus,
  Trash2,
  CheckCircle2,
  Ban,
  FileText,
  PackagePlus,
  CircleDollarSign,
  AlertCircle,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import { useCounterparties } from '@/hooks/useCounterparties';
import { useSupplies } from '@/hooks/useSupplies';
import {
  usePurchases,
  usePurchaseSummary,
  useCreatePurchase,
  useConfirmPurchase,
  useCancelPurchase,
  useDeletePurchase,
  type Purchase,
  type PurchaseStatus,
} from '@/hooks/usePurchases';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Loading } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';

const STATUS_META: Record<
  PurchaseStatus,
  { label: string; variant: 'neutral' | 'success' | 'danger'; hint: string }
> = {
  DRAFT: { label: 'Borrador', variant: 'neutral', hint: 'Sin efecto en inventario ni finanzas' },
  CONFIRMED: { label: 'Confirmada', variant: 'success', hint: 'Aplicada a inventario y finanzas' },
  CANCELLED: { label: 'Anulada', variant: 'danger', hint: 'Revertida' },
};

interface DraftItem {
  supplyId: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}

const emptyItem = (): DraftItem => ({
  supplyId: '',
  description: '',
  quantity: '',
  unit: 'UN',
  unitPrice: '',
});

export function PurchasesPage() {
  const { currentOrganizationId } = useAuthStore();
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<PurchaseStatus | ''>('');

  const { data: farms = [] } = useFarms(currentOrganizationId);
  const { data: suppliers = [] } = useCounterparties({ kind: 'SUPPLIER' });
  const { data: supplies = [] } = useSupplies();
  const { data: purchases = [], isLoading } = usePurchases({
    status: statusFilter || undefined,
  });
  const { data: summary } = usePurchaseSummary();

  const createMutation = useCreatePurchase();
  const confirmMutation = useConfirmPurchase();
  const cancelMutation = useCancelPurchase();
  const deleteMutation = useDeletePurchase();

  // ─── Formulario ───
  const [farmId, setFarmId] = useState('');
  const [counterpartyId, setCounterpartyId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayLocalISO());
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftItem[]>([emptyItem()]);
  const [actionError, setActionError] = useState<string | null>(null);

  const subtotal = useMemo(
    () =>
      items.reduce(
        (acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0),
        0,
      ),
    [items],
  );
  // Espeja el cálculo del servidor para que el usuario vea el total real antes
  // de guardar; el servidor lo recalcula igual y su valor es el que manda.
  const taxAmount = Math.round(subtotal * (Number(taxRate) || 0)) / 100;
  const total = subtotal + taxAmount;

  function patchItem(idx: number, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  /**
   * Al elegir un insumo se heredan su nombre, unidad y último costo conocido.
   * La tarifa de IVA del insumo se propone solo si el usuario no la tocó aún,
   * para no pisarle una tarifa que eligió a mano.
   */
  function pickSupply(idx: number, supplyId: string) {
    const s = supplies.find((x) => x.id === supplyId);
    patchItem(idx, {
      supplyId,
      ...(s
        ? {
            description: s.name,
            unit: s.unit,
            unitPrice: s.unitPrice != null ? String(s.unitPrice) : '',
          }
        : {}),
    });
    if (s?.defaultTaxRate != null && taxRate === '0') {
      setTaxRate(String(s.defaultTaxRate));
    }
  }

  function resetForm() {
    setCounterpartyId('');
    setInvoiceNumber('');
    setTaxRate('0');
    setNotes('');
    setItems([emptyItem()]);
    setPurchaseDate(todayLocalISO());
  }

  const validItems = items.filter((i) => i.description && Number(i.quantity) > 0);

  async function submit() {
    if (validItems.length === 0) return;
    setActionError(null);
    try {
      await createMutation.mutateAsync({
        farmId: farmId || undefined,
        counterpartyId: counterpartyId || undefined,
        purchaseDate,
        invoiceNumber: invoiceNumber || undefined,
        taxRate: Number(taxRate) || undefined,
        notes: notes || undefined,
        items: validItems.map((i) => ({
          supplyId: i.supplyId || undefined,
          description: i.description,
          quantity: Number(i.quantity),
          unit: i.unit,
          unitPrice: Number(i.unitPrice) || 0,
        })),
      });
      resetForm();
      setShowForm(false);
    } catch {
      setActionError('No se pudo crear la compra. Revisa los datos.');
    }
  }

  async function runAction(fn: () => Promise<unknown>, fallback: string) {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setActionError(msg ?? fallback);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        icon={ShoppingCart}
        title="Compras"
        description="Facturas de proveedor. Al confirmarlas entran a inventario, registran el egreso y abren la cuenta por pagar."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva compra
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <StatCard
          label="Comprado (año)"
          value={summary ? formatCurrency(summary.ytdTotal) : '—'}
          hint={summary ? `${summary.ytdCount} facturas confirmadas` : undefined}
          icon={ShoppingCart}
          tone="primary"
        />
        <StatCard
          label="Por pagar"
          value={summary ? formatCurrency(summary.payableBalance) : '—'}
          hint="Saldo con proveedores"
          icon={CircleDollarSign}
          tone="violet"
        />
        <StatCard
          label="Borradores"
          value={summary ? String(summary.draftCount) : '—'}
          hint="Sin aplicar todavía"
          icon={FileText}
          tone={(summary?.draftCount ?? 0) > 0 ? 'amber' : 'slate'}
        />
        <StatCard
          label="Insumos activos"
          value={String(supplies.length)}
          hint="Catálogo disponible"
          icon={PackagePlus}
          tone="blue"
        />
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as PurchaseStatus | '')}
          className="max-w-[220px]"
        >
          <option value="">Todos los estados</option>
          <option value="DRAFT">Borradores</option>
          <option value="CONFIRMED">Confirmadas</option>
          <option value="CANCELLED">Anuladas</option>
        </Select>
      </div>

      {showForm && (
        <Card>
          <div className="space-y-4 p-5">
            <h2 className="text-base font-semibold text-foreground">Registrar factura de proveedor</h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Field label="Proveedor">
                <Select value={counterpartyId} onChange={(e) => setCounterpartyId(e.target.value)}>
                  <option value="">Sin asignar</option>
                  {suppliers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Finca">
                <Select value={farmId} onChange={(e) => setFarmId(e.target.value)}>
                  <option value="">Sin asignar</option>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Fecha *">
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </Field>
              <Field label="Nº de factura">
                <Input
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="FC-1234"
                />
              </Field>
            </div>

            {/* Ítems */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-foreground">Ítems</h3>
                <Button variant="ghost" size="sm" onClick={() => setItems((p) => [...p, emptyItem()])}>
                  <Plus className="h-3.5 w-3.5" />
                  Añadir ítem
                </Button>
              </div>

              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1.4fr_1.4fr_0.7fr_0.6fr_0.9fr_auto]"
                >
                  <Field label={idx === 0 ? 'Insumo' : undefined}>
                    <Select
                      value={item.supplyId}
                      onChange={(e) => pickSupply(idx, e.target.value)}
                    >
                      <option value="">— sin inventario —</option>
                      {supplies.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={idx === 0 ? 'Descripción *' : undefined}>
                    <Input
                      value={item.description}
                      onChange={(e) => patchItem(idx, { description: e.target.value })}
                      placeholder="Concentrado / flete…"
                    />
                  </Field>
                  <Field label={idx === 0 ? 'Cantidad *' : undefined}>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={item.quantity}
                      onChange={(e) => patchItem(idx, { quantity: e.target.value })}
                    />
                  </Field>
                  <Field label={idx === 0 ? 'Unidad' : undefined}>
                    <Input
                      value={item.unit}
                      onChange={(e) => patchItem(idx, { unit: e.target.value })}
                    />
                  </Field>
                  <Field label={idx === 0 ? 'Precio unit.' : undefined}>
                    <MoneyInput
                      value={item.unitPrice}
                      onChange={(e) => patchItem(idx, { unitPrice: e.target.value })}
                    />
                  </Field>
                  <div className={cn('flex items-end', idx === 0 && 'pb-0.5')}>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={items.length === 1}
                      onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
                      aria-label={`Quitar el renglón ${idx + 1} de la compra`}
                    >
                      <Trash2 className="h-5 w-5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="IVA">
                <Select value={taxRate} onChange={(e) => setTaxRate(e.target.value)}>
                  <option value="0">Excluido / exento (0%)</option>
                  <option value="5">5%</option>
                  <option value="19">19%</option>
                </Select>
              </Field>
              <Field label="Notas">
                <Textarea rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <div className="flex flex-col justify-end gap-1 text-right">
                <p className="text-sm text-muted-foreground">
                  Subtotal {formatCurrency(subtotal)}
                </p>
                {taxAmount > 0 && (
                  <p className="text-sm text-muted-foreground">
                    IVA {taxRate}% {formatCurrency(taxAmount)}
                  </p>
                )}
                <p className="text-lg font-bold tracking-tight text-foreground">
                  Total {formatCurrency(total)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button
                onClick={submit}
                disabled={validItems.length === 0 || createMutation.isPending}
              >
                {createMutation.isPending ? 'Guardando…' : 'Guardar borrador'}
              </Button>
            </div>
            <p className="text-right text-sm text-muted-foreground">
              Se guarda como borrador. Nada entra a inventario hasta que la confirmes.
            </p>
          </div>
        </Card>
      )}

      <Card>
        <div className="overflow-x-auto">
          {isLoading ? (
            <Loading label="Cargando las compras…" className="p-8" />
          ) : purchases.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="Sin compras registradas"
              description="Registra la factura de tu proveedor y confírmala para que entre a inventario."
            />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Factura</th>
                  <th className="px-4 py-3 font-medium">Proveedor</th>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Vence</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {purchases.map((p: Purchase) => {
                  const meta = STATUS_META[p.status];
                  const balance = Number(p.totalAmount) - Number(p.paidAmount);
                  const overdue =
                    p.status === 'CONFIRMED' &&
                    balance > 0 &&
                    p.dueDate != null &&
                    new Date(p.dueDate) < new Date();
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-border/50 last:border-0 hover:bg-muted/40"
                    >
                      <td className="px-4 py-3">
                        <span className="font-medium text-foreground">
                          {p.invoiceNumber ?? p.id.slice(0, 8)}
                        </span>
                        <p className="text-sm text-muted-foreground">
                          {p.items.length} {p.items.length === 1 ? 'ítem' : 'ítems'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-foreground">
                        {p.counterparty?.legalName ?? (
                          <span className="text-muted-foreground">Sin asignar</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {String(p.purchaseDate).slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'text-sm',
                            overdue ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground',
                          )}
                        >
                          {p.dueDate ? String(p.dueDate).slice(0, 10) : 'contado'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-foreground">
                        {formatCurrency(Number(p.totalAmount))}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {p.status === 'CONFIRMED' && balance > 0 ? (
                          <span className="font-medium text-foreground">
                            {formatCurrency(balance)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/40">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={meta.variant} title={meta.hint}>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {p.status === 'DRAFT' && (
                            <>
                              <Button
                                size="sm"
                                disabled={confirmMutation.isPending}
                                onClick={() =>
                                  runAction(
                                    () => confirmMutation.mutateAsync(p.id),
                                    'No se pudo confirmar la compra.',
                                  )
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Confirmar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  runAction(
                                    () => deleteMutation.mutateAsync(p.id),
                                    'No se pudo borrar.',
                                  )
                                }
                                aria-label="Borrar esta compra"
                              >
                                <Trash2 className="h-5 w-5" />
                              </Button>
                            </>
                          )}
                          {p.status === 'CONFIRMED' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={cancelMutation.isPending}
                              onClick={() =>
                                runAction(
                                  () => cancelMutation.mutateAsync(p.id),
                                  'No se pudo anular la compra.',
                                )
                              }
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Anular
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </PageContainer>
  );
}
