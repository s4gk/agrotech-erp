import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CloudDownload, CloudOff, Hourglass, Link2, LogIn, RefreshCw, Trash2, Upload } from 'lucide-react';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useQueueState } from '@/hooks/useOfflineQueue';
import {
  describirCola,
  discardEntry,
  flushQueue,
  listMyQueue,
  retryEntry,
  type EstadoEntrada,
  type QueuedWrite,
} from '@/lib/offline-queue';
import { descargarFinca, ultimaDescarga, type ResultadoDescarga } from '@/lib/descarga-finca';

/**
 * Trabajo sin señal: bajar la finca antes de salir y ver qué falta por subir.
 *
 * Existe porque la cola era invisible: un número en una franja amarilla. Si
 * algo no subía, nadie sabía qué era ni por qué, y la única salida era
 * esperar. Aquí cada dato pendiente dice qué es, cuándo se apuntó y qué le
 * pasa; lo que el servidor rechazó trae el motivo y se reintenta o se
 * descarta A MANO (la cola nunca descarta sola).
 */
export function PendientesPage() {
  return (
    <PageContainer>
      <PageHeader
        icon={CloudOff}
        title="Trabajo sin señal"
        description="Baja la finca antes de salir al potrero y revisa lo que falta por subir."
      />
      <div className="space-y-4">
        <DescargaCard />
        <ColaCard />
      </div>
    </PageContainer>
  );
}

function haceCuanto(d: Date): string {
  const min = Math.round((Date.now() - d.getTime()) / 60_000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const dias = Math.round(h / 24);
  return `hace ${dias} ${dias === 1 ? 'día' : 'días'}`;
}

function DescargaCard() {
  const qc = useQueryClient();
  const online = useOnlineStatus();
  const { farmId, farm } = useActiveFarm();
  const [bajando, setBajando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDescarga | null>(null);
  const [ultima, setUltima] = useState<Date | null>(() => (farmId ? ultimaDescarga(farmId) : null));

  useEffect(() => {
    setUltima(farmId ? ultimaDescarga(farmId) : null);
    setResultado(null);
  }, [farmId]);

  async function bajar() {
    if (!farmId) return;
    setBajando(true);
    try {
      const r = await descargarFinca(qc, farmId);
      setResultado(r);
      setUltima(ultimaDescarga(farmId));
      const fallas = r.partes.filter((p) => !p.ok);
      if (fallas.length === 0) toast.ok('Finca descargada. Ya puedes trabajar sin señal.');
      else toast.error(`Se bajó casi todo; faltó: ${fallas.map((p) => p.nombre).join(', ')}.`);
    } finally {
      setBajando(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CloudDownload className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground">
            Descargar {farm ? farm.name : 'la finca'} para trabajar sin señal
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hato, chapetas electrónicas, potreros, tareas, ordeño, clientes y alertas quedan en el
            teléfono. Lo que ya abriste (panel, cartera) también se actualiza.
          </p>
          <p className="mt-2 text-sm font-medium text-foreground" data-testid="ultima-descarga">
            {ultima
              ? `Última descarga: ${ultima.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })} (${haceCuanto(ultima)})`
              : 'Esta finca todavía no se ha descargado en este teléfono.'}
          </p>
        </div>
        <Button onClick={bajar} disabled={!farmId || !online || bajando} className="w-full sm:w-auto">
          {bajando ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
          {bajando ? 'Descargando…' : 'Descargar ahora'}
        </Button>
      </div>
      {!farmId && <p className="mt-3 text-sm text-muted-foreground">Elige una finca arriba para descargarla.</p>}
      {!online && farmId && (
        <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">Para descargar hace falta señal.</p>
      )}
      {resultado && (
        <ul className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
          {resultado.partes.map((p) => (
            <li key={p.nombre} className={p.ok ? 'text-foreground' : 'text-rose-600 dark:text-rose-400'}>
              {p.ok ? '✓' : '✗'} {p.nombre}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ColaCard() {
  const qc = useQueryClient();
  const online = useOnlineStatus();
  const confirm = useConfirm();
  const estado = useQueueState();
  const [items, setItems] = useState<QueuedWrite[]>([]);
  const [subiendo, setSubiendo] = useState(false);

  const cargar = useCallback(async () => setItems(await listMyQueue()), []);
  // Cualquier cambio de la cola (subió algo, se encoló otra cosa) se refleja.
  useEffect(() => {
    void cargar();
  }, [cargar, estado.pending, estado.failed]);

  const descripcion = describirCola(items);

  async function subirAhora() {
    setSubiendo(true);
    try {
      const r = await flushQueue();
      r.invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (r.authRequired) toast.error('La sesión venció: entra de nuevo para subir lo pendiente.');
      else if (r.synced > 0) toast.ok(`Subieron ${r.synced} ${r.synced === 1 ? 'dato' : 'datos'}.`);
    } finally {
      setSubiendo(false);
      void cargar();
    }
  }

  async function reintentar(w: QueuedWrite) {
    await retryEntry(w.id);
    if (online) await subirAhora();
  }

  async function descartar(w: QueuedWrite) {
    const ok = await confirm({
      title: '¿Descartar este dato?',
      description: `«${w.label}» no se subirá nunca. Si es un dato real, habrá que apuntarlo otra vez.`,
      confirmLabel: 'Descartar',
      destructive: true,
    });
    if (!ok) return;
    await discardEntry(w.id);
    void cargar();
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-base font-semibold text-foreground">Pendientes por subir</h2>
        <Button
          variant="outline"
          onClick={subirAhora}
          disabled={!online || subiendo || estado.authRequired || estado.pending === 0}
        >
          <Upload className="h-4 w-4" />
          {subiendo ? 'Subiendo…' : 'Subir ahora'}
        </Button>
      </div>

      {estado.authRequired && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <LogIn className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <p>
            La sesión venció mientras no había señal. Nada se perdió: <Link to="/login" className="font-semibold underline">entra de nuevo</Link>{' '}
            con esta misma cuenta y todo sube solo.
          </p>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={CloudOff}
          title="Todo está subido"
          description="Lo que apuntes sin señal aparecerá aquí hasta que llegue al servidor."
        />
      ) : (
        <ul className="divide-y divide-border" data-testid="cola-pendientes">
          {items.map((w) => (
            <Fila
              key={w.id}
              w={w}
              estado={descripcion.get(w.id)}
              onReintentar={() => void reintentar(w)}
              onDescartar={() => void descartar(w)}
            />
          ))}
        </ul>
      )}

      {estado.otherAccounts > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Además hay {estado.otherAccounts} {estado.otherAccounts === 1 ? 'dato' : 'datos'} de otra cuenta en este
          teléfono. Suben cuando esa cuenta vuelva a entrar.
        </p>
      )}
    </Card>
  );
}

function Fila({
  w,
  estado,
  onReintentar,
  onDescartar,
}: {
  w: QueuedWrite;
  estado: EstadoEntrada | undefined;
  onReintentar: () => void;
  onDescartar: () => void;
}) {
  const cuando = new Date(w.createdAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <li className="flex flex-wrap items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{w.label}</p>
        <p className="text-sm text-muted-foreground">Apuntado {cuando}</p>
        {estado?.tipo === 'fallo' && (
          <p className="mt-1 flex items-start gap-1.5 text-sm text-rose-700 dark:text-rose-400">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              El servidor no lo aceptó{estado.error.status ? ` (${estado.error.status})` : ''}: {estado.error.message}
            </span>
          </p>
        )}
        {estado?.tipo === 'bloqueado' && (
          <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Espera a que suba «{estado.esperaA}».</span>
          </p>
        )}
        {estado?.tipo === 'esperando' && estado.ultimoError && (
          <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
            <Hourglass className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {estado.reintentos} {estado.reintentos === 1 ? 'intento' : 'intentos'} · último: {estado.ultimoError.message}
            </span>
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {estado?.tipo === 'fallo' ? (
          <Badge variant="danger">No subió</Badge>
        ) : estado?.tipo === 'bloqueado' ? (
          <Badge variant="neutral">En espera</Badge>
        ) : (
          <Badge variant="warning">Pendiente</Badge>
        )}
        {estado?.tipo === 'fallo' && (
          <Button size="sm" variant="outline" onClick={onReintentar}>
            <RefreshCw className="h-4 w-4" /> Reintentar
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDescartar} aria-label={`Descartar ${w.label}`}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}
