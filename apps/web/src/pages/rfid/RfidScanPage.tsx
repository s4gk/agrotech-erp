import { useState, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ScanLine, CheckCircle2, AlertTriangle, HelpCircle, Usb } from 'lucide-react';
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

interface ScanLog {
  id: string;
  epc: string;
  outcome: ResolveResult['outcome'];
  animalLabel: string | null;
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
        setLog((l) => [{ id, epc, outcome, animalLabel: label, at: new Date().toLocaleTimeString() }, ...l].slice(0, 30));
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

  return (
    <PageContainer>
      <PageHeader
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

      <Card className="p-6">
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

      <Card className="p-5">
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
  );
}
