import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Layers, Plus, Scale, Syringe, ArrowLeftRight, Target, ShieldAlert } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import {
  useBatches,
  useBatch,
  useBatchMetrics,
  useCreateBatch,
  useBatchWeighing,
  useBatchVaccination,
  useBatchTransfer,
  type Batch,
  type BatchType,
} from '@/hooks/useBatches';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { HelpTip } from '@/components/ui/help-tip';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingCard } from '@/components/ui/loading';
import { todayLocalISO } from '@/lib/dates';

const TYPE_LABEL: Record<BatchType, string> = {
  FATTENING: 'Engorde',
  REPRODUCTIVE: 'Reproductivo',
  MILKING: 'Ordeño',
  SANITARY: 'Sanitario',
  QUARANTINE: 'Cuarentena',
};
const TYPE_TONE: Record<BatchType, 'default' | 'info' | 'success' | 'warning' | 'danger'> = {
  FATTENING: 'default',
  REPRODUCTIVE: 'info',
  MILKING: 'success',
  SANITARY: 'warning',
  QUARANTINE: 'danger',
};

const fmt = (n: number | null | undefined, d = 0) =>
  n == null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: d });

export function BatchesPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [filter, setFilter] = useState<string>('');
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data: batches, isError, refetch } = useBatches(farmId, filter);

  if (selected) {
    return <BatchDetailView batchId={selected} farmId={farmId!} onBack={() => setSelected(null)} />;
  }

  return (
    <PageContainer>
      <PageHeader
        icon={Layers}
        title={<span className="inline-flex items-center gap-1">Lotes de animales<HelpTip term="loteAnimales" /></span>}
        description="Grupos de animales que se manejan juntos: engorde, reproductivo, ordeño, sanitario y cuarentena. No es el lote del frasco de un medicamento."
        actions={
          <Button onClick={() => setCreating((v) => !v)}>
            <Plus className="mr-1 h-4 w-4" /> Nuevo lote de animales
          </Button>
        }
      />

      {creating && <CreateBatchForm farmId={farmId!} onDone={() => setCreating(false)} />}

      <div className="flex flex-wrap gap-2">
        <Button variant={filter === '' ? 'default' : 'outline'} size="sm" onClick={() => setFilter('')}>
          Todos
        </Button>
        {(Object.keys(TYPE_LABEL) as BatchType[]).map((t) => (
          <Button key={t} variant={filter === t ? 'default' : 'outline'} size="sm" onClick={() => setFilter(t)}>
            {TYPE_LABEL[t]}
          </Button>
        ))}
      </div>

      {isError && !batches ? (
        <ErrorState onRetry={() => refetch()} />
      ) : batches?.length ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {batches.map((b) => (
            <BatchCard key={b.id} batch={b} onClick={() => setSelected(b.id)} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Layers} title="Sin lotes de animales" description="Crea un lote para manejar un grupo de animales junto: vacunarlos, pesarlos o venderlos de una vez." />
      )}
    </PageContainer>
  );
}

function BatchCard({ batch, onClick }: { batch: Batch; onClick: () => void }) {
  return (
    <Card className="cursor-pointer p-4 transition hover:ring-2 hover:ring-primary/20" onClick={onClick}>
      <div className="flex items-start justify-between">
        <div>
          <p className="font-semibold">{batch.code}</p>
          {batch.name && <p className="text-sm text-muted-foreground">{batch.name}</p>}
        </div>
        <Badge variant={TYPE_TONE[batch.batchType]}>{TYPE_LABEL[batch.batchType]}</Badge>
      </div>
      <div className="mt-3 flex gap-4 text-sm text-muted-foreground">
        <span>{batch.headCount} cab.</span>
        {batch.avgWeightKg != null && <span>{fmt(batch.avgWeightKg, 1)} kg prom.</span>}
        {batch.paddock?.name && <span>{batch.paddock.name}</span>}
      </div>
    </Card>
  );
}

function CreateBatchForm({ farmId, onDone }: { farmId: string; onDone: () => void }) {
  const create = useCreateBatch();
  const [form, setForm] = useState({
    code: '',
    name: '',
    batchType: 'FATTENING' as BatchType,
    targetWeightKg: '',
    minQuarantineDays: '',
  });

  const submit = async () => {
    if (!form.code) return;
    await create.mutateAsync({
      farmId,
      code: form.code,
      name: form.name || undefined,
      batchType: form.batchType,
      targetWeightKg: form.targetWeightKg ? +form.targetWeightKg : undefined,
      minQuarantineDays: form.minQuarantineDays ? +form.minQuarantineDays : undefined,
    });
    onDone();
  };

  return (
    <Card className="p-5">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Código">
          <Input value={form.code} onChange={(e) => setForm((s) => ({ ...s, code: e.target.value }))} placeholder="CEBA-2026-01" />
        </Field>
        <Field label="Nombre (opcional)">
          <Input value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} />
        </Field>
        <Field label="Tipo">
          <select
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base md:h-9 md:text-sm"
            value={form.batchType}
            onChange={(e) => setForm((s) => ({ ...s, batchType: e.target.value as BatchType }))}
          >
            {(Object.keys(TYPE_LABEL) as BatchType[]).map((t) => (
              <option key={t} value={t}>{TYPE_LABEL[t]}</option>
            ))}
          </select>
        </Field>
        {form.batchType === 'FATTENING' && (
          <Field label="Peso objetivo (kg)">
            <Input type="number" value={form.targetWeightKg} onChange={(e) => setForm((s) => ({ ...s, targetWeightKg: e.target.value }))} />
          </Field>
        )}
        {form.batchType === 'QUARANTINE' && (
          <Field label="Días mínimos cuarentena">
            <Input type="number" value={form.minQuarantineDays} onChange={(e) => setForm((s) => ({ ...s, minQuarantineDays: e.target.value }))} />
          </Field>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <Button onClick={submit} disabled={create.isPending || !form.code}>Crear</Button>
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
      </div>
    </Card>
  );
}

function BatchDetailView({ batchId, farmId, onBack }: { batchId: string; farmId: string; onBack: () => void }) {
  const { data: batch } = useBatch(batchId);
  const { data: metrics } = useBatchMetrics(batchId);
  const [panel, setPanel] = useState<'none' | 'weigh' | 'vaccinate' | 'transfer'>('none');

  if (!batch) return <PageContainer><LoadingCard label="Cargando el lote…" /></PageContainer>;

  return (
    <PageContainer>
      <PageHeader
        icon={Layers}
        title={batch.code}
        description={`${TYPE_LABEL[batch.batchType]} · ${batch.headCount} animales`}
        actions={<Button variant="outline" onClick={onBack}>← Volver</Button>}
      />

      {metrics && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Cabezas" value={fmt(metrics.common.headCount)} icon={Layers} tone="primary" />
          <StatCard label="Peso prom." value={`${fmt(metrics.common.avgWeightKg, 1)} kg`} icon={Scale} tone="blue" />
          <StatCard label="Uniformidad (CV)" value={metrics.common.uniformityCv != null ? `${fmt(metrics.common.uniformityCv, 1)}%` : '—'} tone="violet" />
          <StatCard label="GMD lote" value={metrics.common.avgGmd != null ? `${fmt(metrics.common.avgGmd, 3)} kg/d` : '—'} icon={Target} tone="amber" />
        </div>
      )}

      {metrics?.fattening && (
        <Card className="p-5">
          <h3 className="text-base font-semibold mb-2 flex items-center gap-2"><Target className="h-4 w-4" /> Proyección de faena</h3>
          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
            <div><span className="text-muted-foreground">Objetivo:</span> {fmt(metrics.fattening.targetWeightKg)} kg</div>
            <div><span className="text-muted-foreground">Días a faena:</span> {fmt(metrics.fattening.projectedFinishDays)}</div>
            <div><span className="text-muted-foreground">Fecha estimada:</span> {metrics.fattening.projectedFinishDate ?? '—'}</div>
          </div>
          {metrics.fattening.readyForSale && <Badge variant="success" className="mt-2">Listo para venta</Badge>}
        </Card>
      )}

      {metrics?.quarantine && (
        <Card className="p-5">
          <h3 className="text-base font-semibold mb-2 flex items-center gap-2"><ShieldAlert className="h-4 w-4" /> Cuarentena</h3>
          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
            <div><span className="text-muted-foreground">Días transcurridos:</span> {fmt(metrics.quarantine.daysElapsed)}</div>
            <div><span className="text-muted-foreground">Días restantes:</span> {fmt(metrics.quarantine.daysRemaining)}</div>
            <div>{metrics.quarantine.releaseReady ? <Badge variant="success">Lista para liberar</Badge> : <Badge variant="warning">En cuarentena</Badge>}</div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setPanel('weigh')}><Scale className="mr-1 h-4 w-4" /> Pesaje grupal</Button>
        <Button variant="outline" size="sm" onClick={() => setPanel('vaccinate')}><Syringe className="mr-1 h-4 w-4" /> Vacunación masiva</Button>
        <Button variant="outline" size="sm" onClick={() => setPanel('transfer')}><ArrowLeftRight className="mr-1 h-4 w-4" /> Transferir</Button>
      </div>

      {panel === 'weigh' && <WeighPanel batchId={batchId} onDone={() => setPanel('none')} />}
      {panel === 'vaccinate' && <VaccinatePanel batchId={batchId} onDone={() => setPanel('none')} />}
      {panel === 'transfer' && <TransferPanel batchId={batchId} farmId={farmId} members={batch.memberships} onDone={() => setPanel('none')} />}

      <Card className="p-5">
        <h3 className="text-base font-semibold mb-3">Miembros activos ({batch.memberships.length})</h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {batch.memberships.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <span>{m.animal.name ?? m.animal.officialTag ?? m.animal.id.slice(0, 6)}</span>
              <span className="text-muted-foreground">{m.animal.currentWeightKg ? `${fmt(Number(m.animal.currentWeightKg), 1)} kg` : '—'}</span>
            </div>
          ))}
        </div>
      </Card>
    </PageContainer>
  );
}

function WeighPanel({ batchId, onDone }: { batchId: string; onDone: () => void }) {
  const weigh = useBatchWeighing();
  const [totalWeightKg, setTotal] = useState('');
  const [headCount, setHead] = useState('');
  const [result, setResult] = useState<any>(null);

  const submit = async () => {
    const res = await weigh.mutateAsync({
      batchId,
      weighDate: todayLocalISO(),
      totalWeightKg: +totalWeightKg,
      headCount: +headCount,
    });
    setResult(res);
  };

  return (
    <Card className="p-5 space-y-3">
      <h3 className="text-base font-semibold">Pesaje grupal (báscula de corral)</h3>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Peso total (kg)"><Input type="number" value={totalWeightKg} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Nº cabezas"><Input type="number" value={headCount} onChange={(e) => setHead(e.target.value)} /></Field>
        <Button onClick={submit} disabled={weigh.isPending || !totalWeightKg || !headCount}>Registrar</Button>
        <Button variant="ghost" onClick={onDone}>Cerrar</Button>
      </div>
      {result && (
        <p className="text-sm text-emerald-600">
          {result.weighed} pesados · prom. {fmt(result.avgWeightKg, 1)} kg · uniformidad {fmt(result.uniformityCv, 1)}%
        </p>
      )}
    </Card>
  );
}

function VaccinatePanel({ batchId, onDone }: { batchId: string; onDone: () => void }) {
  const vacc = useBatchVaccination();
  const [form, setForm] = useState({ vaccine: '', doseMl: '2.5', route: 'Subcutánea', meatWithholdDays: '21' });
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async () => {
    const res = await vacc.mutateAsync({
      batchId,
      vaccine: form.vaccine,
      doseMl: +form.doseMl,
      route: form.route,
      applicationDate: todayLocalISO(),
      meatWithholdDays: form.meatWithholdDays ? +form.meatWithholdDays : undefined,
    });
    setMsg(`${res.vaccinated} animales vacunados`);
  };

  return (
    <Card className="p-5 space-y-3">
      <h3 className="text-base font-semibold">Vacunación masiva del lote</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Vacuna"><Input value={form.vaccine} onChange={(e) => setForm((s) => ({ ...s, vaccine: e.target.value }))} placeholder="Fiebre Aftosa" /></Field>
        <Field label="Dosis (mL)"><Input type="number" value={form.doseMl} onChange={(e) => setForm((s) => ({ ...s, doseMl: e.target.value }))} /></Field>
        <Field label="Vía"><Input value={form.route} onChange={(e) => setForm((s) => ({ ...s, route: e.target.value }))} /></Field>
        <Field label="Retiro carne (días)"><Input type="number" value={form.meatWithholdDays} onChange={(e) => setForm((s) => ({ ...s, meatWithholdDays: e.target.value }))} /></Field>
      </div>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={vacc.isPending || !form.vaccine}>Aplicar</Button>
        <Button variant="ghost" onClick={onDone}>Cerrar</Button>
      </div>
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
    </Card>
  );
}

function TransferPanel({
  batchId,
  farmId,
  members,
  onDone,
}: {
  batchId: string;
  farmId: string;
  members: { animal: { id: string; name: string | null; officialTag: string | null } }[];
  onDone: () => void;
}) {
  const { data: batches } = useBatches(farmId);
  const transfer = useBatchTransfer();
  const [toBatchId, setTo] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const targets = useMemo(() => (batches ?? []).filter((b) => b.id !== batchId), [batches, batchId]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const submit = async () => {
    await transfer.mutateAsync({ batchId, animalIds: picked, toBatchId });
    setMsg(`${picked.length} transferidos`);
    setPicked([]);
  };

  return (
    <Card className="p-5 space-y-3">
      <h3 className="text-base font-semibold">Pasar animales a otro lote</h3>
      <Field label="Lote destino">
        <select className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base md:h-9 md:text-sm" value={toBatchId} onChange={(e) => setTo(e.target.value)}>
          <option value="">Seleccionar…</option>
          {targets.map((b) => (
            <option key={b.id} value={b.id}>{b.code}</option>
          ))}
        </select>
      </Field>
      <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2">
        {members.map((m) => (
          <label key={m.animal.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <input type="checkbox" checked={picked.includes(m.animal.id)} onChange={() => toggle(m.animal.id)} />
            {m.animal.name ?? m.animal.officialTag ?? m.animal.id.slice(0, 6)}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={transfer.isPending || !toBatchId || !picked.length}>Transferir {picked.length || ''}</Button>
        <Button variant="ghost" onClick={onDone}>Cerrar</Button>
      </div>
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
    </Card>
  );
}
