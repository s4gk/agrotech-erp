import { isOnline } from '@/lib/connectivity';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Scale, Search, TrendingUp, Radio, ListPlus, CloudOff, Check } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import { useRfidResolve } from '@/hooks/useRfid';
import { useHidScanner } from '@/hooks/useHidScanner';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { isQueued } from '@/lib/offline-queue';
import { animalTag, compareByTag, onlyDigits, tagMatchesEpc } from '@/lib/animals';
import {
  useGmdSummary,
  useRegisterWeight,
  useWeightHistory,
} from '@/hooks/useWeights';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { Loading } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';
import type { Animal } from '@/types/animal.types';

const schema = z.object({
  weightKg: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0 && v < 2000, 'Peso inválido'),
  weightDate: z.string().min(8, 'Fecha requerida'),
  bodyConditionScore: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  notes: z.string().optional().or(z.literal('')),
});
type FormValues = z.infer<typeof schema>;

type Modo = 'fila' | 'animal';

export function WeightsPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [modo, setModo] = useState<Modo>('fila');
  const gmd = useGmdSummary(farmId!);

  return (
    <PageContainer>
      <PageHeader
        icon={Scale}
        title="Pesajes y GMD"
        description="Registro de pesos y curva de ganancia media diaria por animal."
        actions={
          <StatCard
            className="min-w-[200px]"
            label="GMD promedio del hato"
            value={
              gmd.isLoading
                ? '…'
                : gmd.data?.averageGmd != null
                ? `${gmd.data.averageGmd.toFixed(3)} kg/día`
                : '—'
            }
            icon={TrendingUp}
            tone="amber"
          />
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button
          variant={modo === 'fila' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setModo('fila')}
        >
          <ListPlus className="h-4 w-4" />
          Captura en fila
        </Button>
        <Button
          variant={modo === 'animal' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setModo('animal')}
        >
          <Scale className="h-4 w-4" />
          Historial por animal
        </Button>
      </div>

      {modo === 'fila' ? <CapturaEnFila farmId={farmId!} /> : <HistorialPorAnimal farmId={farmId!} />}
    </PageContainer>
  );
}

// ─── Captura en fila ─────────────────────────────────────────────────────────

interface Apunte {
  animalId: string;
  tag: string;
  nombre: string | null;
  weightKg: number;
  gmd: number | null;
  encolado: boolean;
}

/**
 * Pesar la manga entera sin soltar el celular.
 *
 * Cómo se pesa de verdad: el animal entra a la báscula, alguien canta la
 * chapeta, alguien canta el peso, y el siguiente ya viene empujando. La
 * pantalla anterior pedía buscar el animal en una lista, tocarlo, bajar al
 * formulario, escribir, tocar Guardar y volver a subir. Seis toques por animal
 * y cien animales.
 *
 * Aquí: chapeta → Enter → peso → Enter → siguiente. El foco nunca sale del
 * campo. El lector RFID entra por el mismo sitio: una lectura salta directo al
 * peso. Y sin señal se encola, igual que el resto.
 */
function CapturaEnFila({ farmId }: { farmId: string }) {
  const { data: herd } = useHerd(farmId);
  const online = useOnlineStatus();
  const registerWeight = useRegisterWeight();
  const resolveRfid = useRfidResolve();

  const [fecha, setFecha] = useState(todayLocalISO());
  const [chapeta, setChapeta] = useState('');
  const [peso, setPeso] = useState('');
  const [animal, setAnimal] = useState<Animal | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [apuntes, setApuntes] = useState<Apunte[]>([]);

  const chapetaRef = useRef<HTMLInputElement>(null);
  const pesoRef = useRef<HTMLInputElement>(null);

  const activos = useMemo(
    () => (herd ?? []).filter((a) => a.isActive).sort(compareByTag),
    [herd],
  );

  useEffect(() => {
    chapetaRef.current?.focus();
  }, []);

  /** Candidatos por chapeta escrita: exacto primero, luego los que la contienen. */
  const sugerencias = useMemo(() => {
    const q = chapeta.trim().toLowerCase();
    if (!q || animal) return [];
    return activos
      .filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [activos, chapeta, animal]);

  function elegir(a: Animal) {
    setAnimal(a);
    setChapeta(animalTag(a));
    setAviso(null);
    // El pulgar ya está en el número: el foco tiene que ir al peso solo.
    setTimeout(() => pesoRef.current?.focus(), 0);
  }

  function buscarPorChapeta() {
    const q = chapeta.trim().toLowerCase();
    if (!q) return;
    const digitos = onlyDigits(q);
    const exacto = activos.find(
      (a) =>
        (a.officialTag ?? '').toLowerCase() === q ||
        (a.privateTag ?? '').toLowerCase() === q ||
        (digitos.length >= 3 &&
          (onlyDigits(a.officialTag) === digitos || onlyDigits(a.privateTag) === digitos)),
    );
    if (exacto) {
      elegir(exacto);
      return;
    }
    if (sugerencias.length === 1) {
      elegir(sugerencias[0]!);
      return;
    }
    setAviso(
      sugerencias.length === 0
        ? `No hay ningún animal con la chapeta "${chapeta.trim()}".`
        : 'Hay varios que coinciden: toca el que es.',
    );
  }

  // Lector RFID de mano. Resuelve primero contra el hato cacheado (instantáneo y
  // sin señal); solo si no aparece se le pregunta al servidor.
  useHidScanner(async (epc: string) => {
    const local = activos.find((a) => tagMatchesEpc(a, epc));
    if (local) {
      elegir(local);
      return;
    }
    if (!isOnline()) {
      setAviso('Sin señal no puedo buscar esa chapeta electrónica. Escribe el número.');
      return;
    }
    try {
      const res = await resolveRfid.mutateAsync(epc);
      const encontrado = activos.find((a) => a.id === res.animalId);
      if (encontrado) elegir(encontrado);
      else setAviso('Esa chapeta electrónica no está asignada a ningún animal de esta finca.');
    } catch {
      setAviso('No se pudo leer esa chapeta electrónica.');
    }
  });

  async function guardar() {
    if (!animal) {
      buscarPorChapeta();
      return;
    }
    const kg = Number(peso);
    if (!Number.isFinite(kg) || kg <= 0 || kg >= 2000) {
      setAviso('El peso tiene que ser un número entre 1 y 2000 kg.');
      pesoRef.current?.focus();
      return;
    }
    const a = animal;
    // Se limpia ANTES de que responda el servidor: el siguiente animal ya está
    // en la báscula y no puede esperar al viaje de red.
    setAnimal(null);
    setChapeta('');
    setPeso('');
    setAviso(null);
    chapetaRef.current?.focus();
    try {
      const res = await registerWeight.mutateAsync({
        animalId: a.id,
        weightKg: kg,
        weightDate: fecha,
      });
      const encolado = isQueued(res);
      setApuntes((prev) => [
        {
          animalId: a.id,
          tag: animalTag(a),
          nombre: a.name,
          weightKg: kg,
          gmd: encolado ? null : res.gmd,
          encolado,
        },
        ...prev,
      ]);
    } catch {
      toast.error(`No se pudo guardar el peso de ${animalTag(a)}. Vuelve a apuntarlo.`);
    }
  }

  const promedio = apuntes.length
    ? apuntes.reduce((s, x) => s + x.weightKg, 0) / apuntes.length
    : null;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="Fecha del pesaje" className="w-44">
            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Field>
          <p className="flex items-center gap-2 pb-2 text-sm text-muted-foreground">
            <Radio className="h-4 w-4" />
            El lector RFID funciona sin tocar nada: dispara y salta al peso.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_auto]">
          <Field label="Chapeta">
            <Input
              ref={chapetaRef}
              data-rfid-capture="true"
              value={chapeta}
              placeholder="Chapeta, nombre o lectura del lector"
              autoComplete="off"
              onChange={(e) => {
                setChapeta(e.target.value);
                setAnimal(null);
                setAviso(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  buscarPorChapeta();
                }
              }}
            />
          </Field>
          <Field label="Peso (kg)">
            <Input
              ref={pesoRef}
              type="number"
              inputMode="decimal"
              step="0.5"
              min="0"
              value={peso}
              onChange={(e) => setPeso(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void guardar();
                }
              }}
            />
          </Field>
          <div className="flex items-end">
            <Button className="w-full sm:w-auto" onClick={() => void guardar()}>
              Guardar y seguir
            </Button>
          </div>
        </div>

        {animal && (
          <p className="text-sm text-primary">
            Pesando a <strong>{animalTag(animal)}</strong>
            {animal.name && ` · ${animal.name}`}. Escribe los kilos y dale Enter.
          </p>
        )}
        {aviso && <p className="text-sm text-destructive">{aviso}</p>}
        {!online && (
          <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
            <CloudOff className="h-4 w-4" />
            Sin señal: los pesos quedan guardados en el teléfono y salen solos al reconectar.
          </p>
        )}

        {sugerencias.length > 0 && (
          <div className="divide-y divide-border rounded-lg border border-border">
            {sugerencias.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => elegir(a)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-base md:text-sm hover:bg-muted"
              >
                <span className="font-medium text-foreground">{animalTag(a)}</span>
                {a.name && <span className="truncate text-muted-foreground">· {a.name}</span>}
                <span className="ml-auto text-sm text-muted-foreground">
                  {a.sex === 'FEMALE' ? 'Hembra' : 'Macho'}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="text-base font-semibold mb-3 flex flex-wrap items-center justify-between gap-2 text-foreground">
          <span>Pesados en esta corrida</span>
          <span className="text-sm font-normal text-muted-foreground">
            {apuntes.length} animal{apuntes.length === 1 ? '' : 'es'}
            {promedio != null && ` · promedio ${Math.round(promedio)} kg`}
          </span>
        </h3>
        {apuntes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Todavía no has pesado a nadie. Empieza por la chapeta.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {apuntes.map((a, i) => (
              <li key={`${a.animalId}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                {a.encolado ? (
                  <CloudOff className="h-5 w-5 shrink-0 text-amber-600" aria-label="En cola" />
                ) : (
                  <Check className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Guardado" />
                )}
                <span className="font-medium text-foreground">{a.tag}</span>
                {a.nombre && <span className="truncate text-muted-foreground">{a.nombre}</span>}
                <span className="ml-auto font-semibold text-foreground">{a.weightKg} kg</span>
                <span className="w-28 text-right text-muted-foreground">
                  {a.gmd != null ? `GMD ${a.gmd.toFixed(3)}` : a.encolado ? 'sin señal' : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ─── Historial por animal ────────────────────────────────────────────────────

function HistorialPorAnimal({ farmId }: { farmId: string }) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Hato cacheado (offline-capable) + filtro client-side
  const { data: herd } = useHerd(farmId);
  const animals = useMemo(() => {
    let list = (herd ?? []).slice().sort(compareByTag);
    const q = debounced.trim().toLowerCase();
    if (q) {
      list = list.filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
      );
    }
    return list.slice(0, 500);
  }, [herd, debounced]);
  const selected = (herd ?? []).find((a) => a.id === selectedId);

  const history = useWeightHistory(selectedId);
  const registerWeight = useRegisterWeight();

  const { register, handleSubmit, reset, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { weightDate: todayLocalISO() },
  });

  const chartData = useMemo(
    () =>
      (history.data ?? []).map((w) => ({
        date: new Date(w.date).toLocaleDateString('es-CO', {
          day: '2-digit',
          month: 'short',
        }),
        weight: w.weightKg,
        gmd: w.gmd,
      })),
    [history.data],
  );

  const projection = useMemo(() => {
    const arr = history.data ?? [];
    if (arr.length < 2) return null;
    const last = arr[arr.length - 1]!;
    if (last.gmd == null || last.gmd <= 0) return null;
    // proyección a 90, 180 días
    const baseDate = new Date(last.date);
    return [30, 60, 90, 180].map((days) => {
      const projDate = new Date(baseDate);
      projDate.setDate(projDate.getDate() + days);
      return {
        days,
        date: projDate,
        weight: last.weightKg + (last.gmd as number) * days,
      };
    });
  }, [history.data]);

  async function onSubmit(values: FormValues) {
    if (!selectedId) return;
    const result = await registerWeight.mutateAsync({
      animalId: selectedId,
      weightKg: values.weightKg,
      weightDate: values.weightDate,
      bodyConditionScore: values.bodyConditionScore,
      notes: values.notes || undefined,
    });

    if (isQueued(result)) {
      // Offline: GMD estimada al instante desde el último peso cacheado
      const hist = history.data ?? [];
      const last = hist[hist.length - 1];
      let msg = 'Guardado sin señal. Se manda solo al reconectar.';
      if (last) {
        const days =
          (new Date(values.weightDate).getTime() - new Date(last.date).getTime()) / 86_400_000;
        if (days > 0) {
          const localGmd = (values.weightKg - last.weightKg) / days;
          msg = `Guardado sin señal. GMD estimada ${localGmd.toFixed(3)} kg/día. Se manda solo al reconectar.`;
        }
      }
      toast.ok(msg);
    } else {
      toast.ok(
        result.gmd != null
          ? `Pesaje registrado. GMD ${result.gmd.toFixed(3)} kg/día.`
          : 'Pesaje registrado y GMD recalculada.',
      );
    }

    reset({
      weightKg: undefined as unknown as number,
      weightDate: todayLocalISO(),
      bodyConditionScore: undefined,
      notes: '',
    });
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Lista de animales */}
      <Card className="p-4">
        <h2 className="text-base font-semibold mb-3 flex items-center gap-2 text-foreground">
          <Scale className="h-4 w-4 text-primary" />
          Selecciona animal
        </h2>
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar…"
            className="pl-9"
          />
        </div>
        <div className="max-h-[420px] overflow-auto rounded-lg border border-border">
          {animals.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados</p>
          ) : (
            animals.map((a) => {
              const isSelected = a.id === selectedId;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedId(a.id)}
                  className={`flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-0 ${
                    isSelected ? 'bg-primary/10' : 'hover:bg-muted'
                  }`}
                >
                  <span className="font-medium text-foreground">{animalTag(a)}</span>
                  {a.name && <span className="truncate text-muted-foreground">· {a.name}</span>}
                </button>
              );
            })
          )}
        </div>
      </Card>

      {/* Detalle + gráfica */}
      <div className="space-y-4 lg:col-span-2">
        {!selected ? (
          <Card className="border-dashed p-12 text-center">
            <Scale className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              Selecciona un animal para ver su historial de peso y GMD.
            </p>
          </Card>
        ) : (
          <>
            <Card className="p-5">
              <div className="mb-3 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Animal seleccionado
                  </p>
                  <h2 className="text-lg font-semibold mt-0.5 text-foreground">
                    {animalTag(selected)}
                    {selected.name && (
                      <span className="ml-2 font-normal text-muted-foreground">{selected.name}</span>
                    )}
                  </h2>
                </div>
                <div className="text-right text-sm">
                  <p className="text-muted-foreground">Último peso</p>
                  <p className="font-bold text-foreground">
                    {history.data?.length
                      ? `${history.data[history.data.length - 1]!.weightKg} kg`
                      : '—'}
                  </p>
                </div>
              </div>

              {history.isLoading ? (
                <Loading label="Cargando los pesajes…" className="py-10" />
              ) : chartData.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Aún no hay pesajes registrados.
                </p>
              ) : (
                <>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ left: -10, right: 10, top: 5, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
                        <YAxis stroke="#94a3b8" fontSize={12} unit=" kg" />
                        <Tooltip
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 8,
                            border: '1px solid #e5e7eb',
                          }}
                          formatter={(value: number) => [`${value} kg`, 'Peso']}
                        />
                        <Line
                          type="monotone"
                          dataKey="weight"
                          stroke="#16a34a"
                          strokeWidth={2}
                          dot={{ fill: '#16a34a', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                        {chartData.length > 0 && (
                          <ReferenceLine
                            y={chartData[chartData.length - 1]!.weight}
                            stroke="#86efac"
                            strokeDasharray="4 4"
                          />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  {projection && (
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {projection.map((p) => (
                        <div
                          key={p.days}
                          className="rounded-lg bg-amber-500/10 p-2 text-center"
                        >
                          <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">+{p.days} días</p>
                          <p className="mt-1 text-sm font-bold text-foreground">
                            {Math.round(p.weight)} kg
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </Card>

            {/* Form registrar pesaje */}
            <Card>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 p-5">
                <h3 className="text-base font-semibold text-foreground">Registrar nuevo pesaje</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field label="Peso (kg) *" error={errors.weightKg?.message}>
                    <Input type="number" inputMode="decimal" step="0.1" min="0" {...register('weightKg')} />
                  </Field>
                  <Field label="Fecha *">
                    <Input type="date" {...register('weightDate')} />
                  </Field>
                  <Field label="Condición corporal (1-5)">
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="1"
                      max="5"
                      {...register('bodyConditionScore')}
                    />
                  </Field>
                </div>
                <Field label="Notas">
                  <Input {...register('notes')} placeholder="Opcional" />
                </Field>

                {registerWeight.isError && (
                  <p className="text-sm text-destructive">No se pudo registrar el pesaje.</p>
                )}

                <div className="flex justify-end">
                  <Button type="submit" disabled={registerWeight.isPending}>
                    {registerWeight.isPending ? 'Guardando…' : 'Registrar peso'}
                  </Button>
                </div>
              </form>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
