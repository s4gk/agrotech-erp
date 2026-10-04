import { useEffect, useMemo, useRef, useState } from 'react';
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
  Cell,
} from 'recharts';
import { Segmented } from '@/components/ui/segmented';
import { axisProps, gridProps, tooltipProps, CHART_COLORS, monthLabel } from '@/lib/chart';
import {
  Milk,
  Droplets,
  Users,
  FlaskConical,
  Search,
  AlertTriangle,
  Baby,
  Check,
  CloudOff,
  Loader2,
} from 'lucide-react';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import { useHerd } from '@/hooks/useAnimals';
import {
  useLactationStatus,
  useFarmProduction,
  useByMilker,
  useAnimalLactations,
  useLactationCurve,
  useOpenSession,
  usePatchRecord,
  useSession,
  useCloseSession,
  useOpenLactation,
  useRegisterTank,
  useSettleQuality,
  type QualitySettlement,
} from '@/hooks/useMilk';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { HelpTip } from '@/components/ui/help-tip';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { isQueued } from '@/lib/offline-queue';
import { cn } from '@/lib/utils';
import {
  animalTag,
  compareByTag,
  isLactating,
  milkWithhold,
  type ActiveWithhold,
} from '@/lib/animals';
import type { Animal } from '@/types/animal.types';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { todayLocalISO } from '@/lib/dates';

type Tab = 'dashboard' | 'capture' | 'curve' | 'quality';

/** «2026-10-03» → «sáb 3 oct». */
function lastDayLabel(period: string): string {
  const d = new Date(`${period.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? period
    : d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
}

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

      <Segmented
        label="Secciones de ordeño"
        value={tab}
        onChange={setTab}
        options={[
          ['dashboard', 'Tablero'],
          ['capture', 'Captura de ordeño'],
          ['curve', 'Curva de lactancia'],
          ['quality', 'Calidad'],
        ]}
      />

      {tab === 'dashboard' && statusError && !status ? (
        <ErrorState onRetry={() => refetchStatus()} />
      ) : tab === 'dashboard' && (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Los litros del día: la cifra por la que se abre esta pantalla. */}
            <Card className="relative flex flex-col overflow-hidden border-0 bg-primary p-6 text-primary-foreground lg:row-span-2">
              <Droplets aria-hidden className="absolute -right-6 -top-6 h-40 w-40 text-primary-foreground/[0.07]" />
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-foreground/70">
                Último día de ordeño{lastDay ? ` · ${lastDayLabel(lastDay.period)}` : ''}
              </p>
              <p className="mt-4 font-display text-6xl font-semibold leading-none sm:text-7xl">
                {fmt(todayLiters)}
                <span className="ml-2 font-sans text-2xl font-semibold text-primary-foreground/70">L</span>
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-primary-foreground/15 pt-4 lg:mb-6">
                <div>
                  <p className="text-sm text-primary-foreground/70">Promedio por vaca</p>
                  <p className="mt-0.5 font-display text-2xl font-semibold">{fmt(todayAvg, 1)} L</p>
                </div>
                {lastDay?.cowsMilked != null && (
                  <div>
                    <p className="text-sm text-primary-foreground/70">Vacas ordeñadas</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold">{fmt(lastDay.cowsMilked)}</p>
                  </div>
                )}
              </div>
              <Button
                variant="accent"
                className="mt-6 w-full lg:mt-auto"
                onClick={() => setTab('capture')}
              >
                <Milk className="h-5 w-5" />
                Abrir turno de ordeño
              </Button>
            </Card>

            <div className="grid grid-cols-3 gap-3 lg:col-span-2">
              <StatCard label="En lactancia" value={fmt(status?.lactating)} />
              <StatCard label="Secas" value={fmt(status?.dry)} />
              <StatCard label="DIM prom." value={fmt(status?.avgDim)} hint="días en leche" />
            </div>

            <Card className="p-5 lg:col-span-2">
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold text-foreground">Producción por mes</h2>
                <span className="text-sm text-muted-foreground">litros</span>
              </div>
              {monthly?.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={monthly} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="period" {...axisProps} tickFormatter={monthLabel} />
                    <YAxis {...axisProps} tickFormatter={(v: number) => fmt(v)} />
                    <Tooltip
                      {...tooltipProps}
                      labelFormatter={(p: string) => monthLabel(p)}
                      formatter={(v: number) => [`${fmt(v)} L`, 'Litros']}
                    />
                    <Bar dataKey="totalLiters" radius={[6, 6, 0, 0]} name="Litros" maxBarSize={56}>
                      {/* El mes en curso, en trigo: va a medias y no se compara igual. */}
                      {monthly.map((m, i) => (
                        <Cell key={m.period} fill={i === monthly.length - 1 ? CHART_COLORS[2] : CHART_COLORS[1]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState title="Sin producción registrada" description="Captura sesiones de ordeño para ver la tendencia." />
              )}
            </Card>
          </div>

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
  const max = Math.max(...data.map((m) => m.totalLiters ?? 0), 1);
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold text-foreground">
        <Users className="h-5 w-5 text-primary" /> Por ordeñador
      </h2>
      <div className="space-y-3">
        {data.map((m) => (
          <div key={m.milkerId ?? 'none'}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-foreground">{m.milkerName}</span>
              <span className="tabular-nums text-muted-foreground">
                <strong className="font-bold text-foreground">{fmt(m.totalLiters, 1)} L</strong> · {m.records} registros
              </span>
            </div>
            <span className="mt-1.5 block h-2 rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-chart-1"
                style={{ width: `${(((m.totalLiters ?? 0) / max) * 100).toFixed(1)}%` }}
              />
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ─── Captura de ordeño ───────────────────────────────────────────────────────

/**
 * La pantalla donde se pasa media hora de la mañana.
 *
 * Tres cosas que antes se perdían y ahora no:
 *
 * 1. **Nada se guarda al final.** Cada litro escrito sale solo, con retardo, al
 *    `PATCH .../records` (guardado incremental de F4). Si el celular se apaga en
 *    la vaca 18, las 17 anteriores ya están en el servidor. Al volver a entrar
 *    la sesión abierta se retoma y la rejilla se repuebla.
 * 2. **Sin señal tampoco se pierde.** Lo escrito queda en IndexedDB (borrador
 *    local) y además se encola con `coalesceKey` por sesión+vaca, así que
 *    corregir seis veces la misma vaca manda una sola petición al reconectar.
 * 3. **La vaca en retiro no se ordeña al tanque.** Franja roja, fecha de fin y
 *    casilla bloqueada. Se puede desbloquear, pero hay que decir que sí: es la
 *    diferencia entre echar la leche al tanque y echarla a los terneros.
 */

const DRAFT_PREFIX = 'agrotech-milk-draft:';
const SESSION_PREFIX = 'agrotech-milk-session:';
/** Retardo del guardado: lo justo para no mandar una petición por tecla. */
const SAVE_DEBOUNCE_MS = 800;

type RowState = 'saving' | 'saved' | 'queued' | 'error';

const SHIFT_LABELS: Record<string, string> = { AM: 'mañana', PM: 'tarde', THIRD: 'tercer ordeño' };

function readStoredSession(farmId: string): string | null {
  try {
    return window.localStorage.getItem(SESSION_PREFIX + farmId);
  } catch {
    return null;
  }
}

function writeStoredSession(farmId: string, sessionId: string | null) {
  try {
    if (sessionId) window.localStorage.setItem(SESSION_PREFIX + farmId, sessionId);
    else window.localStorage.removeItem(SESSION_PREFIX + farmId);
  } catch {
    /* modo privado: se pierde el retomar, no los datos */
  }
}

function CapturePanel({ farmId }: { farmId: string }) {
  const { data: herd } = useHerd(farmId);
  const online = useOnlineStatus();
  const confirm = useConfirm();

  const [sessionDate, setSessionDate] = useState(todayLocalISO());
  const [shift, setShift] = useState('AM');
  const [sessionId, setSessionId] = useState<string | null>(() => readStoredSession(farmId));
  const [liters, setLiters] = useState<Record<string, string>>({});
  const [rowState, setRowState] = useState<Record<string, RowState>>({});
  const [search, setSearch] = useState('');
  const [soloLactancia, setSoloLactancia] = useState(true);
  const [desbloqueadas, setDesbloqueadas] = useState<Set<string>>(new Set());
  const [partoDe, setPartoDe] = useState<Animal | null>(null);
  const [hidratado, setHidratado] = useState(false);

  const openSession = useOpenSession(farmId);
  const patchRecord = usePatchRecord();
  const closeSession = useCloseSession();
  const openLactation = useOpenLactation();
  const sesion = useSession(sessionId);

  // Temporizadores por vaca + lo que todavía no ha salido, para poder vaciarlo
  // todo antes de cerrar la sesión.
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendientes = useRef<Map<string, string>>(new Map());

  const draftKey = sessionId ? DRAFT_PREFIX + sessionId : null;

  // ── Retomar: borrador local primero, luego lo que el servidor ya tiene ──
  useEffect(() => {
    let vivo = true;
    if (!sessionId) {
      setHidratado(true);
      return;
    }
    setHidratado(false);
    idbGet<Record<string, string>>(DRAFT_PREFIX + sessionId).then((draft) => {
      if (!vivo) return;
      if (draft) setLiters((prev) => ({ ...draft, ...prev }));
      setHidratado(true);
    });
    return () => {
      vivo = false;
    };
  }, [sessionId]);

  // El servidor rellena los huecos, nunca pisa lo que el ganadero está
  // escribiendo ahora mismo: el borrador local es más nuevo por definición.
  useEffect(() => {
    const detalle = sesion.data;
    if (!detalle || !hidratado) return;
    if (detalle.status !== 'OPEN') {
      writeStoredSession(farmId, null);
      setSessionId(null);
      return;
    }
    setShift(detalle.shift);
    setSessionDate(detalle.sessionDate.slice(0, 10));
    setLiters((prev) => {
      const next = { ...prev };
      for (const r of detalle.records ?? []) {
        if (next[r.animalId] == null) next[r.animalId] = String(Number(r.liters));
      }
      return next;
    });
    setRowState((prev) => {
      const next = { ...prev };
      for (const r of detalle.records ?? []) if (!next[r.animalId]) next[r.animalId] = 'saved';
      return next;
    });
  }, [sesion.data, hidratado, farmId]);

  useEffect(() => () => {
    Object.values(timers.current).forEach(clearTimeout);
  }, []);

  // ── Lista de vacas ──
  const hembras = useMemo(
    () => (herd ?? []).filter((a) => a.sex === 'FEMALE' && a.isActive).sort(compareByTag),
    [herd],
  );
  const enLactancia = useMemo(() => hembras.filter(isLactating), [hembras]);
  // Si ninguna hembra tiene el estado al día, filtrar por lactancia dejaría la
  // pantalla vacía y el ordeño sin dónde apuntarse. En ese caso se muestran
  // todas y se dice por qué.
  const sinEstados = enLactancia.length === 0;
  const base = soloLactancia && !sinEstados ? enLactancia : hembras;

  const vacas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((a) =>
      `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
    );
  }, [base, search]);

  const apuntadas = useMemo(
    () => Object.entries(liters).filter(([, v]) => v !== '' && Number(v) > 0),
    [liters],
  );
  const totalLitros = apuntadas.reduce((s, [, v]) => s + Number(v), 0);

  // ── Guardado incremental ──
  async function guardar(animalId: string, raw: string) {
    pendientes.current.delete(animalId);
    if (!sessionId) return;
    if (raw.trim() === '') return; // borrar el campo no borra el renglón guardado
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      setRowState((s) => ({ ...s, [animalId]: 'error' }));
      return;
    }
    setRowState((s) => ({ ...s, [animalId]: 'saving' }));
    try {
      const res = await patchRecord.mutateAsync({ sessionId, animalId, liters: n });
      setRowState((s) => ({ ...s, [animalId]: isQueued(res) ? 'queued' : 'saved' }));
    } catch {
      setRowState((s) => ({ ...s, [animalId]: 'error' }));
    }
  }

  function escribir(animalId: string, value: string) {
    // Borrar la casilla es "no he apuntado nada", no "apunta cero": se quita del
    // borrador para que al recargar vuelva a salir lo que el servidor tenga
    // guardado de esa vaca. El PATCH no sabe borrar renglones y está bien así.
    if (value.trim() === '') {
      clearTimeout(timers.current[animalId]);
      pendientes.current.delete(animalId);
      setLiters((prev) => {
        const next = { ...prev };
        delete next[animalId];
        if (draftKey) void idbSet(draftKey, next);
        return next;
      });
      setRowState((s) => {
        const next = { ...s };
        delete next[animalId];
        return next;
      });
      return;
    }
    setLiters((prev) => {
      const next = { ...prev, [animalId]: value };
      if (draftKey) void idbSet(draftKey, next);
      return next;
    });
    pendientes.current.set(animalId, value);
    setRowState((s) => ({ ...s, [animalId]: 'saving' }));
    clearTimeout(timers.current[animalId]);
    timers.current[animalId] = setTimeout(() => void guardar(animalId, value), SAVE_DEBOUNCE_MS);
  }

  /** Vacía lo que quedó en el aire. Se llama antes de cerrar. */
  async function vaciarPendientes() {
    const enCola = [...pendientes.current.entries()];
    Object.values(timers.current).forEach(clearTimeout);
    timers.current = {};
    for (const [animalId, value] of enCola) await guardar(animalId, value);
  }

  // ── Abrir / cerrar sesión ──
  const start = async () => {
    if (!online) {
      toast.error('Abrir el turno necesita señal: el servidor tiene que dar el número de sesión.');
      return;
    }
    try {
      const s = await openSession.mutateAsync({ sessionDate, shift });
      writeStoredSession(farmId, s.id);
      setSessionId(s.id);
      setLiters({});
      setRowState({});
      toast.ok(`Turno de la ${SHIFT_LABELS[shift] ?? shift} abierto. Ya puedes apuntar.`);
    } catch {
      toast.error('No se pudo abrir el turno. Revisa que no haya otro abierto igual.');
    }
  };

  const finish = async () => {
    if (!sessionId) return;
    await vaciarPendientes();
    const enCola = Object.values(rowState).filter((s) => s === 'queued').length;
    const ok = await confirm({
      title: '¿Cerrar el ordeño?',
      description:
        `Vas a cerrar con ${apuntadas.length} vaca${apuntadas.length === 1 ? '' : 's'} y ` +
        `${totalLitros.toLocaleString('es-CO', { maximumFractionDigits: 1 })} litros. ` +
        (enCola > 0
          ? `Ojo: ${enCola} renglón(es) siguen esperando señal y entrarán al reconectar.`
          : 'Después de cerrar no se pueden apuntar más litros en este turno.'),
      confirmLabel: 'Cerrar ordeño',
    });
    if (!ok) return;
    try {
      const res = await closeSession.mutateAsync(sessionId);
      toast.ok(`Ordeño cerrado: ${fmt(res.totalLiters, 1)} L de ${res.cowsMilked} vacas.`);
      if (draftKey) void idbDel(draftKey);
      writeStoredSession(farmId, null);
      setSessionId(null);
      setLiters({});
      setRowState({});
      setDesbloqueadas(new Set());
    } catch {
      toast.error('No se pudo cerrar el turno. Vuelve a intentarlo.');
    }
  };

  async function desbloquear(a: Animal, retiro: ActiveWithhold) {
    const ok = await confirm({
      title: `${animalTag(a)} está en retiro de leche`,
      description: (
        <>
          Su leche no puede ir al tanque hasta el{' '}
          <strong>{retiro.until.toLocaleDateString('es-CO')}</strong>
          {retiro.daysLeft > 0 ? ` (faltan ${retiro.daysLeft} día${retiro.daysLeft === 1 ? '' : 's'})` : ' (termina hoy)'}.
          Apunta los litros solo si vas a descartarlos o dárselos a los terneros.
        </>
      ),
      confirmLabel: 'Apuntar de todos modos',
      destructive: true,
    });
    if (ok) setDesbloqueadas((s) => new Set(s).add(a.id));
  }

  async function registrarParto(fecha: string) {
    if (!partoDe) return;
    const a = partoDe;
    setPartoDe(null);
    try {
      const res = await openLactation.mutateAsync({ animalId: a.id, calvingDate: fecha });
      toast.ok(
        isQueued(res)
          ? `Parto de ${animalTag(a)} guardado sin señal. Se manda solo al reconectar.`
          : `Parto de ${animalTag(a)} apuntado: empieza lactancia.`,
      );
    } catch {
      toast.error(`No se pudo apuntar el parto de ${animalTag(a)}.`);
    }
  }

  // ── Turno sin abrir ──
  if (!sessionId) {
    return (
      <Card className="p-5">
        <h3 className="mb-3 font-semibold text-foreground">Abrir turno de ordeño</h3>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Fecha">
            <Input type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} />
          </Field>
          <Field label="Turno">
            <Select value={shift} onChange={(e) => setShift(e.target.value)} className="w-48">
              <option value="AM">Mañana</option>
              <option value="PM">Tarde</option>
              <option value="THIRD">Tercer ordeño</option>
            </Select>
          </Field>
          <Button onClick={start} disabled={openSession.isPending}>
            {openSession.isPending ? 'Abriendo…' : 'Abrir turno'}
          </Button>
        </div>
        {!online && (
          <p className="mt-3 text-sm text-warning-foreground">
            Sin señal no se puede abrir un turno nuevo. Si ya tenías uno abierto, se retoma solo al
            volver a entrar.
          </p>
        )}
      </Card>
    );
  }

  // ── Turno abierto ──
  return (
    <>
      <Card className="p-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">Turno de la {SHIFT_LABELS[shift] ?? shift} abierto</Badge>
              <span className="text-sm text-muted-foreground">
                {apuntadas.length} de {base.length} vacas ·{' '}
                <strong className="text-foreground">{fmt(totalLitros, 1)} L</strong>
              </span>
              {!online && <Badge variant="warning">Sin señal: se guarda en el teléfono</Badge>}
            </div>
            <Button onClick={finish} disabled={closeSession.isPending}>
              {closeSession.isPending ? 'Cerrando…' : 'Cerrar y calcular'}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar chapeta o nombre…"
                className="pl-9"
              />
            </div>
            <Select
              className="w-full sm:w-56"
              value={soloLactancia ? 'lactancia' : 'todas'}
              onChange={(e) => setSoloLactancia(e.target.value === 'lactancia')}
              aria-label="Qué vacas mostrar"
            >
              <option value="lactancia">Solo en lactancia ({enLactancia.length})</option>
              <option value="todas">Todas las hembras ({hembras.length})</option>
            </Select>
          </div>

          {sinEstados && (
            <p className="text-sm text-warning-foreground">
              Ninguna hembra figura como lactante o recién parida, así que se muestran todas. Apunta
              el parto con el botón de cada vaca para que la lista se afine sola.
            </p>
          )}

          <p className="text-sm text-muted-foreground">
            Cada litro que escribas se guarda solo. Puedes cerrar la pantalla y seguir después.
          </p>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {vacas.map((a) => (
              <FilaVaca
                key={a.id}
                animal={a}
                value={liters[a.id] ?? ''}
                estado={rowState[a.id]}
                desbloqueada={desbloqueadas.has(a.id)}
                onChange={(v) => escribir(a.id, v)}
                onDesbloquear={(retiro) => void desbloquear(a, retiro)}
                onParto={() => setPartoDe(a)}
              />
            ))}
            {vacas.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
                Ninguna vaca coincide con la búsqueda.
              </p>
            )}
          </div>
        </div>
      </Card>

      {partoDe && (
        <PartoDialog
          animal={partoDe}
          pendiente={openLactation.isPending}
          onCancel={() => setPartoDe(null)}
          onConfirm={registrarParto}
        />
      )}
    </>
  );
}

/** Un renglón del ordeño: la vaca, su casilla de litros y su aviso de retiro. */
function FilaVaca({
  animal,
  value,
  estado,
  desbloqueada,
  onChange,
  onDesbloquear,
  onParto,
}: {
  animal: Animal;
  value: string;
  estado?: RowState;
  desbloqueada: boolean;
  onChange: (v: string) => void;
  onDesbloquear: (retiro: ActiveWithhold) => void;
  onParto: () => void;
}) {
  const retiro = milkWithhold(animal);
  const bloqueada = !!retiro && !desbloqueada;
  const tag = animalTag(animal);

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border px-3 py-2',
        retiro
          ? 'border-l-4 border-danger/40 bg-danger/5'
          : 'border-border',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-medium text-foreground">
          {tag}
          {animal.name && <span className="ml-2 font-normal text-muted-foreground">{animal.name}</span>}
        </p>
        {retiro ? (
          <p className="flex items-center gap-1 text-sm font-medium text-danger-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Retiro de leche hasta el {retiro.until.toLocaleDateString('es-CO')}
            {retiro.daysLeft === 0 ? ' (hoy)' : ` (${retiro.daysLeft} d)`}
          </p>
        ) : (
          animal.paddock && (
            <p className="truncate text-sm text-muted-foreground">{animal.paddock.name}</p>
          )
        )}
      </div>

      {bloqueada ? (
        <Button variant="outline" size="sm" onClick={() => onDesbloquear(retiro!)}>
          Desbloquear
        </Button>
      ) : (
        <div className="flex items-center gap-1">
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            placeholder="L"
            className="w-24 text-right"
            aria-label={`Litros de ${tag}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <EstadoRenglon estado={estado} />
        </div>
      )}

      <Button
        variant="ghost"
        size="sm"
        title={`Apuntar parto de ${tag}`}
        aria-label={`Apuntar parto de ${tag}`}
        onClick={onParto}
      >
        <Baby className="h-5 w-5" />
      </Button>
    </div>
  );
}

/** El puntito que dice si el renglón ya salió, está en cola o falló. */
function EstadoRenglon({ estado }: { estado?: RowState }) {
  if (!estado) return <span className="w-5" />;
  if (estado === 'saving')
    return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Guardando" />;
  if (estado === 'saved')
    return <Check className="h-5 w-5 text-success-foreground" aria-label="Guardado" />;
  if (estado === 'queued')
    return <CloudOff className="h-5 w-5 text-warning-foreground" aria-label="En cola, sin señal" />;
  return <AlertTriangle className="h-5 w-5 text-destructive" aria-label="No se pudo guardar" />;
}

/**
 * "+ Parto" abría una lactancia de un toque, con la fecha del turno, sin
 * preguntar. Un dedo torcido en la rejilla del ordeño reescribía la vida
 * reproductiva de la vaca. Ahora hay que confirmar y decir cuándo parió.
 */
function PartoDialog({
  animal,
  pendiente,
  onCancel,
  onConfirm,
}: {
  animal: Animal;
  pendiente: boolean;
  onCancel: () => void;
  onConfirm: (fecha: string) => void;
}) {
  const [fecha, setFecha] = useState(todayLocalISO());
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <Card className="w-full max-w-sm p-5">
        <h3 className="font-semibold text-foreground">Apuntar parto de {animalTag(animal)}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Se abre una lactancia nueva desde la fecha del parto. Si la vaca ya tenía una abierta, se
          cierra sola.
        </p>
        <Field label="¿Qué día parió?" className="mt-4">
          <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button onClick={() => onConfirm(fecha)} disabled={pendiente}>
            {pendiente ? 'Guardando…' : 'Apuntar parto'}
          </Button>
        </div>
      </Card>
    </div>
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
            <StatCard
              label={<span className="inline-flex items-center gap-0.5">Ajuste de la curva<HelpTip term="curvaWood" /></span>}
              value={curve.wood ? curve.wood.r2.toFixed(3) : '—'}
              hint="1,000 = la curva calca los ordeños"
              tone="violet"
            />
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
              <Line type="monotone" dataKey="real" stroke={CHART_COLORS[1]} strokeWidth={2.5} dot name="Real" connectNulls />
              <Line type="monotone" dataKey="wood" stroke={CHART_COLORS[2]} strokeWidth={2} dot={false} strokeDasharray="5 5" name="Wood" connectNulls />
              {curve.peak && (
                <ReferenceDot x={curve.peak.peakDim} y={curve.peak.peakLiters} r={5} fill={CHART_COLORS[4]} stroke="none" />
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
      {saved && <p className="text-sm text-success-foreground">{saved}</p>}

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
                <span className={a.perLiter < 0 ? 'text-danger-foreground' : 'text-success-foreground'}>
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
