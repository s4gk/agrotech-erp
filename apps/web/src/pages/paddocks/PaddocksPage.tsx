import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
} from 'lucide-react';
import {
  usePaddocks,
  usePaddockSummary,
  useCreatePaddock,
  useStartOccupation,
  useEndOccupation,
  useMarkPaddockAvailable,
  type Paddock,
  type PaddockStatus,
} from '@/hooks/usePaddocks';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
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

const occupySchema = z.object({
  paddockId: z.string().uuid(),
  startDate: z.string().min(8),
  plannedDays: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v >= 1, 'Mínimo 1 día'),
  headCount: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  batchLabel: z.string().max(80).optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

export function PaddocksPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [showForm, setShowForm] = useState(false);
  const [occupyTarget, setOccupyTarget] = useState<Paddock | null>(null);

  const { data: paddocks = [], isLoading } = usePaddocks(farmId);
  const { data: summary } = usePaddockSummary(farmId);
  const createMutation = useCreatePaddock(farmId!);
  const occupyMutation = useStartOccupation(farmId!);
  const endMutation = useEndOccupation(farmId!);
  const availableMutation = useMarkPaddockAvailable(farmId!);

  const createForm = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
  });
  const occupyForm = useForm<z.infer<typeof occupySchema>>({
    resolver: zodResolver(occupySchema),
    defaultValues: { startDate: todayLocalISO(), plannedDays: 30 },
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
  }

  async function handleOccupy(values: z.infer<typeof occupySchema>) {
    if (!occupyTarget) return;
    await occupyMutation.mutateAsync({
      paddockId: occupyTarget.id,
      startDate: values.startDate,
      plannedDays: values.plannedDays,
      headCount: typeof values.headCount === 'number' ? values.headCount : undefined,
      batchLabel: values.batchLabel || undefined,
      notes: values.notes || undefined,
    });
    occupyForm.reset({ startDate: todayLocalISO(), plannedDays: 30 });
    setOccupyTarget(null);
  }

  return (
    <PageContainer>
      <PageHeader
        icon={Trees}
        title="Potreros"
        description="Gestión del recurso forrajero y rotación de lotes."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link to={`/farms/${farmId}/map`}>Ver en el mapa</Link>
            </Button>
            <Button onClick={() => setShowForm((v) => !v)}>
              <Plus className="h-4 w-4" />
              Nuevo potrero
            </Button>
          </div>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Total" value={summary?.totals.total ?? 0} icon={Trees} tone="slate" />
        <StatCard label="Disponibles" value={summary?.totals.available ?? 0} icon={Sprout} tone="primary" />
        <StatCard label="Ocupados" value={summary?.totals.occupied ?? 0} icon={Trees} tone="amber" />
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
            <h2 className="font-semibold text-foreground">Nuevo potrero</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Nombre *" error={createForm.formState.errors.name?.message}>
                <Input {...createForm.register('name')} placeholder="Potrero El Roble" />
              </Field>
              <Field label="Hectáreas">
                <Input type="number" step="0.01" min="0" {...createForm.register('hectares')} />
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
        <Card className="p-6 text-center text-sm text-muted-foreground">Cargando…</Card>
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
                <div className="mb-3 flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-foreground">{p.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {p.hectares ? `${p.hectares} ha · ` : ''}
                      {p.mainForage ?? 'Sin forraje definido'}
                    </p>
                  </div>
                  <Badge variant={info.variant}>
                    <StatusIcon className="h-3 w-3" />
                    {info.label}
                  </Badge>
                </div>

                {current && (
                  <div
                    className={
                      over
                        ? 'mb-3 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-400'
                        : 'mb-3 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-400'
                    }
                  >
                    <strong>Día {elapsed}</strong> / {current.plannedDays}{' '}
                    {current.batchLabel && `· ${current.batchLabel}`}
                    {current.headCount && ` · ${current.headCount} cabezas`}
                    {over && ' · Sobrepastoreo'}
                  </div>
                )}

                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="ghost" asChild>
                    <Link to={`/farms/${farmId}/map?paddock=${p.id}`}>Ver en mapa</Link>
                  </Button>
                  {p.status === 'AVAILABLE' && (
                    <Button size="sm" variant="outline" onClick={() => setOccupyTarget(p)}>
                      Ocupar
                    </Button>
                  )}
                  {p.status === 'OCCUPIED' && current && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => endMutation.mutate({ occupationId: current.id })}
                      disabled={endMutation.isPending}
                    >
                      Sacar lote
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

      {/* Modal ocupar */}
      {occupyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md shadow-xl">
            <form onSubmit={occupyForm.handleSubmit(handleOccupy)} className="space-y-3 p-5">
              <h2 className="font-semibold text-foreground">
                Ocupar potrero <span className="text-primary">{occupyTarget.name}</span>
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Inicio *">
                  <Input type="date" {...occupyForm.register('startDate')} />
                </Field>
                <Field label="Días planificados *">
                  <Input type="number" min="1" {...occupyForm.register('plannedDays')} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Cabezas">
                  <Input type="number" min="0" {...occupyForm.register('headCount')} />
                </Field>
                <Field label="Lote">
                  <Input {...occupyForm.register('batchLabel')} placeholder="Vacas paridas" />
                </Field>
              </div>
              <Field label="Notas">
                <Input {...occupyForm.register('notes')} />
              </Field>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => setOccupyTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={occupyMutation.isPending}>
                  {occupyMutation.isPending ? 'Guardando…' : 'Ocupar potrero'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
