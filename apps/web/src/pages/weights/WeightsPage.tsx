import { useEffect, useMemo, useState } from 'react';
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
import { Scale, Search, TrendingUp, CheckCircle2 } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import { isQueued } from '@/lib/offline-queue';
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
import { todayLocalISO } from '@/lib/dates';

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

export function WeightsPage() {
  const { farmId } = useParams<{ farmId: string }>();

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Hato cacheado (offline-capable) + filtro client-side
  const { data: herd } = useHerd(farmId!);
  const animals = useMemo(() => {
    let list = herd ?? [];
    const q = debounced.trim().toLowerCase();
    if (q) {
      list = list.filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
      );
    }
    return list.slice(0, 500);
  }, [herd, debounced]);
  const selected = (herd ?? []).find((a) => a.id === selectedId);

  const gmd = useGmdSummary(farmId!);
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
      let msg = '✓ Guardado offline. Se sincronizará al reconectar.';
      if (last) {
        const days =
          (new Date(values.weightDate).getTime() - new Date(last.date).getTime()) / 86_400_000;
        if (days > 0) {
          const localGmd = (values.weightKg - last.weightKg) / days;
          msg = `✓ Guardado offline. GMD estimada ${localGmd.toFixed(3)} kg/día. Se sincronizará al reconectar.`;
        }
      }
      setSuccessMsg(msg);
    } else {
      setSuccessMsg(
        result.gmd != null
          ? `✓ Pesaje registrado. GMD ${result.gmd.toFixed(3)} kg/día.`
          : '✓ Pesaje registrado y GMD recalculada.',
      );
    }

    reset({
      weightKg: undefined as unknown as number,
      weightDate: todayLocalISO(),
      bodyConditionScore: undefined,
      notes: '',
    });
    setTimeout(() => setSuccessMsg(null), 4000);
  }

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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Lista de animales */}
        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-foreground">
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
                const tag = a.officialTag ?? a.privateTag ?? '(sin chapeta)';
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
                    <span className="font-medium text-foreground">{tag}</span>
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
                    <h2 className="mt-0.5 text-lg font-bold text-foreground">
                      {selected.officialTag ?? selected.privateTag ?? '(sin chapeta)'}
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
                  <p className="py-10 text-center text-sm text-muted-foreground">Cargando…</p>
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
                          <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                          <YAxis stroke="#94a3b8" fontSize={11} unit=" kg" />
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
                            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">+{p.days} días</p>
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
                  <h3 className="font-semibold text-foreground">Registrar nuevo pesaje</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label="Peso (kg) *" error={errors.weightKg?.message}>
                      <Input type="number" step="0.1" min="0" {...register('weightKg')} />
                    </Field>
                    <Field label="Fecha *">
                      <Input type="date" {...register('weightDate')} />
                    </Field>
                    <Field label="Condición corporal (1-5)">
                      <Input
                        type="number"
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
                  {successMsg && (
                    <p className="flex items-center gap-2 text-sm text-primary">
                      <CheckCircle2 className="h-4 w-4" />
                      {successMsg}
                    </p>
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
    </PageContainer>
  );
}
