import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  FileSpreadsheet,
  Truck,
  Syringe,
  Download,
  CheckCircle2,
  Plus,
  X,
  FileText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import { useAnimals } from '@/hooks/useAnimals';
import {
  useSinigan,
  useVaccinationReport,
  useMovementGuides,
  useNextGuideNumber,
  useCreateMovementGuide,
  useMovementGuide,
  downloadCsv,
} from '@/hooks/useCompliance';
import { cn } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Textarea, Select, Field } from '@/components/ui/input';
import { LoadingCard } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';

type Tab = 'sinigan' | 'vaccinations' | 'gsmi';

export function CompliancePage() {
  const [tab, setTab] = useState<Tab>('sinigan');

  return (
    <PageContainer>
      <PageHeader
        icon={ShieldCheck}
        title="Cumplimiento ICA"
        description="Reportes regulatorios para SINIGÁN/SISTRACE, vacunación y guías de movilización (GSMI)."
      />

      <div className="flex gap-1 border-b border-border">
        <TabButton
          active={tab === 'sinigan'}
          onClick={() => setTab('sinigan')}
          icon={FileSpreadsheet}
          label="Inventario ICA / SINIGÁN"
        />
        <TabButton
          active={tab === 'vaccinations'}
          onClick={() => setTab('vaccinations')}
          icon={Syringe}
          label="Reporte vacunación"
        />
        <TabButton
          active={tab === 'gsmi'}
          onClick={() => setTab('gsmi')}
          icon={Truck}
          label="Guías de movilización"
        />
      </div>

      {tab === 'sinigan' && <SiniganTab />}
      {tab === 'vaccinations' && <VaccinationTab />}
      {tab === 'gsmi' && <GsmiTab />}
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
        '-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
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

// ─── SINIGAN tab ─────────────────────────────────────────────────────────────

function SiniganTab() {
  const { currentOrganizationId } = useAuthStore();
  const { data: farms = [] } = useFarms(currentOrganizationId);
  const [farmId, setFarmId] = useState<string>('');
  const [cutoff, setCutoff] = useState<string>(todayLocalISO());
  const [trigger, setTrigger] = useState(false);

  const { data, isLoading } = useSinigan(
    { farmId: farmId || undefined, cutoffDate: cutoff },
    trigger,
  );

  function generate() {
    setTrigger(true);
  }

  function download() {
    if (!data) return;
    downloadCsv(`sinigan-${data.meta.cutoffDate}.csv`, data.csv);
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <h2 className="inline-flex items-center gap-2 font-semibold text-foreground">
          <FileSpreadsheet className="h-4 w-4 text-primary" />
          Inventario para SINIGÁN/SISTRACE
        </h2>
        <p className="text-sm text-muted-foreground">
          Genera el archivo CSV de inventario animal con todos los campos requeridos por ICA Colombia:
          chapeta oficial, raza, sexo, fecha de nacimiento, propietario, NIT, ubicación.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Finca">
            <Select value={farmId} onChange={(e) => setFarmId(e.target.value)}>
              <option value="">Todas</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha de corte">
            <Input type="date" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
          </Field>
          <div className="flex items-end">
            <Button className="w-full" onClick={generate} disabled={isLoading}>
              {isLoading ? 'Generando…' : 'Generar reporte'}
            </Button>
          </div>
        </div>
      </Card>

      {data && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {data.meta.totalAnimals} animales en el reporte
              </p>
              <p className="text-sm text-muted-foreground">
                Corte: {data.meta.cutoffDate} · Generado{' '}
                {new Date(data.meta.generatedAt).toLocaleString('es-CO')}
              </p>
            </div>
            <Button variant="secondary" onClick={download}>
              <Download className="h-4 w-4" />
              Descargar CSV
            </Button>
          </div>
          {data.rows.length > 0 && (
            <div className="max-h-80 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 uppercase text-muted-foreground">
                  <tr>
                    {Object.keys(data.rows[0]!).slice(0, 7).map((k) => (
                      <th key={k} className="px-2 py-1.5 text-left">{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.slice(0, 10).map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      {Object.values(r).slice(0, 7).map((v, j) => (
                        <td key={j} className="px-2 py-1.5 text-foreground">{String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.rows.length > 10 && (
                <p className="py-2 text-center text-sm text-muted-foreground">
                  …mostrando 10 de {data.rows.length}. Descarga el CSV para verlos todos.
                </p>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── Vaccination report tab ──────────────────────────────────────────────────

function VaccinationTab() {
  const { currentOrganizationId } = useAuthStore();
  const { data: farms = [] } = useFarms(currentOrganizationId);
  const [farmId, setFarmId] = useState<string>('');
  const [vaccine, setVaccine] = useState<string>('');
  const [from, setFrom] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 6);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState<string>(todayLocalISO());
  const [trigger, setTrigger] = useState(false);

  const { data, isLoading } = useVaccinationReport(
    { vaccine: vaccine || undefined, from, to, farmId: farmId || undefined },
    trigger,
  );

  function download() {
    if (!data) return;
    downloadCsv(`vacunacion-${from}-a-${to}.csv`, data.csv);
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <h2 className="inline-flex items-center gap-2 font-semibold text-foreground">
          <Syringe className="h-4 w-4 text-primary" />
          Reporte de vacunación ICA
        </h2>
        <p className="text-sm text-muted-foreground">
          Estructurado para entrega a URDP / ICA: incluye chapeta, vacuna, lote del biológico, dosis, vía y operario.
          Útil para campañas de aftosa y brucelosis.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Vacuna">
            <Input
              value={vaccine}
              onChange={(e) => setVaccine(e.target.value)}
              placeholder="Aftosa, Brucelosis…"
            />
          </Field>
          <Field label="Finca">
            <Select value={farmId} onChange={(e) => setFarmId(e.target.value)}>
              <option value="">Todas</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Desde">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Hasta">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Button onClick={() => setTrigger(true)} disabled={isLoading}>
          {isLoading ? 'Generando…' : 'Generar reporte'}
        </Button>
      </Card>

      {data && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {data.meta.totalRecords} vacunaciones registradas
              </p>
              <p className="text-sm text-muted-foreground">
                Rango: {data.meta.from} → {data.meta.to}
              </p>
            </div>
            <Button variant="secondary" onClick={download} disabled={data.rows.length === 0}>
              <Download className="h-4 w-4" />
              Descargar CSV
            </Button>
          </div>
          {data.rows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay vacunaciones en este rango.</p>
          ) : (
            <div className="max-h-80 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 uppercase text-muted-foreground">
                  <tr>
                    {Object.keys(data.rows[0]!).map((k) => (
                      <th key={k} className="px-2 py-1.5 text-left">{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.slice(0, 12).map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      {Object.values(r).map((v, j) => (
                        <td key={j} className="px-2 py-1.5 text-foreground">{String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ─── GSMI tab ────────────────────────────────────────────────────────────────

const gsmiSchema = z.object({
  originFarmId: z.string().uuid('Selecciona finca'),
  guideNumber: z.string().min(3, 'Mínimo 3').max(40),
  guideDate: z.string().min(8),
  destinationName: z.string().min(2).max(120),
  destinationCity: z.string().max(80).optional().or(z.literal('')),
  destinationTaxId: z.string().max(40).optional().or(z.literal('')),
  transporter: z.string().max(120).optional().or(z.literal('')),
  transporterPlate: z.string().max(20).optional().or(z.literal('')),
  motive: z.string().max(200).optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
});

function GsmiTab() {
  const { currentOrganizationId } = useAuthStore();
  const { data: farms = [] } = useFarms(currentOrganizationId);
  const [farmFilter, setFarmFilter] = useState<string>('');
  const [showForm, setShowForm] = useState(false);
  const [selectedAnimals, setSelectedAnimals] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [animalSearch, setAnimalSearch] = useState('');

  const { data: guides = [], isLoading } = useMovementGuides(farmFilter || undefined);
  const { data: nextNumber } = useNextGuideNumber(showForm);
  const createMutation = useCreateMovementGuide();
  const { data: detail } = useMovementGuide(detailId);

  const { register, handleSubmit, watch, reset, setValue, formState: { errors } } = useForm<
    z.infer<typeof gsmiSchema>
  >({
    resolver: zodResolver(gsmiSchema),
    defaultValues: {
      guideDate: todayLocalISO(),
    },
  });
  const formFarmId = watch('originFarmId');

  useEffect(() => {
    if (nextNumber?.suggested && !watch('guideNumber')) {
      setValue('guideNumber', nextNumber.suggested);
    }
  }, [nextNumber, setValue, watch]);

  useEffect(() => {
    if (!formFarmId && farms[0]) setValue('originFarmId', farms[0]!.id);
  }, [farms, formFarmId, setValue]);

  const { data: animalsData } = useAnimals(formFarmId ?? '', {
    limit: 500,
    search: animalSearch || undefined,
  });
  const animals = animalsData?.data ?? [];

  function toggleAnimal(id: string) {
    setSelectedAnimals((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreate(values: z.infer<typeof gsmiSchema>) {
    if (selectedAnimals.size === 0) return;
    await createMutation.mutateAsync({
      originFarmId: values.originFarmId,
      guideNumber: values.guideNumber,
      guideDate: values.guideDate,
      destinationName: values.destinationName,
      destinationCity: values.destinationCity || undefined,
      destinationTaxId: values.destinationTaxId || undefined,
      transporter: values.transporter || undefined,
      transporterPlate: values.transporterPlate || undefined,
      motive: values.motive || undefined,
      animalIds: Array.from(selectedAnimals),
      headCount: selectedAnimals.size,
      notes: values.notes || undefined,
    });
    reset({ guideDate: todayLocalISO() });
    setSelectedAnimals(new Set());
    setShowForm(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-5 w-5 text-primary" />
          <h2 className="font-semibold text-foreground">Guías Sanitarias de Movilización (GSMI)</h2>
        </div>
        <div className="flex gap-2">
          <Select
            value={farmFilter}
            onChange={(e) => setFarmFilter(e.target.value)}
            className="max-w-[200px]"
          >
            <option value="">Todas las fincas</option>
            {farms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </Select>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva guía
          </Button>
        </div>
      </div>

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h3 className="font-semibold text-foreground">Generar GSMI</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Finca origen *" error={errors.originFarmId?.message}>
                <Select {...register('originFarmId')}>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="N° guía *" error={errors.guideNumber?.message}>
                <Input
                  {...register('guideNumber')}
                  placeholder={nextNumber?.suggested ?? 'GSMI-2026-00001'}
                />
              </Field>
              <Field label="Fecha *">
                <Input type="date" {...register('guideDate')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Destino (predio/empresa) *">
                <Input {...register('destinationName')} placeholder="Frigorífico La Sabana" />
              </Field>
              <Field label="Ciudad destino">
                <Input {...register('destinationCity')} />
              </Field>
              <Field label="NIT destino">
                <Input {...register('destinationTaxId')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Transportador">
                <Input {...register('transporter')} />
              </Field>
              <Field label="Placa">
                <Input {...register('transporterPlate')} />
              </Field>
              <Field label="Motivo">
                <Input {...register('motive')} placeholder="Venta / sacrificio / cambio finca" />
              </Field>
            </div>
            <Field
              label={`Animales a movilizar (${selectedAnimals.size} seleccionado${selectedAnimals.size === 1 ? '' : 's'}) *`}
            >
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={animalSearch}
                  onChange={(e) => setAnimalSearch(e.target.value)}
                  placeholder="Buscar chapeta o nombre…"
                  className="pl-9"
                />
              </div>
              <div className="max-h-44 overflow-auto rounded-lg border border-border">
                {animals.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">Sin resultados</p>
                ) : (
                  animals.map((a) => {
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
                  })
                )}
              </div>
            </Field>
            <Field label="Notas">
              <Textarea {...register('notes')} rows={2} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || selectedAnimals.size === 0}
              >
                {createMutation.isPending ? (
                  'Guardando…'
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Emitir guía ({selectedAnimals.size} animales)
                  </>
                )}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <LoadingCard label="Cargando las guías…" />
      ) : guides.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="Aún no hay guías emitidas."
          description="Crea una guía de movilización (GSMI) para registrar el traslado de animales."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[1.5fr_1fr_2fr_1fr_1fr_auto]">
            <span>Número</span>
            <span>Fecha</span>
            <span>Destino</span>
            <span>Animales</span>
            <span>Estado</span>
            <span>Acción</span>
          </div>
          {guides.map((g) => (
            <div
              key={g.id}
              className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[1.5fr_1fr_2fr_1fr_1fr_auto] md:items-center"
            >
              <span className="font-semibold text-foreground">{g.guideNumber}</span>
              <span data-col="Fecha" className="text-sm text-muted-foreground">
                {new Date(g.guideDate).toLocaleDateString('es-CO')}
              </span>
              <span data-col="Destino" className="truncate text-sm text-muted-foreground">
                {g.destinationName}
                {g.destinationCity && <span className="text-muted-foreground/70"> · {g.destinationCity}</span>}
              </span>
              <span data-col="Animales" className="text-sm text-muted-foreground">
                {g.headCount} cabezas
              </span>
              <span data-col="Estado">
                <Badge variant={g.status === 'ISSUED' ? 'success' : 'neutral'} className="w-fit">
                  {g.status === 'ISSUED' ? 'Emitida' : g.status}
                </Badge>
              </span>
              <button
                onClick={() => setDetailId(g.id)}
                className={cn(iconActionClass, 'self-end text-primary hover:text-primary/80 md:self-auto')}
                title="Ver detalle"
                aria-label={`Ver el detalle de la guía ${g.guideNumber}`}
              >
                <FileText className="h-5 w-5" />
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
                <h3 className="text-lg font-bold text-foreground">Guía {detail.guideNumber}</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Fecha {new Date(detail.guideDate).toLocaleDateString('es-CO')} · {detail.headCount} cabezas
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDetailId(null)}
                aria-label="Cerrar el detalle de la guía"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Destino</p>
                <p className="text-foreground">{detail.destinationName}</p>
                {detail.destinationCity && (
                  <p className="text-sm text-muted-foreground">{detail.destinationCity}</p>
                )}
                {detail.destinationTaxId && (
                  <p className="text-sm text-muted-foreground">NIT {detail.destinationTaxId}</p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Transportador</p>
                <p className="text-foreground">{detail.transporter ?? '—'}</p>
                {detail.transporterPlate && (
                  <p className="text-sm text-muted-foreground">Placa {detail.transporterPlate}</p>
                )}
              </div>
              {detail.motive && (
                <div className="col-span-2">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Motivo</p>
                  <p className="text-foreground">{detail.motive}</p>
                </div>
              )}
            </div>
            <h4 className="mb-2 text-sm font-semibold text-foreground">Animales movilizados</h4>
            <div className="max-h-60 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Chapeta</th>
                    <th className="px-2 py-1.5 text-left">Nombre</th>
                    <th className="px-2 py-1.5 text-left">Raza</th>
                    <th className="px-2 py-1.5 text-left">Sexo</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.animals.map((a) => (
                    <tr key={a.id} className="border-t border-border">
                      <td className="px-2 py-1.5 text-foreground">
                        {a.officialTag ?? a.privateTag ?? '—'}
                      </td>
                      <td className="px-2 py-1.5 text-foreground">{a.name ?? '—'}</td>
                      <td className="px-2 py-1.5 text-muted-foreground">{a.breed ?? '—'}</td>
                      <td className="px-2 py-1.5 text-muted-foreground">
                        {a.sex === 'FEMALE' ? 'H' : 'M'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
