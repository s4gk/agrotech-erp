import { useState, useCallback, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ScanLine, CheckCircle2, AlertTriangle, HelpCircle, Usb, Radio, CloudOff, ChevronRight, Tag } from 'lucide-react';
import { useHidScanner } from '@/hooks/useHidScanner';
import { useRfidResolve, useRfidResolver, type ResolveResult } from '@/hooks/useRfid';
import { isOnline } from '@/lib/connectivity';
import { nuevoId } from '@/lib/offline-queue';
import { useHerd } from '@/hooks/useAnimals';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingCard } from '@/components/ui/loading';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { HeroBar, MobileHero, heroMuted } from '@/components/mobile/hero';
import { FOTOS, MCard, MPill } from '@/components/mobile/surfaces';
import { cn } from '@/lib/utils';

interface ScanLog {
  id: string;
  epc: string;
  outcome: ResolveResult['outcome'];
  animalLabel: string | null;
  /** Para enlazar la lectura con la ficha en el celular. */
  animalId?: string | null;
  at: string;
}

const OUTCOME_BADGE: Record<ResolveResult['outcome'], { variant: BadgeProps['variant']; label: string }> = {
  RESOLVED: { variant: 'success', label: 'Animal encontrado' },
  UNKNOWN_TAG: { variant: 'danger', label: 'Tag desconocido' },
  UNASSIGNED: { variant: 'warning', label: 'Tag sin asignar' },
  DUPLICATE: { variant: 'neutral', label: 'Duplicado' },
  INVALID: { variant: 'danger', label: 'Inválido' },
};

export function RfidScanPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const resolve = useRfidResolve();
  const resolveLocal = useRfidResolver(farmId!);
  const { data: herd, isLoading: herdLoading, isError: herdError, refetch: refetchHerd } = useHerd(farmId!);
  const [log, setLog] = useState<ScanLog[]>([]);
  const [manual, setManual] = useState('');
  const [autoOpen, setAutoOpen] = useState(true);
  const lastEpc = useRef('');

  const labelOf = useCallback(
    (animalId: string | null) => {
      if (!animalId) return null;
      const a = (herd ?? []).find((x) => x.id === animalId);
      return a ? a.name ?? a.officialTag ?? a.id.slice(0, 6) : animalId.slice(0, 6);
    },
    [herd],
  );

  const handleScan = useCallback(
    async (epc: string) => {
      if (epc === lastEpc.current) return; // anti-doble del HID
      lastEpc.current = epc;
      setTimeout(() => (lastEpc.current = ''), 400);
      const id = nuevoId();
      try {
        // Con señal manda el servidor (audita la lectura y dispara sus
        // efectos). Sin señal se resuelve con lo descargado y la lectura se
        // encola: en la manga no hay cobertura y el escaneo no puede pararse.
        let outcome: ResolveResult['outcome'];
        let animalId: string | null;
        if (isOnline()) {
          const res = await resolve.mutateAsync(epc);
          outcome = res.outcome;
          animalId = res.animalId;
        } else {
          const r = await resolveLocal(epc);
          outcome = r.outcome;
          animalId = r.animal?.id ?? null;
        }
        const label = labelOf(animalId);
        setLog((l) => [{ id, epc, outcome, animalLabel: label, animalId, at: new Date().toLocaleTimeString() }, ...l].slice(0, 30));
        if (outcome === 'RESOLVED' && animalId && autoOpen && farmId) {
          navigate(`/farms/${farmId}/animals/${animalId}`);
        }
      } catch {
        setLog((l) => [{ id, epc, outcome: 'INVALID' as const, animalLabel: null, at: new Date().toLocaleTimeString() }, ...l].slice(0, 30));
      }
    },
    [resolve, resolveLocal, labelOf, autoOpen, farmId, navigate],
  );

  useHidScanner(handleScan, true);
  const online = useOnlineStatus();
  const enviarManual = () => {
    if (manual.trim()) {
      handleScan(manual.trim());
      setManual('');
    }
  };

  return (
    <>
      {/* Celular (maqueta Rfid.dc.html): el blanco grande en el centro del
          encabezado es lo que se mira mientras se acerca el lector. */}
      <MobileHero className="pb-7">
        <HeroBar
          back={true}
          title="Escanear chapetas"
          actions={
            !online ? (
              <MPill className="bg-[rgba(255,216,138,.16)] text-[#ffd88a]">
                <CloudOff className="h-4 w-4" />
                Sin señal
              </MPill>
            ) : undefined
          }
        />
        <div className="flex flex-col items-center gap-3.5 pt-2">
          <div className="flex h-[210px] w-[210px] items-center justify-center rounded-full border border-white/[0.14]">
            <div className="flex h-40 w-40 items-center justify-center rounded-full border border-m-claro/35 bg-white/[0.07]">
              <div
                className={cn(
                  'flex h-[108px] w-[108px] items-center justify-center rounded-full bg-m-lima text-m-lima-ink shadow-[0_0_0_12px_rgba(124,193,66,.18),0_0_40px_rgba(124,193,66,.45)]',
                  resolve.isPending && 'animate-pulse',
                )}
              >
                <Radio className="h-11 w-11" />
              </div>
            </div>
          </div>
          <div className="text-center" aria-live="polite">
            <div className="text-2xl font-semibold leading-[30px]">
              {resolve.isPending ? 'Buscando…' : 'Listo para escanear'}
            </div>
            <div className={cn('text-sm', heroMuted)}>Acerque el lector a la oreja del animal</div>
          </div>
          {/* En vez de los modos de la maqueta (pesaje, inventario), que la
              lectura todavía no tiene: lo que sí existe, abrir la ficha sola. */}
          <button
            type="button"
            role="switch"
            aria-checked={autoOpen}
            onClick={() => setAutoOpen((v) => !v)}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold',
              autoOpen ? 'bg-m-lima text-m-lima-ink' : 'bg-white/[0.12] text-m-hero',
            )}
          >
            {autoOpen ? 'Abre la ficha al leer' : 'Solo anotar la lectura'}
          </button>
        </div>
      </MobileHero>

      <div className="flex flex-col gap-2.5 md:hidden">
        <MCard className="flex items-end gap-2 p-3">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="px-1 text-sm font-medium text-m-mut">Escribir el número</span>
            <input
              data-rfid-capture="false"
              inputMode="numeric"
              placeholder="840003456789123"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && enviarManual()}
              className="h-11 w-full min-w-0 rounded-[14px] border-0 bg-m-bg px-3.5 text-base text-m-ink outline-none focus:ring-2 focus:ring-m-lima"
            />
          </label>
          <Button
            onClick={enviarManual}
            disabled={resolve.isPending}
            className="h-11 rounded-[14px] bg-m-noche text-m-hero hover:bg-m-noche/90"
          >
            Buscar
          </Button>
        </MCard>

        <h2 className="mx-1 mb-0.5 mt-2 text-lg font-semibold leading-6">Lecturas recientes</h2>
        {log.length === 0 ? (
          <p className="rounded-[20px] bg-m-card p-5 text-center text-m-mut">Aún no hay lecturas en esta sesión.</p>
        ) : (
          log.map((entry) =>
            entry.outcome === 'RESOLVED' && entry.animalId ? (
              <Link
                key={entry.id}
                to={`/farms/${farmId}/animals/${entry.animalId}`}
                className="flex items-center gap-3 rounded-[20px] bg-m-card p-3 text-m-ink shadow-m-chip"
              >
                <img src={FOTOS.vacas} alt="" className="h-12 w-12 shrink-0 rounded-[14px] object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{entry.animalLabel ?? 'Animal'}</span>
                  <span className="block truncate text-sm tabular-nums text-m-mut">
                    {entry.at} · {entry.epc}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 text-m-mut" />
              </Link>
            ) : (
              <div
                key={entry.id}
                className={cn(
                  'flex items-center gap-3 rounded-[20px] p-3 shadow-m-chip',
                  entry.outcome === 'UNKNOWN_TAG' || entry.outcome === 'UNASSIGNED'
                    ? 'bg-[#fdf1d6] text-[#3d2a00]'
                    : 'bg-m-card text-m-ink',
                )}
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#fbe3ad] text-[#8a5a00]">
                  <Tag className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {entry.outcome === 'UNKNOWN_TAG' || entry.outcome === 'UNASSIGNED'
                      ? 'Chapeta sin dueño'
                      : OUTCOME_BADGE[entry.outcome].label}
                  </span>
                  <span className="block truncate text-sm tabular-nums opacity-80">{entry.epc}</span>
                </span>
                {(entry.outcome === 'UNKNOWN_TAG' || entry.outcome === 'UNASSIGNED') && (
                  <Link
                    to={`/farms/${farmId}/animals/new`}
                    className="flex h-11 shrink-0 items-center rounded-full bg-m-noche px-3.5 text-sm font-semibold text-m-hero"
                  >
                    Dar de alta
                  </Link>
                )}
              </div>
            ),
          )
        )}
      </div>

    <PageContainer className="max-md:space-y-0">
      <PageHeader
        className="max-md:hidden"
        icon={ScanLine}
        title="Escaneo RFID"
        description="Escáner USB (HID), Bluetooth o manual — identificación automática de animales"
      />

      {herdError ? (
        <ErrorState
          title="No se pudo cargar el hato"
          description="No fue posible obtener los animales de esta finca; los escaneos no podrán mostrar el nombre del animal hasta reintentar."
          onRetry={() => refetchHerd()}
        />
      ) : herdLoading ? (
        <LoadingCard label="Cargando el hato…" />
      ) : null}

      <Card className="p-6 max-md:hidden">
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Usb className="h-8 w-8" />
          </div>
          <p className="text-lg font-semibold">Listo para escanear</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Conecta el lector USB y escanea un arete. El sistema detecta el código, busca el animal y abre su ficha
            automáticamente.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoOpen} onChange={(e) => setAutoOpen(e.target.checked)} />
            Abrir ficha automáticamente al resolver
          </label>
        </div>

        <div className="mx-auto flex max-w-md items-end gap-2">
          <Field label="Captura manual / prueba" className="flex-1">
            <Input
              data-rfid-capture="false"
              placeholder="840003456789123"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && manual.trim()) {
                  handleScan(manual.trim());
                  setManual('');
                }
              }}
            />
          </Field>
          <Button onClick={() => { if (manual.trim()) { handleScan(manual.trim()); setManual(''); } }} disabled={resolve.isPending}>
            Resolver
          </Button>
        </div>
      </Card>

      <Card className="p-5 max-md:hidden">
        <h3 className="text-base font-semibold mb-3">Lecturas recientes</h3>
        {log.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay lecturas en esta sesión.</p>
        ) : (
          <div className="space-y-2">
            {log.map((entry) => {
              const b = OUTCOME_BADGE[entry.outcome];
              const Icon = entry.outcome === 'RESOLVED' ? CheckCircle2 : entry.outcome === 'UNKNOWN_TAG' ? HelpCircle : AlertTriangle;
              return (
                <div key={entry.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <span className="font-mono">{entry.epc}</span>
                  {entry.animalLabel && <span className="font-medium">→ {entry.animalLabel}</span>}
                  <Badge variant={b.variant} className="ml-auto">{b.label}</Badge>
                  <span className="text-sm text-muted-foreground">{entry.at}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </PageContainer>
    </>
  );
}
