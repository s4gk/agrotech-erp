import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Syringe,
  Stethoscope,
  AlertTriangle,
  Search,
  CheckCircle2,
  Bell,
  Droplet,
  Beef as BeefIcon,
} from 'lucide-react';
import { useAnimals } from '@/hooks/useAnimals';
import {
  useRegisterVaccination,
  useRegisterTreatment,
  useWithholdAlerts,
} from '@/hooks/useHealth';
import { useNotifications, useRecomputeAlerts } from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { parseLocalDate, todayLocalISO } from '@/lib/dates';

type Tab = 'alerts' | 'vaccinate' | 'treat';

const vaccinationSchema = z.object({
  vaccine: z.string().min(2, 'Requerido').max(120),
  lotNumber: z.string().max(80).optional().or(z.literal('')),
  doseMl: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Debe ser > 0'),
  route: z.string().min(2, 'Requerido'),
  applicationDate: z.string().min(8, 'Fecha requerida'),
  milkWithholdDays: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  meatWithholdDays: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  veterinarian: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});
type VaccinationForm = z.infer<typeof vaccinationSchema>;

const treatmentSchema = z.object({
  animalId: z.string().uuid('Selecciona un animal'),
  diagnosis: z.string().min(2, 'Requerido').max(255),
  medication: z.string().min(2, 'Requerido').max(255),
  doseMl: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Debe ser > 0'),
  route: z.string().min(2, 'Requerido'),
  durationDays: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v >= 1, 'Mínimo 1'),
  startDate: z.string().min(8, 'Fecha requerida'),
  milkWithholdDays: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  meatWithholdDays: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  veterinarian: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});
type TreatmentForm = z.infer<typeof treatmentSchema>;

const ROUTES = ['Subcutánea', 'Intramuscular', 'Oral', 'Intranasal', 'Intravenosa'];

export function HealthPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [tab, setTab] = useState<Tab>('alerts');

  return (
    <PageContainer>
      <PageHeader
        icon={Syringe}
        title="Salud animal"
        description="Vacunaciones, tratamientos y alertas sanitarias"
      />

      <div className="flex gap-1 border-b border-border">
        <TabButton
          active={tab === 'alerts'}
          onClick={() => setTab('alerts')}
          icon={Bell}
          label="Alertas"
        />
        <TabButton
          active={tab === 'vaccinate'}
          onClick={() => setTab('vaccinate')}
          icon={Syringe}
          label="Vacunar"
        />
        <TabButton
          active={tab === 'treat'}
          onClick={() => setTab('treat')}
          icon={Stethoscope}
          label="Tratar"
        />
      </div>

      {tab === 'alerts' && <AlertsPanel farmId={farmId!} />}
      {tab === 'vaccinate' && <VaccinationForm farmId={farmId!} />}
      {tab === 'treat' && <TreatmentForm farmId={farmId!} />}
    </PageContainer>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors -mb-px',
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

// ─── ALERTS PANEL ────────────────────────────────────────────────────────────

function AlertsPanel({ farmId }: { farmId: string }) {
  const withhold = useWithholdAlerts();
  const notifications = useNotifications({ limit: 100 });
  const recompute = useRecomputeAlerts();

  const farmAlerts = useMemo(() => {
    const items = notifications.data?.data ?? [];
    return items.filter((n) => !n.farmId || n.farmId === farmId);
  }, [notifications.data, farmId]);

  const sanitaryTypes = new Set([
    'WITHHOLD_ENDING',
    'WITHHOLD_ACTIVE',
    'VACCINE_DUE',
    'TREATMENT_FOLLOW_UP',
  ]);
  const sanitaryAlerts = farmAlerts.filter((n) => sanitaryTypes.has(n.type));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => recompute.mutate()}
          disabled={recompute.isPending}
        >
          {recompute.isPending ? 'Recalculando...' : '↻ Recalcular alertas'}
        </Button>
      </div>

      {/* Carencias activas */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-foreground">
          <Droplet className="h-4 w-4 text-amber-500" />
          Períodos de retiro activos
          {withhold.data && (
            <span className="text-xs font-normal text-muted-foreground">
              ({withhold.data.length})
            </span>
          )}
        </h2>

        {withhold.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : !withhold.data?.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No hay animales en período de retiro.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {withhold.data.map((a) => {
              const tag = a.officialTag ?? a.privateTag ?? a.name ?? a.id.slice(0, 8);
              return (
                <li key={a.id} className="flex items-center justify-between py-3 text-sm">
                  <Link
                    to={`/farms/${farmId}/animals/${a.id}`}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {tag}
                    {a.name && <span className="font-normal text-muted-foreground"> · {a.name}</span>}
                  </Link>
                  <div className="flex items-center gap-3 text-xs">
                    {a.milkWithholdUntil && (
                      <Badge variant="info">
                        <Droplet className="h-3 w-3" /> Leche hasta{' '}
                        {parseLocalDate(a.milkWithholdUntil).toLocaleDateString('es-CO')}
                      </Badge>
                    )}
                    {a.meatWithholdUntil && (
                      <Badge variant="danger">
                        <BeefIcon className="h-3 w-3" /> Carne hasta{' '}
                        {parseLocalDate(a.meatWithholdUntil).toLocaleDateString('es-CO')}
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Alertas del sistema (sanitarias) */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-foreground">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Alertas sanitarias del sistema
          <span className="text-xs font-normal text-muted-foreground">({sanitaryAlerts.length})</span>
        </h2>
        {notifications.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : sanitaryAlerts.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No hay alertas sanitarias pendientes.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {sanitaryAlerts.map((n) => (
              <li key={n.id} className="py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-sm font-medium',
                        n.severity === 'WARNING' || n.severity === 'CRITICAL'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-foreground',
                      )}
                    >
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{n.message}</p>
                  </div>
                  {n.link && (
                    <Link
                      to={n.link}
                      className="whitespace-nowrap text-xs font-medium text-primary"
                    >
                      Ver →
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ─── VACCINATION FORM ────────────────────────────────────────────────────────

function VaccinationForm({ farmId }: { farmId: string }) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data } = useAnimals(farmId, { limit: 500, search: debounced || undefined });
  const animals = data?.data ?? [];

  const mutation = useRegisterVaccination();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<VaccinationForm>({
    resolver: zodResolver(vaccinationSchema),
    defaultValues: {
      applicationDate: todayLocalISO(),
      route: 'Subcutánea',
    },
  });

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(animals.map((a) => a.id)));
  }
  function clearAll() {
    setSelected(new Set());
  }

  async function onSubmit(values: VaccinationForm) {
    if (selected.size === 0) return;
    await mutation.mutateAsync({
      animalIds: Array.from(selected),
      vaccine: values.vaccine,
      lotNumber: values.lotNumber || undefined,
      doseMl: values.doseMl,
      route: values.route,
      applicationDate: values.applicationDate,
      milkWithholdDays: values.milkWithholdDays,
      meatWithholdDays: values.meatWithholdDays,
      veterinarian: values.veterinarian || undefined,
      notes: values.notes || undefined,
    });
    setSuccessMsg(`✓ Se registró la vacunación en ${selected.size} animal${selected.size === 1 ? '' : 'es'}.`);
    reset({
      vaccine: '',
      lotNumber: '',
      doseMl: undefined as unknown as number,
      route: 'Subcutánea',
      applicationDate: todayLocalISO(),
      milkWithholdDays: undefined,
      meatWithholdDays: undefined,
      veterinarian: '',
      notes: '',
    });
    setSelected(new Set());
    setTimeout(() => setSuccessMsg(null), 4000);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <Card className="p-5">
        <h2 className="mb-3 flex items-center justify-between font-semibold text-foreground">
          <span className="flex items-center gap-2">
            <BeefIcon className="h-4 w-4 text-primary" />
            Animales a vacunar
          </span>
          <span className="text-sm font-normal text-muted-foreground">
            {selected.size} seleccionado{selected.size === 1 ? '' : 's'}
          </span>
        </h2>

        <div className="mb-3 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar chapeta o nombre…"
              className="pl-9"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={selectAll}>
            Seleccionar todos
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={clearAll}>
            Limpiar
          </Button>
        </div>

        <div className="max-h-60 overflow-auto rounded-lg border border-border">
          {animals.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados</p>
          ) : (
            animals.map((a) => {
              const tag = a.officialTag ?? a.privateTag ?? '(sin chapeta)';
              const checked = selected.has(a.id);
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
                    className="h-4 w-4 rounded border-input text-primary"
                  />
                  <span className="font-medium text-foreground">{tag}</span>
                  {a.name && <span className="text-muted-foreground">· {a.name}</span>}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {a.sex === 'FEMALE' ? 'Hembra' : 'Macho'} {a.breed ? `· ${a.breed}` : ''}
                  </span>
                </label>
              );
            })
          )}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-semibold text-foreground">Datos de la vacunación</h2>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Vacuna *" error={errors.vaccine?.message}>
            <Input {...register('vaccine')} placeholder="Ej: Fiebre Aftosa" />
          </Field>
          <Field label="Lote">
            <Input {...register('lotNumber')} placeholder="LOTE-2026-001" />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Dosis (ml) *" error={errors.doseMl?.message}>
            <Input type="number" step="0.1" min="0" {...register('doseMl')} />
          </Field>
          <Field label="Vía *">
            <Select {...register('route')}>
              {ROUTES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha *">
            <Input type="date" {...register('applicationDate')} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Retiro leche (días)">
            <Input type="number" min="0" {...register('milkWithholdDays')} placeholder="0" />
          </Field>
          <Field label="Retiro carne (días)">
            <Input type="number" min="0" {...register('meatWithholdDays')} placeholder="0" />
          </Field>
        </div>

        <Field label="Veterinario">
          <Input {...register('veterinarian')} placeholder="Dr. Carlos Pérez" />
        </Field>

        <Field label="Notas">
          <Textarea {...register('notes')} rows={2} placeholder="Observaciones del aplicador" />
        </Field>
      </Card>

      {mutation.isError && (
        <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          No se pudo registrar la vacunación. Verifica los datos.
        </p>
      )}
      {successMsg && (
        <p className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
          <CheckCircle2 className="h-4 w-4" />
          {successMsg}
        </p>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={selected.size === 0 || mutation.isPending}>
          {mutation.isPending
            ? 'Registrando…'
            : selected.size === 0
            ? 'Selecciona animales primero'
            : `Registrar vacunación en ${selected.size} animal${selected.size === 1 ? '' : 'es'}`}
        </Button>
      </div>
    </form>
  );
}

// ─── TREATMENT FORM ──────────────────────────────────────────────────────────

function TreatmentForm({ farmId }: { farmId: string }) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data } = useAnimals(farmId, { limit: 500, search: debounced || undefined });
  const animals = data?.data ?? [];

  const mutation = useRegisterTreatment();
  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } =
    useForm<TreatmentForm>({
      resolver: zodResolver(treatmentSchema),
      defaultValues: {
        startDate: todayLocalISO(),
        route: 'Intramuscular',
        durationDays: 3,
      },
    });
  const animalId = watch('animalId');
  const selectedAnimal = animals.find((a) => a.id === animalId);

  async function onSubmit(values: TreatmentForm) {
    await mutation.mutateAsync({
      animalId: values.animalId,
      diagnosis: values.diagnosis,
      medication: values.medication,
      doseMl: values.doseMl,
      route: values.route,
      durationDays: values.durationDays,
      startDate: values.startDate,
      milkWithholdDays: values.milkWithholdDays,
      meatWithholdDays: values.meatWithholdDays,
      veterinarian: values.veterinarian || undefined,
      notes: values.notes || undefined,
    });
    setSuccessMsg('✓ Tratamiento registrado.');
    reset({
      animalId: '',
      diagnosis: '',
      medication: '',
      doseMl: undefined as unknown as number,
      route: 'Intramuscular',
      durationDays: 3,
      startDate: todayLocalISO(),
      milkWithholdDays: undefined,
      meatWithholdDays: undefined,
      veterinarian: '',
      notes: '',
    });
    setTimeout(() => setSuccessMsg(null), 4000);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-foreground">
          <BeefIcon className="h-4 w-4 text-primary" />
          Animal a tratar *
        </h2>
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar chapeta o nombre…"
            className="pl-9"
          />
        </div>

        <div className="max-h-48 overflow-auto rounded-lg border border-border">
          {animals.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados</p>
          ) : (
            animals.map((a) => {
              const tag = a.officialTag ?? a.privateTag ?? '(sin chapeta)';
              const selected = a.id === animalId;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setValue('animalId', a.id, { shouldValidate: true })}
                  className={cn(
                    'flex w-full items-center gap-3 border-b border-border/60 px-3 py-2 text-left text-sm last:border-0',
                    selected ? 'bg-primary/10' : 'hover:bg-muted',
                  )}
                >
                  <span className="font-medium text-foreground">{tag}</span>
                  {a.name && <span className="text-muted-foreground">· {a.name}</span>}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {a.sex === 'FEMALE' ? 'Hembra' : 'Macho'}
                  </span>
                </button>
              );
            })
          )}
        </div>
        {errors.animalId && (
          <p className="mt-2 text-xs text-destructive">{errors.animalId.message}</p>
        )}
        {selectedAnimal && (
          <p className="mt-2 text-xs text-primary">
            Tratando a:{' '}
            <strong>
              {selectedAnimal.officialTag ?? selectedAnimal.privateTag ?? selectedAnimal.id.slice(0, 8)}
            </strong>{' '}
            {selectedAnimal.name && `· ${selectedAnimal.name}`}
          </p>
        )}
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-semibold text-foreground">Diagnóstico y medicación</h2>
        <Field label="Diagnóstico *" error={errors.diagnosis?.message}>
          <Input {...register('diagnosis')} placeholder="Mastitis aguda" />
        </Field>
        <Field label="Medicación *" error={errors.medication?.message}>
          <Input {...register('medication')} placeholder="Oxitetraciclina 200 mg/ml" />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Field label="Dosis (ml) *">
            <Input type="number" step="0.1" min="0" {...register('doseMl')} />
          </Field>
          <Field label="Vía *">
            <Select {...register('route')}>
              {ROUTES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label="Duración (días) *">
            <Input type="number" min="1" {...register('durationDays')} />
          </Field>
          <Field label="Inicio *">
            <Input type="date" {...register('startDate')} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Retiro leche post-tratamiento (días)">
            <Input type="number" min="0" {...register('milkWithholdDays')} placeholder="0" />
          </Field>
          <Field label="Retiro carne post-tratamiento (días)">
            <Input type="number" min="0" {...register('meatWithholdDays')} placeholder="0" />
          </Field>
        </div>

        <Field label="Veterinario">
          <Input {...register('veterinarian')} />
        </Field>

        <Field label="Notas clínicas">
          <Textarea {...register('notes')} rows={2} />
        </Field>
      </Card>

      {mutation.isError && (
        <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          No se pudo registrar el tratamiento.
        </p>
      )}
      {successMsg && (
        <p className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
          <CheckCircle2 className="h-4 w-4" />
          {successMsg}
        </p>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Registrando…' : 'Registrar tratamiento'}
        </Button>
      </div>
    </form>
  );
}
