import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Heart,
  Calendar as CalendarIcon,
  ChartLine,
  Search,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  PlusCircle,
} from 'lucide-react';
import { useAnimals } from '@/hooks/useAnimals';
import {
  useRegisterReproductiveEvent,
  useReproductiveKpis,
  type ReproductiveEventType,
} from '@/hooks/useReproduction';
import { useNotifications } from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { todayLocalISO } from '@/lib/dates';

type Tab = 'register' | 'calendar' | 'kpis';

const EVENT_LABELS: Record<ReproductiveEventType, string> = {
  HEAT: 'Celo',
  INSEMINATION: 'Inseminación (IA)',
  NATURAL_MATING: 'Monta natural',
  PREGNANCY_DIAGNOSIS: 'Diagnóstico de gestación',
  BIRTH: 'Parto',
  DRYING: 'Secado',
};

const schema = z.object({
  animalId: z.string().uuid('Selecciona un animal'),
  eventType: z.enum([
    'HEAT',
    'INSEMINATION',
    'NATURAL_MATING',
    'PREGNANCY_DIAGNOSIS',
    'BIRTH',
    'DRYING',
  ]),
  eventDate: z.string().min(8, 'Fecha requerida'),
  sireReference: z.string().optional().or(z.literal('')),
  technician: z.string().optional().or(z.literal('')),
  pregnancyConfirmed: z.boolean().optional(),
  diagnosisMethod: z.string().optional().or(z.literal('')),
  birthType: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});
type FormValues = z.infer<typeof schema>;

export function ReproductionPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [tab, setTab] = useState<Tab>('kpis');

  return (
    <PageContainer>
      <PageHeader
        icon={Heart}
        title="Reproducción"
        description="Registro de eventos, calendario y KPIs reproductivos del hato."
      />

      <div className="flex gap-1 border-b border-border">
        <TabButton active={tab === 'kpis'} onClick={() => setTab('kpis')} icon={ChartLine} label="KPIs" />
        <TabButton
          active={tab === 'calendar'}
          onClick={() => setTab('calendar')}
          icon={CalendarIcon}
          label="Calendario"
        />
        <TabButton
          active={tab === 'register'}
          onClick={() => setTab('register')}
          icon={PlusCircle}
          label="Registrar evento"
        />
      </div>

      {tab === 'kpis' && <KpisPanel farmId={farmId!} />}
      {tab === 'calendar' && <CalendarPanel farmId={farmId!} />}
      {tab === 'register' && <EventForm farmId={farmId!} />}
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

// ─── KPIs ────────────────────────────────────────────────────────────────────

function KpisPanel({ farmId }: { farmId: string }) {
  const { data, isLoading } = useReproductiveKpis(farmId);

  const cards = [
    {
      label: 'IEP (días)',
      value: data?.iepDays,
      hint: 'Intervalo entre partos. Ideal: 365–420 días.',
      formatter: (v: number) => Math.round(v).toString(),
      variant:
        data?.iepDays != null && data.iepDays > 420
          ? ('danger' as const)
          : ('success' as const),
    },
    {
      label: 'Días abiertos',
      value: data?.openDays,
      hint: 'Días entre parto y nueva preñez confirmada. Ideal: 80–120.',
      formatter: (v: number) => Math.round(v).toString(),
      variant:
        data?.openDays != null && data.openDays > 150
          ? ('warning' as const)
          : ('success' as const),
    },
    {
      label: 'Tasa de preñez 1er servicio',
      value: data?.pregnancyRateFirstService,
      hint: 'Hembras gestantes con la primera IA / monta. Ideal: >50%.',
      formatter: (v: number) => `${v}%`,
      variant:
        data?.pregnancyRateFirstService != null && data.pregnancyRateFirstService < 40
          ? ('danger' as const)
          : ('success' as const),
    },
    {
      label: 'Eficiencia reproductiva',
      value: data?.reproductiveEfficiency,
      hint: 'Porcentaje (365 / IEP × 100). Ideal: >85%.',
      formatter: (v: number) => `${v}%`,
      variant:
        data?.reproductiveEfficiency != null && data.reproductiveEfficiency < 75
          ? ('warning' as const)
          : ('success' as const),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label} className="p-5 transition-shadow hover:shadow-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {isLoading
                ? <span className="text-base text-muted-foreground">—</span>
                : card.value == null
                ? <span className="text-base text-muted-foreground">Sin datos</span>
                : card.formatter(card.value)}
            </p>
            <p className="mt-2 text-sm leading-snug text-muted-foreground">{card.hint}</p>
            {card.value != null && (
              <Badge variant={card.variant} className="mt-2">
                {card.label.includes('IEP') || card.label.includes('Días') ? 'Valor actual' : 'Eficiencia'}
              </Badge>
            )}
          </Card>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Se analizaron <strong>{data?.animalsAnalyzed ?? 0}</strong> hembras del hato.
        Los KPIs requieren al menos un parto registrado y eventos posteriores para empezar a tener valor.
      </p>
    </div>
  );
}

// ─── CALENDAR ────────────────────────────────────────────────────────────────

function CalendarPanel({ farmId }: { farmId: string }) {
  const { data: notifications } = useNotifications({ limit: 200 });
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });

  const events = useMemo(() => {
    const items = notifications?.data ?? [];
    const byDate: Record<string, Array<{ id: string; kind: 'heat' | 'birth'; title: string; animalId: string | null; link: string | null }>> = {};
    for (const n of items) {
      if (n.farmId && n.farmId !== farmId) continue;
      let kind: 'heat' | 'birth' | null = null;
      if (n.type === 'BIRTH_EXPECTED') kind = 'birth';
      else if (n.type === 'HEAT_EXPECTED') kind = 'heat';
      if (!kind) continue;
      // Parsear fecha del dedupeKey (formato yyyy-mm-dd al final)
      const date = (n.message.match(/\d{4}-\d{2}-\d{2}/)?.[0]
        ?? deriveExpectedDateFromMessage(n.message))
        ?? n.createdAt.slice(0, 10);
      byDate[date] ??= [];
      byDate[date].push({
        id: n.id,
        kind,
        title: n.title,
        animalId: n.animalId,
        link: n.link,
      });
    }
    return byDate;
  }, [notifications, farmId]);

  const monthLabel = cursor.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const firstDayOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const lastDayOfMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const startWeekday = firstDayOfMonth.getDay(); // 0=Sun
  const daysInMonth = lastDayOfMonth.getDate();
  const cells: Array<{ date: string; day: number } | null> = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(cursor.getFullYear(), cursor.getMonth(), d);
    cells.push({ date: dt.toISOString().slice(0, 10), day: d });
  }

  const today = todayLocalISO();

  return (
    <div className="space-y-4">
      <Card className="flex items-center justify-between p-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          aria-label="Mes anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="font-semibold capitalize text-foreground">{monthLabel}</h2>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </Card>

      <Card className="overflow-hidden p-2">
        <div className="grid grid-cols-7 gap-1 px-1 pb-1 text-sm font-semibold text-muted-foreground">
          {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => (
            <div key={d} className="text-center">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={idx} className="aspect-square" />;
            const evts = events[cell.date] ?? [];
            const isToday = cell.date === today;
            return (
              <div
                key={idx}
                className={cn(
                  'aspect-square overflow-hidden rounded-md border p-1.5 text-sm',
                  isToday
                    ? 'border-primary/40 bg-primary/10'
                    : evts.length > 0
                    ? 'border-amber-500/30 bg-amber-500/10'
                    : 'border-border bg-card',
                )}
              >
                <div className="font-semibold text-foreground">{cell.day}</div>
                <div className="mt-1 space-y-0.5">
                  {evts.slice(0, 2).map((e) => (
                    <Link
                      key={e.id}
                      to={e.link ?? '#'}
                      className={cn(
                        'block truncate rounded px-1 py-0.5 text-sm',
                        e.kind === 'birth'
                          ? 'bg-pink-500/15 text-pink-700 dark:text-pink-400'
                          : 'bg-violet-500/15 text-violet-700 dark:text-violet-400',
                      )}
                      title={e.title}
                    >
                      {e.kind === 'birth' ? '🐄 Parto' : '♥ Celo'}
                    </Link>
                  ))}
                  {evts.length > 2 && (
                    <span className="block text-sm text-muted-foreground">
                      +{evts.length - 2} más
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="flex gap-3 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded bg-pink-500/40" /> Parto esperado
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded bg-violet-500/40" /> Celo esperado
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded bg-primary/40" /> Hoy
        </span>
      </div>
    </div>
  );
}

function deriveExpectedDateFromMessage(_msg: string): string | null {
  // Fallback heurístico: si no hay yyyy-mm-dd en el mensaje, lo deja al createdAt
  return null;
}

// ─── EVENT FORM ──────────────────────────────────────────────────────────────

function EventForm({ farmId }: { farmId: string }) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data } = useAnimals(farmId, { limit: 500, search: debounced || undefined });
  const animals = data?.data ?? [];

  const mutation = useRegisterReproductiveEvent();
  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } =
    useForm<FormValues>({
      resolver: zodResolver(schema),
      defaultValues: {
        eventType: 'HEAT',
        eventDate: todayLocalISO(),
      },
    });
  const eventType = watch('eventType');
  const animalId = watch('animalId');
  const selectedAnimal = animals.find((a) => a.id === animalId);

  async function onSubmit(values: FormValues) {
    await mutation.mutateAsync({
      animalId: values.animalId,
      eventType: values.eventType,
      eventDate: values.eventDate,
      sireReference: values.sireReference || undefined,
      technician: values.technician || undefined,
      pregnancyConfirmed: values.pregnancyConfirmed,
      diagnosisMethod: values.diagnosisMethod || undefined,
      birthType: values.birthType || undefined,
      notes: values.notes || undefined,
    });
    setSuccessMsg(`✓ ${EVENT_LABELS[values.eventType]} registrado correctamente.`);
    reset({
      animalId: '',
      eventType: values.eventType,
      eventDate: todayLocalISO(),
      sireReference: '',
      technician: '',
      pregnancyConfirmed: undefined,
      diagnosisMethod: '',
      birthType: '',
      notes: '',
    });
    setTimeout(() => setSuccessMsg(null), 4000);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-foreground">
          <Heart className="h-4 w-4 text-primary" />
          Hembra del evento *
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
            animals
              .filter((a) => a.sex === 'FEMALE' || eventType === 'NATURAL_MATING')
              .map((a) => {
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
                    <span className="ml-auto text-sm text-muted-foreground">
                      {a.sex === 'FEMALE' ? 'Hembra' : 'Macho'}
                    </span>
                  </button>
                );
              })
          )}
        </div>
        {errors.animalId && (
          <p className="mt-2 text-sm text-destructive">{errors.animalId.message}</p>
        )}
        {selectedAnimal && (
          <p className="mt-2 text-sm text-primary">
            Seleccionada:{' '}
            <strong>
              {selectedAnimal.officialTag ?? selectedAnimal.privateTag ?? selectedAnimal.id.slice(0, 8)}
            </strong>
          </p>
        )}
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-semibold text-foreground">Detalles del evento</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Tipo de evento *">
            <Select {...register('eventType')}>
              {Object.entries(EVENT_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha *">
            <Input type="date" {...register('eventDate')} />
          </Field>
        </div>

        {(eventType === 'INSEMINATION' || eventType === 'NATURAL_MATING') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={eventType === 'INSEMINATION' ? 'Toro / Pajilla' : 'Toro reproductor'}>
              <Input
                {...register('sireReference')}
                placeholder={eventType === 'INSEMINATION' ? 'Cod. pajilla / toro' : 'Toro Lucero #103'}
              />
            </Field>
            <Field label={eventType === 'INSEMINATION' ? 'Técnico' : 'Operario'}>
              <Input {...register('technician')} />
            </Field>
          </div>
        )}

        {eventType === 'PREGNANCY_DIAGNOSIS' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Resultado *">
              <Select
                {...register('pregnancyConfirmed', {
                  setValueAs: (v) => v === 'true' ? true : v === 'false' ? false : undefined,
                })}
              >
                <option value="">Seleccionar...</option>
                <option value="true">Positivo (preñada)</option>
                <option value="false">Negativo (vacía)</option>
              </Select>
            </Field>
            <Field label="Método">
              <Select {...register('diagnosisMethod')}>
                <option value="">Seleccionar...</option>
                <option value="palpation">Palpación rectal</option>
                <option value="ultrasound">Ecografía</option>
                <option value="blood">Análisis de sangre</option>
              </Select>
            </Field>
          </div>
        )}

        {eventType === 'BIRTH' && (
          <Field label="Tipo de parto">
            <Select {...register('birthType')}>
              <option value="">Seleccionar...</option>
              <option value="normal">Normal</option>
              <option value="dystocia">Distócico (con dificultad)</option>
              <option value="cesarean">Cesárea</option>
              <option value="abortion">Aborto</option>
            </Select>
          </Field>
        )}

        <Field label="Notas">
          <Textarea {...register('notes')} rows={2} />
        </Field>
      </Card>

      {mutation.isError && (
        <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          No se pudo registrar el evento.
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
          {mutation.isPending ? 'Guardando…' : 'Registrar evento'}
        </Button>
      </div>
    </form>
  );
}
