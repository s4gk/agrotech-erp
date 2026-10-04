import { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  History,
  ShieldCheck,
  ShieldAlert,
  Baby,
  ShoppingCart,
  DollarSign,
  Skull,
  Scale,
  Milk,
  Moon,
  Syringe,
  Pill,
  Thermometer,
  Heart,
  Stethoscope,
  Layers,
  Truck,
  FileText,
  Circle,
} from 'lucide-react';
import { useClinicalHistory, useVerifyChain, type EventCategory, type TimelineEntry } from '@/hooks/useTraceability';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingCard } from '@/components/ui/loading';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  baby: Baby, 'shopping-cart': ShoppingCart, 'dollar-sign': DollarSign, skull: Skull,
  scale: Scale, milk: Milk, moon: Moon, syringe: Syringe, pill: Pill, thermometer: Thermometer,
  heart: Heart, stethoscope: Stethoscope, layers: Layers, truck: Truck, 'file-text': FileText,
  edit: FileText, circle: Circle,
};

const CAT_LABEL: Record<EventCategory, string> = {
  CICLO_VIDA: 'Ciclo de vida',
  SANITARIO: 'Sanitario',
  REPRODUCTIVO: 'Reproductivo',
  PRODUCTIVO: 'Productivo',
  MANEJO: 'Manejo',
};
const CAT_COLOR: Record<EventCategory, string> = {
  CICLO_VIDA: 'bg-muted-foreground',
  SANITARIO: 'bg-danger',
  REPRODUCTIVO: 'bg-chart-5',
  PRODUCTIVO: 'bg-info',
  MANEJO: 'bg-warning',
};

const fmtDate = (s: string) =>
  new Date(s).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' });

export function AnimalTimelinePage() {
  const { farmId, animalId } = useParams<{ farmId: string; animalId: string }>();
  const { data: history, isLoading, isError, refetch } = useClinicalHistory(animalId);
  const { data: chain } = useVerifyChain(animalId);
  const [filter, setFilter] = useState<EventCategory | ''>('');

  const entries = useMemo(
    () => (history?.timeline ?? []).filter((e) => !filter || e.category === filter),
    [history, filter],
  );

  const animalName =
    history?.animal.name ?? history?.animal.officialTag ?? history?.animal.privateTag ?? 'Animal';

  return (
    <PageContainer>
      <PageHeader
        icon={History}
        title="Historia clínica"
        description={`Línea temporal completa de ${animalName} — trazabilidad de la cuna a la venta`}
        actions={
          animalId && farmId ? (
            <Link to={`/farms/${farmId}/animals/${animalId}`}>
              <Button variant="outline">← Ficha del animal</Button>
            </Link>
          ) : null
        }
      />

      {isError && !history ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <LoadingCard label="Cargando la historia clínica…" />
      ) : !history ? (
        <EmptyState icon={History} title="Sin historia" description="Este animal no tiene eventos registrados." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Eventos totales" value={history.totalEvents} icon={History} tone="primary" />
            <StatCard
              label="Estado"
              value={String((history.derivedState as any).lifecycle ?? '—')}
              tone="slate"
            />
            <StatCard
              label="Partos"
              value={String((history.derivedState as any).calvings ?? 0)}
              tone="violet"
            />
            <StatCard
              label="Integridad"
              value={chain ? (chain.intact ? 'Verificada' : '¡Alterada!') : '—'}
              icon={chain?.intact === false ? ShieldAlert : ShieldCheck}
              tone={chain?.intact === false ? 'rose' : 'primary'}
              hint={chain ? `${chain.events} eventos encadenados` : undefined}
            />
          </div>

          {chain && !chain.intact && (
            <Card className="border-danger/40 bg-danger/5 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-danger-foreground">
                <ShieldAlert className="h-4 w-4" /> Cadena de integridad comprometida
              </p>
              <ul className="mt-2 text-sm text-muted-foreground">
                {chain.broken.map((b) => (
                  <li key={b.sequence}>· Evento #{b.sequence}: {b.reason}</li>
                ))}
              </ul>
            </Card>
          )}

          {/* Filtros por categoría */}
          <div className="flex flex-wrap gap-2">
            <Button variant={filter === '' ? 'default' : 'outline'} size="sm" onClick={() => setFilter('')}>
              Todo
            </Button>
            {(Object.keys(CAT_LABEL) as EventCategory[]).map((c) => (
              <Button key={c} variant={filter === c ? 'default' : 'outline'} size="sm" onClick={() => setFilter(c)}>
                {CAT_LABEL[c]}
                {history.eventsByCategory[c] ? ` (${history.eventsByCategory[c]})` : ''}
              </Button>
            ))}
          </div>

          {/* Línea temporal */}
          <Card className="p-5">
            {entries.length === 0 ? (
              <EmptyState title="Sin eventos en esta categoría" />
            ) : (
              <ol className="relative space-y-5 border-l-2 border-border pl-6">
                {entries.map((e) => (
                  <TimelineRow key={e.id} entry={e} />
                ))}
              </ol>
            )}
          </Card>
        </>
      )}
    </PageContainer>
  );
}

function TimelineRow({ entry }: { entry: TimelineEntry }) {
  const Icon = ICONS[entry.icon] ?? Circle;
  return (
    <li className="relative">
      <span
        className={`absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full ${CAT_COLOR[entry.category]} ring-4 ring-background`}
      >
        <Icon className="h-3 w-3 text-white" />
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{entry.title}</span>
        <Badge variant="neutral">{CAT_LABEL[entry.category]}</Badge>
        {entry.corrected && <Badge variant="warning">Corregido</Badge>}
        {entry.source !== 'WEB' && <Badge variant="info">{entry.source}</Badge>}
        <span className="ml-auto text-sm text-muted-foreground">{fmtDate(entry.occurredAt)}</span>
      </div>
      {entry.summary && <p className="mt-0.5 text-sm text-muted-foreground">{entry.summary}</p>}
      {entry.notes && <p className="mt-0.5 text-sm italic text-muted-foreground">“{entry.notes}”</p>}
    </li>
  );
}
