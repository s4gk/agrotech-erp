import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
} from 'recharts';
import { Milk, Droplets, TrendingUp, Users, FlaskConical, Award } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import {
  useLactationStatus,
  useFarmProduction,
  useByMilker,
  useAnimalLactations,
  useLactationCurve,
  useOpenSession,
  useAddRecords,
  useCloseSession,
  useOpenLactation,
  useRegisterTank,
  useSettleQuality,
  type QualitySettlement,
} from '@/hooks/useMilk';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { todayLocalISO } from '@/lib/dates';

type Tab = 'dashboard' | 'capture' | 'curve' | 'quality';

const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: d });

export function MilkProductionPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [tab, setTab] = useState<Tab>('dashboard');

  const { data: status, isError: statusError, refetch: refetchStatus } = useLactationStatus(farmId);
  const { data: monthly } = useFarmProduction(farmId, 'monthly');
  const { data: daily } = useFarmProduction(farmId, 'daily');

  const lastDay = daily?.length ? daily[daily.length - 1] : undefined;
  const todayLiters = lastDay?.totalLiters ?? 0;
  const todayAvg = lastDay?.avgPerCow ?? 0;

  return (
    <PageContainer>
      <PageHeader
        icon={Milk}
        title="Producción lechera"
        description="Ordeño, lactancias, curva de Wood y calidad de leche"
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['dashboard', 'Tablero'],
            ['capture', 'Captura de ordeño'],
            ['curve', 'Curva de lactancia'],
            ['quality', 'Calidad'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={tab === key ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {tab === 'dashboard' && statusError && !status ? (
        <ErrorState onRetry={() => refetchStatus()} />
      ) : tab === 'dashboard' && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Litros (último día)" value={fmt(todayLiters)} icon={Droplets} tone="blue" />
            <StatCard label="Promedio / vaca" value={`${fmt(todayAvg, 1)} L`} icon={TrendingUp} tone="primary" />
            <StatCard label="En lactancia" value={fmt(status?.lactating)} icon={Milk} tone="violet" />
            <StatCard label="Secas" value={fmt(status?.dry)} icon={Award} tone="amber" hint={`DIM prom. ${fmt(status?.avgDim)}`} />
          </div>

          <Card className="p-5">
            <h3 className="mb-4 text-sm font-semibold">Producción mensual (litros)</h3>
            {monthly?.length ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="period" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="totalLiters" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Litros" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState title="Sin producción registrada" description="Captura sesiones de ordeño para ver la tendencia." />
            )}
          </Card>

          <MilkerRanking farmId={farmId} />
        </>
      )}

      {tab === 'capture' && <CapturePanel farmId={farmId!} />}
      {tab === 'curve' && <CurvePanel farmId={farmId!} />}
      {tab === 'quality' && <QualityPanel farmId={farmId!} />}
    </PageContainer>
  );
}

function MilkerRanking({ farmId }: { farmId?: string }) {
  const { data } = useByMilker(farmId);
  if (!data?.length) return null;
  return (
    <Card className="p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <Users className="h-4 w-4" /> Ranking por ordeñador
      </h3>
      <div className="space-y-2">
        {data.map((m) => (
          <div key={m.milkerId ?? 'none'} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
            <span className="font-medium">{m.milkerName}</span>
            <span className="flex gap-4 text-muted-foreground">
              <span>{fmt(m.totalLiters, 1)} L</span>
              <span>{m.records} registros</span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function CapturePanel({ farmId }: { farmId: string }) {
  const { data: herd } = useHerd(farmId);
  const females = useMemo(() => (herd ?? []).filter((a) => a.sex === 'FEMALE'), [herd]);
  const [sessionDate, setSessionDate] = useState(todayLocalISO());
  const [shift, setShift] = useState('AM');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [liters, setLiters] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const openSession = useOpenSession(farmId);
  const addRecords = useAddRecords();
  const closeSession = useCloseSession();
  const openLactation = useOpenLactation();

  const start = async () => {
    const s = await openSession.mutateAsync({ sessionDate, shift });
    setSessionId(s.id);
    setMsg(`Sesión ${shift} abierta`);
  };

  const finish = async () => {
    if (!sessionId) return;
    const records = Object.entries(liters)
      .filter(([, v]) => v && +v > 0)
      .map(([animalId, v]) => ({ animalId, liters: +v }));
    if (records.length) await addRecords.mutateAsync({ sessionId, records });
    const res = await closeSession.mutateAsync(sessionId);
    setMsg(`Sesión cerrada: ${fmt(res.totalLiters, 1)} L de ${res.cowsMilked} vacas`);
    setSessionId(null);
    setLiters({});
  };

  return (
    <Card className="p-5">
      {!sessionId ? (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Fecha">
            <Input type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} />
          </Field>
          <Field label="Turno">
            <select
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
              value={shift}
              onChange={(e) => setShift(e.target.value)}
            >
              <option value="AM">AM</option>
              <option value="PM">PM</option>
              <option value="THIRD">3er ordeño</option>
            </select>
          </Field>
          <Button onClick={start} disabled={openSession.isPending}>
            Abrir sesión
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Badge variant="info">Sesión {shift} abierta</Badge>
            <Button onClick={finish} disabled={closeSession.isPending}>
              Cerrar y calcular
            </Button>
          </div>
          <div className="grid max-h-[420px] grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2">
            {females.map((a) => (
              <div key={a.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
                <span className="flex-1 text-sm font-medium">
                  {a.name ?? a.officialTag ?? a.id.slice(0, 6)}
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  placeholder="L"
                  className="w-24"
                  value={liters[a.id] ?? ''}
                  onChange={(e) => setLiters((s) => ({ ...s, [a.id]: e.target.value }))}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  title="Registrar parto/lactancia"
                  onClick={() =>
                    openLactation.mutate({ animalId: a.id, calvingDate: sessionDate })
                  }
                >
                  + Parto
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
      {msg && <p className="mt-3 text-sm text-emerald-600">{msg}</p>}
    </Card>
  );
}

function CurvePanel({ farmId }: { farmId: string }) {
  const { data: herd } = useHerd(farmId);
  const females = useMemo(() => (herd ?? []).filter((a) => a.sex === 'FEMALE'), [herd]);
  const [animalId, setAnimalId] = useState<string | null>(null);
  const { data: lactations } = useAnimalLactations(animalId);
  const [lactationId, setLactationId] = useState<string | null>(null);
  const { data: curve } = useLactationCurve(lactationId);

  const merged = useMemo(() => {
    if (!curve) return [];
    const map = new Map<number, { dim: number; real?: number; wood?: number }>();
    for (const p of curve.points) map.set(p.dim, { dim: p.dim, real: p.liters });
    for (const p of curve.curve) {
      const e = map.get(p.dim) ?? { dim: p.dim };
      e.wood = p.liters;
      map.set(p.dim, e);
    }
    return [...map.values()].sort((a, b) => a.dim - b.dim);
  }, [curve]);

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap gap-3">
        <Field label="Vaca">
          <select
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
            value={animalId ?? ''}
            onChange={(e) => {
              setAnimalId(e.target.value || null);
              setLactationId(null);
            }}
          >
            <option value="">Seleccionar…</option>
            {females.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name ?? a.officialTag ?? a.id.slice(0, 6)}
              </option>
            ))}
          </select>
        </Field>
        {lactations?.length ? (
          <Field label="Lactancia">
            <select
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
              value={lactationId ?? ''}
              onChange={(e) => setLactationId(e.target.value || null)}
            >
              <option value="">Seleccionar…</option>
              {lactations.map((l) => (
                <option key={l.id} value={l.id}>
                  Lactancia #{l.lactationNumber} ({l.status})
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      {curve ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Pico" value={`${fmt(curve.peak?.peakLiters, 1)} L`} hint={`DIM ${fmt(curve.peak?.peakDim)}`} tone="primary" />
            <StatCard label="Proyección 305d" value={`${fmt(curve.projected305)} L`} tone="blue" />
            <StatCard label="Ajuste Wood R²" value={curve.wood ? curve.wood.r2.toFixed(3) : '—'} tone="violet" />
            <StatCard
              label="Confianza"
              value={curve.lowConfidence ? 'Baja' : 'Alta'}
              tone={curve.lowConfidence ? 'amber' : 'primary'}
            />
          </div>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={merged}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="dim" fontSize={12} label={{ value: 'DIM', position: 'insideBottom', offset: -2 }} />
              <YAxis fontSize={12} label={{ value: 'Litros', angle: -90, position: 'insideLeft' }} />
              <Tooltip />
              <Line type="monotone" dataKey="real" stroke="hsl(var(--primary))" strokeWidth={2} dot name="Real" connectNulls />
              <Line type="monotone" dataKey="wood" stroke="#7c3aed" strokeWidth={2} dot={false} strokeDasharray="5 5" name="Wood" connectNulls />
              {curve.peak && (
                <ReferenceDot x={curve.peak.peakDim} y={curve.peak.peakLiters} r={5} fill="#f59e0b" stroke="none" />
              )}
            </LineChart>
          </ResponsiveContainer>
        </>
      ) : (
        <EmptyState title="Selecciona una vaca y lactancia" description="Verás su curva real vs. la curva de Wood ajustada." />
      )}
    </Card>
  );
}

function QualityPanel({ farmId }: { farmId: string }) {
  const settle = useSettleQuality();
  const registerTank = useRegisterTank(farmId);
  const [form, setForm] = useState({
    volumeLiters: '850',
    fatPct: '3.6',
    proteinPct: '3.1',
    sccThousands: '250',
    temperatureC: '3.5',
  });
  const [result, setResult] = useState<QualitySettlement | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const num = (v: string) => (v === '' ? undefined : +v);
  const payload = () => ({
    volumeLiters: num(form.volumeLiters) ?? 0,
    fatPct: num(form.fatPct),
    proteinPct: num(form.proteinPct),
    sccThousands: num(form.sccThousands),
    temperatureC: num(form.temperatureC),
  });

  const simulate = async () => setResult((await settle.mutateAsync(payload())).settlement);
  const save = async () => {
    await registerTank.mutateAsync({ readingAt: new Date().toISOString(), ...payload() });
    setSaved('Lectura de tanque registrada');
  };

  return (
    <Card className="p-5 space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <FlaskConical className="h-4 w-4" /> Simulador de liquidación de calidad
      </h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {(
          [
            ['volumeLiters', 'Volumen (L)'],
            ['fatPct', 'Grasa %'],
            ['proteinPct', 'Proteína %'],
            ['sccThousands', 'RCS (×1000)'],
            ['temperatureC', 'Temp °C'],
          ] as [keyof typeof form, string][]
        ).map(([k, label]) => (
          <Field key={k} label={label}>
            <Input
              type="number"
              value={form[k]}
              onChange={(e) => setForm((s) => ({ ...s, [k]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={simulate} disabled={settle.isPending}>Simular</Button>
        <Button variant="outline" onClick={save} disabled={registerTank.isPending}>Registrar lectura</Button>
      </div>
      {saved && <p className="text-sm text-emerald-600">{saved}</p>}

      {result && (
        <div className="rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Precio base: ${fmt(result.basePrice)}/L</span>
            <Badge variant={result.penalized ? 'danger' : 'success'}>
              {result.penalized ? 'Penalizado' : 'Sin penalización'}
            </Badge>
          </div>
          <div className="mt-3 space-y-1 text-sm">
            {result.adjustments.map((a) => (
              <div key={a.factor} className="flex justify-between">
                <span>{a.factor}</span>
                <span className={a.perLiter < 0 ? 'text-rose-600' : 'text-emerald-600'}>
                  {a.perLiter > 0 ? '+' : ''}{fmt(a.perLiter)} /L
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
            <span className="font-semibold">Precio final</span>
            <span className="text-lg font-bold text-primary">${fmt(result.finalPricePerLiter)}/L</span>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Total a pagar</span>
            <span>${fmt(result.totalAmount)}</span>
          </div>
        </div>
      )}
    </Card>
  );
}
