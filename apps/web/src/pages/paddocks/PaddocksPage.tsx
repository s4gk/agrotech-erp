import { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Plus,
  AlertTriangle,
  Trees,
  Sprout,
  Clock,
  X,
  Beef,
  Search,
} from 'lucide-react';
import {
  usePaddocks,
  usePaddockSummary,
  usePaddockAnimals,
  useCreatePaddock,
  useStartOccupation,
  useEndOccupation,
  useMarkPaddockAvailable,
  type Paddock,
  type PaddockStatus,
} from '@/hooks/usePaddocks';
import { useHerd, useTransferAnimals } from '@/hooks/useAnimals';
import { animalTag, compareByTag, formatAge } from '@/lib/animals';
import { isQueued } from '@/lib/offline-queue';
import { cn } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Loading, LoadingCard } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';

const STATUS_INFO: Record<
  PaddockStatus,
  { label: string; variant: NonNullable<BadgeProps['variant']>; icon: React.ComponentType<{ className?: string }> }
> = {
  AVAILABLE: { label: 'Disponible', variant: 'success', icon: Sprout },
  OCCUPIED: { label: 'Ocupado', variant: 'warning', icon: Trees },
  RESTING: { label: 'Descansando', variant: 'info', icon: Clock },
  CLOSED: { label: 'Cerrado', variant: 'neutral', icon: X },
};

const createSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(120),
  hectares: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  mainForage: z.string().max(80).optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export function PaddocksPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [showForm, setShowForm] = useState(false);
  const [occupyTarget, setOccupyTarget] = useState<Paddock | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);

  const { data: paddocks = [], isLoading } = usePaddocks(farmId);
  const { data: summary } = usePaddockSummary(farmId);
  const createMutation = useCreatePaddock(farmId!);
  const endMutation = useEndOccupation(farmId!);
  const availableMutation = useMarkPaddockAvailable(farmId!);
  const transfer = useTransferAnimals(farmId!);
  const confirm = useConfirm();
  // El hato cacheado sirve para saber quién está en cada potrero sin pedirlo de
  // nuevo (y sin señal): `paddock` viaja en cada animal desde F4.
  const { data: herd } = useHerd(farmId!);

  const createForm = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
  });

  async function handleCreate(values: z.infer<typeof createSchema>) {
    await createMutation.mutateAsync({
      name: values.name,
      hectares: typeof values.hectares === 'number' ? values.hectares : undefined,
      mainForage: values.mainForage || undefined,
      notes: values.notes || undefined,
    });
    createForm.reset();
    setShowForm(false);
    toast.ok('Potrero creado.');
  }

  /**
   * Sacar el grupo cierra la ocupación y, si el ganadero quiere, deja el potrero
   * de verdad vacío. Antes solo cerraba la ficha: el potrero figuraba libre con
   * treinta novillos comiéndose el pasto.
   *
   * Ojo con la palabra: lo que ocupa un potrero es un GRUPO, no un "lote". En
   * la aplicación "lote" ya significa otras dos cosas (el lote de animales de
   * la pantalla Lotes y el lote del frasco de un medicamento), y aquí decir
   * "sacar lote" hacía pensar en la primera.
   */
  async function sacarLote(p: Paddock, occupationId: string) {
    await endMutation.mutateAsync({ occupationId });
    if (p.headCount > 0) {
      const ok = await confirm({
        title: `¿Sacar también a los ${p.headCount} animales?`,
        description:
          `Quedarían sin potrero hasta que los metas en otro. Si los vas a mover a un potrero ` +
          `concreto, es mejor decir que no y trasladarlos desde el potrero de destino.`,
        confirmLabel: 'Sacarlos del potrero',
      });
      if (ok) {
        const animalIds = (herd ?? [])
          .filter((a) => a.isActive && a.paddock?.id === p.id)
          .map((a) => a.id);
        if (animalIds.length) {
          const res = await transfer.mutateAsync({
            animalIds,
            toPaddockId: null,
            reason: `Salida de ${p.name}`,
          });
          toast.ok(
            isQueued(res)
              ? 'Salida guardada sin señal. Se manda sola al reconectar.'
              : `${animalIds.length} animales salieron de ${p.name}.`,
          );
        }
      }
    }
  }

  return (
    <PageContainer>
      <PageHeader
        icon={Trees}
        title="Potreros"
        description="El pasto y quién se lo está comiendo: ocupación, descanso y rotación de los grupos."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nuevo potrero
          </Button>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Total" value={summary?.totals.total ?? 0} icon={Trees} tone="slate" />
        <StatCard label="Disponibles" value={summary?.totals.available ?? 0} icon={Sprout} tone="primary" />
        <StatCard
          label="Cabezas en potrero"
          value={summary?.totals.heads ?? 0}
          icon={Beef}
          tone="amber"
          hint={
            summary?.totals.headsPerHectare != null
              ? `${summary.totals.headsPerHectare.toFixed(2)} por hectárea`
              : undefined
          }
        />
        <StatCard label="Hectáreas totales" value={summary?.totals.hectares.toFixed(1) ?? '0.0'} icon={Sprout} tone="blue" />
      </div>

      {summary && summary.overgrazed.length > 0 && (
        <Card className="flex items-start gap-3 border-amber-500/30 bg-amber-500/10 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="text-sm text-amber-800 dark:text-amber-300">
            <p className="mb-1 font-semibold">Alerta de sobrepastoreo</p>
            <ul className="space-y-0.5">
              {summary.overgrazed.map((o) => (
                <li key={o.paddockId}>
                  <strong>{o.paddockName}</strong>: {o.daysOver} día{o.daysOver === 1 ? '' : 's'} sobre el plan ({o.plannedDays} planificados).
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}

      {/* Form crear */}
      {showForm && (
        <Card>
          <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Nuevo potrero</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Nombre *" error={createForm.formState.errors.name?.message}>
                <Input {...createForm.register('name')} placeholder="Potrero El Roble" />
              </Field>
              <Field label="Hectáreas">
                <Input type="number" inputMode="decimal" step="0.01" min="0" {...createForm.register('hectares')} />
              </Field>
              <Field label="Forraje principal">
                <Input {...createForm.register('mainForage')} placeholder="Brachiaria" />
              </Field>
            </div>
            <Field label="Notas">
              <Input {...createForm.register('notes')} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Guardando…' : 'Crear potrero'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Lista de potreros */}
      {isLoading ? (
        <LoadingCard label="Cargando los potreros…" />
      ) : paddocks.length === 0 ? (
        <EmptyState icon={Trees} title="Aún no hay potreros registrados." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {paddocks.map((p) => {
            const info = STATUS_INFO[p.status];
            const StatusIcon = info.icon;
            const current = p.occupations?.[0];
            const elapsed = current
              ? Math.floor(
                  (Date.now() - new Date(current.startDate).getTime()) / 86_400_000,
                )
              : null;
            const over = elapsed != null && current && elapsed > current.plannedDays;
            return (
              <Card key={p.id} className="p-4 transition-shadow hover:shadow-md">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-foreground">{p.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {p.hectares ? `${p.hectares} ha · ` : ''}
                      {p.mainForage ?? 'Sin forraje definido'}
                    </p>
                  </div>
                  <Badge variant={info.variant}>
                    <StatusIcon className="h-3 w-3" />
                    {info.label}
                  </Badge>
                </div>

                {/* El conteo es real: sale de los animales, no de un campo escrito a mano */}
                <button
                  type="button"
                  onClick={() => setAbierto(abierto === p.id ? null : p.id)}
                  className="mb-2 flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    <Beef className="h-4 w-4 text-primary" />
                    {p.headCount} {p.headCount === 1 ? 'cabeza' : 'cabezas'}
                  </span>
                  <span className="text-muted-foreground">
                    {abierto === p.id ? 'Ocultar' : 'Ver quiénes'}
                  </span>
                </button>

                {abierto === p.id && <ListaDelPotrero farmId={farmId!} paddock={p} />}

                {current && (
                  <div
                    className={
                      over
                        ? 'mb-3 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-sm text-rose-700 dark:text-rose-400'
                        : 'mb-3 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-sm text-amber-700 dark:text-amber-400'
                    }
                  >
                    <strong>Día {elapsed}</strong> / {current.plannedDays}{' '}
                    {current.batchLabel && `· ${current.batchLabel}`}
                    {over && ' · Sobrepastoreo'}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-2">
                  {p.status !== 'CLOSED' && (
                    <Button size="sm" variant="outline" onClick={() => setOccupyTarget(p)}>
                      {p.headCount > 0 ? 'Meter más animales' : 'Meter animales'}
                    </Button>
                  )}
                  {p.status === 'OCCUPIED' && current && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void sacarLote(p, current.id)}
                      disabled={endMutation.isPending}
                    >
                      Sacar el grupo
                    </Button>
                  )}
                  {p.status === 'RESTING' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => availableMutation.mutate(p.id)}
                      disabled={availableMutation.isPending}
                    >
                      Marcar disponible
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {occupyTarget && (
        <OcuparDialog
          farmId={farmId!}
          paddock={occupyTarget}
          onClose={() => setOccupyTarget(null)}
        />
      )}
    </PageContainer>
  );
}

/** Los animales que hay dentro, con enlace a su ficha. */
function ListaDelPotrero({ farmId, paddock }: { farmId: string; paddock: Paddock }) {
  const { data, isLoading } = usePaddockAnimals(farmId, paddock.id);

  if (isLoading) {
    return <Loading label="Cargando…" className="mb-2 py-2" />;
  }
  if (!data?.length) {
    return (
      <p className="mb-2 py-2 text-center text-sm text-muted-foreground">
        No hay ningún animal en este potrero.
      </p>
    );
  }
  return (
    <ul className="mb-2 max-h-48 divide-y divide-border overflow-auto rounded-lg border border-border">
      {data.map((a) => (
        <li key={a.id}>
          <Link
            to={`/farms/${farmId}/animals/${a.id}`}
            className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted"
          >
            <span className="font-medium text-foreground">
              {a.officialTag ?? a.privateTag ?? '(sin chapeta)'}
            </span>
            {a.name && <span className="truncate text-muted-foreground">· {a.name}</span>}
            <span className="ml-auto shrink-0 text-muted-foreground">
              {formatAge(a.birthDate)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Meter animales al potrero.
 *
 * Antes esto era "cabezas: 30" y "lote: vacas paridas", los dos a mano y los
 * dos mentira a los tres días. Ahora se eligen los animales de verdad: se
 * trasladan (queda el historial en `animal_movements`) y la ocupación se abre
 * con el conteo que salga de ahí.
 */
function OcuparDialog({
  farmId,
  paddock,
  onClose,
}: {
  farmId: string;
  paddock: Paddock;
  onClose: () => void;
}) {
  const { data: herd } = useHerd(farmId);
  const transfer = useTransferAnimals(farmId);
  const occupy = useStartOccupation(farmId);

  const [startDate, setStartDate] = useState(todayLocalISO());
  const [plannedDays, setPlannedDays] = useState('30');
  const [notes, setNotes] = useState('');
  const [q, setQ] = useState('');
  const [origen, setOrigen] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());

  const activos = useMemo(
    () => (herd ?? []).filter((a) => a.isActive).sort(compareByTag),
    [herd],
  );
  const yaDentro = useMemo(
    () => activos.filter((a) => a.paddock?.id === paddock.id).length,
    [activos, paddock.id],
  );

  // Potreros de donde se puede traer ganado, sacados del propio hato: si un
  // potrero está vacío no tiene sentido ofrecerlo como origen.
  const origenes = useMemo(() => {
    const m = new Map<string, { id: string; name: string; n: number }>();
    for (const a of activos) {
      if (!a.paddock || a.paddock.id === paddock.id) continue;
      const e = m.get(a.paddock.id) ?? { id: a.paddock.id, name: a.paddock.name, n: 0 };
      e.n++;
      m.set(a.paddock.id, e);
    }
    return [...m.values()].sort((x, y) => x.name.localeCompare(y.name, 'es'));
  }, [activos, paddock.id]);

  const candidatos = useMemo(() => {
    let list = activos.filter((a) => a.paddock?.id !== paddock.id);
    if (origen === 'SIN_POTRERO') list = list.filter((a) => !a.paddock);
    else if (origen) list = list.filter((a) => a.paddock?.id === origen);
    const t = q.trim().toLowerCase();
    if (t) {
      list = list.filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(t),
      );
    }
    return list;
  }, [activos, paddock.id, origen, q]);

  function toggle(id: string) {
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    const animalIds = [...sel];
    const dias = Number(plannedDays);
    if (!Number.isFinite(dias) || dias < 1) {
      toast.error('Los días planificados tienen que ser al menos 1.');
      return;
    }
    try {
      if (animalIds.length) {
        await transfer.mutateAsync({
          animalIds,
          toPaddockId: paddock.id,
          reason: `Entrada a ${paddock.name}`,
          movedAt: startDate,
        });
      }
      await occupy.mutateAsync({
        paddockId: paddock.id,
        startDate,
        plannedDays: dias,
        headCount: yaDentro + animalIds.length,
        notes: notes.trim() || undefined,
      });
      toast.ok(
        animalIds.length
          ? `${animalIds.length} ${animalIds.length === 1 ? 'animal entró' : 'animales entraron'} a ${paddock.name}.`
          : `${paddock.name} queda ocupado.`,
      );
      onClose();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'No se pudo ocupar el potrero.');
    }
  }

  const trabajando = transfer.isPending || occupy.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <Card className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="border-b border-border p-5">
          <h2 className="text-base font-semibold text-foreground">
            Meter animales en <span className="text-primary">{paddock.name}</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hoy hay {yaDentro} {yaDentro === 1 ? 'animal' : 'animales'} dentro. Los que elijas aquí
            se trasladan y quedan apuntados.
          </p>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Entran el día">
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label="Días planificados">
              <Input
                type="number"
                inputMode="numeric"
                min="1"
                value={plannedDays}
                onChange={(e) => setPlannedDays(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar chapeta o nombre…"
                className="pl-9"
              />
            </div>
            <Select value={origen} onChange={(e) => setOrigen(e.target.value)} aria-label="Traer desde">
              <option value="">Traer de cualquier parte</option>
              <option value="SIN_POTRERO">Los que no tienen potrero</option>
              {origenes.map((o) => (
                <option key={o.id} value={o.id}>
                  Traer de {o.name} ({o.n})
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSel((prev) => {
                const next = new Set(prev);
                candidatos.forEach((a) => next.add(a.id));
                return next;
              })}
            >
              Elegir los {candidatos.length} que se ven
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setSel(new Set())}>
              Limpiar
            </Button>
            <span className="text-sm text-muted-foreground">
              {sel.size} elegido{sel.size === 1 ? '' : 's'}
            </span>
          </div>

          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            {candidatos.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No hay animales fuera de este potrero con ese filtro.
              </p>
            ) : (
              candidatos.map((a) => {
                const checked = sel.has(a.id);
                return (
                  <label
                    key={a.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-0',
                      checked ? 'bg-primary/10' : 'hover:bg-muted',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(a.id)}
                      className="h-5 w-5 rounded border-input text-primary"
                    />
                    <span className="font-medium text-foreground">{animalTag(a)}</span>
                    {a.name && <span className="truncate text-muted-foreground">· {a.name}</span>}
                    <span className="ml-auto shrink-0 text-muted-foreground">
                      {a.paddock?.name ?? 'Sin potrero'}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          <Field label="Notas">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-border p-5">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={trabajando}>
            {trabajando ? 'Guardando…' : 'Ocupar potrero'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
