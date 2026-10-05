import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Search, Building2, Truck, Phone, Mail, Trash2, X, Receipt } from 'lucide-react';
import {
  useCounterparties,
  useCreateCounterparty,
  useDeleteCounterparty,
  useCounterparty,
  type CounterpartyKind,
} from '@/hooks/useCounterparties';
import { cn, formatCurrency } from '@/lib/utils';
import { useCountry } from '@/hooks/useCountry';
import { validateTaxId } from '@agrotech/shared';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { LoadingCard } from '@/components/ui/loading';
import { parseLocalDate } from '@/lib/dates';

const KIND_LABELS: Record<CounterpartyKind, string> = {
  CLIENT: 'Cliente',
  SUPPLIER: 'Proveedor',
  BOTH: 'Cliente y proveedor',
};

const KIND_VARIANTS: Record<
  CounterpartyKind,
  'default' | 'neutral' | 'success' | 'warning' | 'danger' | 'info'
> = {
  CLIENT: 'info',
  SUPPLIER: 'warning',
  BOTH: 'default',
};

const schema = z.object({
  kind: z.enum(['CLIENT', 'SUPPLIER', 'BOTH']),
  legalName: z.string().min(2, 'Mínimo 2 caracteres').max(120),
  tradeName: z.string().max(120).optional().or(z.literal('')),
  taxId: z.string().max(40).optional().or(z.literal('')),
  contactName: z.string().max(120).optional().or(z.literal('')),
  phone: z.string().max(40).optional().or(z.literal('')),
  email: z
    .string()
    .max(120)
    .optional()
    .or(z.literal(''))
    .refine((v) => !v || /\S+@\S+\.\S+/.test(v), 'Email inválido'),
  address: z.string().max(200).optional().or(z.literal('')),
  city: z.string().max(80).optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export function CounterpartiesPage() {
  const { profile } = useCountry();
  const [showCreate, setShowCreate] = useState(false);
  const [kindFilter, setKindFilter] = useState<CounterpartyKind | ''>('');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);

  const { data: list = [], isLoading } = useCounterparties({
    kind: kindFilter || undefined,
    search: search || undefined,
  });
  const createMutation = useCreateCounterparty();
  const deleteMutation = useDeleteCounterparty();
  const { data: detail } = useCounterparty(detailId);
  const confirm = useConfirm();

  // Aquí no hay Deshacer: una contraparte cuelga de ventas y compras, así que
  // el servidor puede negarse a borrarla. Se pregunta y se reporta lo que pase.
  async function handleDelete(c: { id: string; legalName: string; _count?: { sales?: number } }) {
    const ventas = c._count?.sales ?? 0;
    const ok = await confirm({
      title: `¿Borrar a ${c.legalName}?`,
      description: ventas
        ? `Tiene ${ventas} venta${ventas === 1 ? '' : 's'} registrada${ventas === 1 ? '' : 's'}. Si están asociadas, el sistema no dejará borrarla.`
        : 'Se quitará del directorio de clientes y proveedores.',
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteMutation.mutateAsync(c.id);
      toast.ok(`Se borró a ${c.legalName}.`);
    } catch {
      toast.error(`No se pudo borrar a ${c.legalName}. Puede tener ventas o compras asociadas.`);
    }
  }

  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { kind: 'CLIENT' },
  });

  async function handleCreate(values: z.infer<typeof schema>) {
    const tax = validateTaxId(profile.code, values.taxId ?? '');
    if (!tax.valid) {
      setError('taxId', { message: tax.message });
      return;
    }
    await createMutation.mutateAsync({
      kind: values.kind,
      legalName: values.legalName,
      tradeName: values.tradeName || undefined,
      taxId: values.taxId || undefined,
      contactName: values.contactName || undefined,
      phone: values.phone || undefined,
      email: values.email || undefined,
      address: values.address || undefined,
      city: values.city || undefined,
      notes: values.notes || undefined,
    });
    reset({ kind: 'CLIENT' });
    setShowCreate(false);
    toast.ok(`Se guardó ${values.legalName}.`);
  }

  return (
    <PageContainer>
      <PageHeader
        icon={Building2}
        title="Clientes y proveedores"
        description={`Directorio de contrapartes con ${profile.taxIdLabel}, contacto y historial de transacciones.`}
        actions={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva contraparte
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Buscar por nombre, ${profile.taxIdLabel}…`}
            className="pl-9"
          />
        </div>
        <Select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as CounterpartyKind | '')}
          className="max-w-[180px]"
        >
          <option value="">Todos</option>
          <option value="CLIENT">Clientes</option>
          <option value="SUPPLIER">Proveedores</option>
        </Select>
      </div>

      {showCreate && (
        <Card>
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Nueva contraparte</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Tipo *">
                <Select {...register('kind')}>
                  <option value="CLIENT">Cliente</option>
                  <option value="SUPPLIER">Proveedor</option>
                  <option value="BOTH">Ambos</option>
                </Select>
              </Field>
              <Field label="Razón social *" error={errors.legalName?.message} className="col-span-2">
                <Input {...register('legalName')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nombre comercial">
                <Input {...register('tradeName')} />
              </Field>
              <Field label={profile.taxIdLabel} error={errors.taxId?.message}>
                <Input {...register('taxId')} placeholder={profile.taxIdExample} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Contacto">
                <Input {...register('contactName')} />
              </Field>
              <Field label="Teléfono">
                <Input {...register('phone')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Email" error={errors.email?.message}>
                <Input type="email" {...register('email')} />
              </Field>
              <Field label="Ciudad">
                <Input {...register('city')} />
              </Field>
            </div>
            <Field label="Dirección">
              <Input {...register('address')} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando…' : 'Crear'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <LoadingCard label="Cargando clientes y proveedores…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No hay contrapartes registradas todavía."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
            <span>Razón social</span>
            <span>Tipo</span>
            <span>{profile.taxIdLabel}</span>
            <span>Contacto</span>
            <span>Ventas</span>
            <span>Acciones</span>
          </div>
          {list.map((c) => (
            <div
              key={c.id}
              className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] md:items-center"
            >
              <button
                onClick={() => setDetailId(c.id)}
                className="min-w-0 text-left"
                aria-label={`Ver la ficha de ${c.legalName}`}
              >
                <p className="truncate font-semibold text-foreground hover:text-primary">
                  {c.legalName}
                </p>
                {c.tradeName && (
                  <p className="truncate text-sm text-muted-foreground">{c.tradeName}</p>
                )}
              </button>
              <span data-col="Tipo">
                <Badge variant={KIND_VARIANTS[c.kind]} className="w-fit">
                  {c.kind === 'SUPPLIER' ? <Truck className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                  {KIND_LABELS[c.kind]}
                </Badge>
              </span>
              <span data-col={profile.taxIdLabel} className="truncate text-sm text-muted-foreground">
                {c.taxId ?? '—'}
              </span>
              <div data-col="Contacto" className="truncate text-sm text-muted-foreground">
                {c.contactName && <p className="truncate">{c.contactName}</p>}
                {c.phone && (
                  <p className="inline-flex items-center gap-1 text-muted-foreground">
                    <Phone className="h-3 w-3" /> {c.phone}
                  </p>
                )}
                {!c.contactName && !c.phone && '—'}
              </div>
              <span data-col="Ventas" className="text-sm text-muted-foreground">
                {c._count?.sales ?? 0}
              </span>
              <button
                onClick={() => void handleDelete(c)}
                className={cn(
                  iconActionClass,
                  'self-end text-muted-foreground/50 hover:text-destructive md:self-auto',
                )}
                title="Eliminar"
                aria-label={`Eliminar a ${c.legalName}`}
              >
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
          ))}
        </Card>
      )}

      {/* Detalle modal */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setDetailId(null)}
        >
          <Card
            className="max-h-[85vh] w-full max-w-2xl overflow-auto p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-foreground">{detail.legalName}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {KIND_LABELS[detail.kind]} {detail.taxId ? `· ${profile.taxIdLabel} ${detail.taxId}` : ''}
                </p>
              </div>
              <button
                onClick={() => setDetailId(null)}
                className={cn(iconActionClass, 'text-muted-foreground hover:text-foreground')}
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <InfoRow label="Contacto" value={detail.contactName} />
              <InfoRow label="Teléfono" value={detail.phone} icon={Phone} />
              <InfoRow label="Email" value={detail.email} icon={Mail} />
              <InfoRow label="Ciudad" value={detail.city} />
              <InfoRow label="Dirección" value={detail.address} />
            </div>

            <h3 className="text-base font-semibold mb-2 flex items-center gap-2 text-foreground">
              <Receipt className="h-4 w-4 text-primary" />
              Historial de ventas
              <span className="text-sm font-normal text-muted-foreground">
                ({detail.sales.length})
              </span>
            </h3>
            {detail.sales.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Aún no hay ventas registradas.</p>
            ) : (
              <ul className="divide-y divide-border">
                {detail.sales.map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                    <div>
                      <p className="font-medium text-foreground">
                        {s.saleType}{' '}
                        <span className="text-sm text-muted-foreground">
                          {parseLocalDate(s.saleDate).toLocaleDateString('es-CO')}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {Number(s.quantity)} {s.unit}
                        {s.invoiceNumber ? ` · Factura ${s.invoiceNumber}` : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-primary">
                      {formatCurrency(Number(s.totalAmount))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </PageContainer>
  );
}

function InfoRow({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | null;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-foreground">
        {Icon && value && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
        {value ?? '—'}
      </dd>
    </div>
  );
}
