import { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Beef, MapPin, Plus, Search } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import { usePaddocks } from '@/hooks/usePaddocks';
import { useBatches, useBatch } from '@/hooks/useBatches';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  FEMALE_STATUS_LABELS,
  MALE_STATUS_LABELS,
  STATUS_COLORS,
  type Animal,
} from '@/types/animal.types';
import { animalTag, animalWeightKg, formatAge } from '@/lib/animals';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { LoadingScreen } from '@/components/ui/loading';
import { ChapetaTag } from '@/components/animals/ChapetaTag';
import { cn } from '@/lib/utils';

const ALL_STATUS_OPTIONS = [
  ...Object.entries(FEMALE_STATUS_LABELS).map(([v, l]) => ({ value: v, label: l })),
  ...Object.entries(MALE_STATUS_LABELS)
    .filter(([v]) => !FEMALE_STATUS_LABELS[v])
    .map(([v, l]) => ({ value: v, label: l })),
];

const SIN_POTRERO = 'SIN_POTRERO';

function getStatusKey(animal: Animal): string | null | undefined {
  return animal.sex === 'FEMALE' ? animal.femaleStatus : animal.maleStatus;
}

function getStatusLabel(animal: Animal): string {
  const key = getStatusKey(animal);
  if (!key) return '—';
  return FEMALE_STATUS_LABELS[key] ?? MALE_STATUS_LABELS[key] ?? key;
}

function getStatusColor(animal: Animal): string {
  const key = getStatusKey(animal);
  return key ? (STATUS_COLORS[key] ?? 'bg-muted text-muted-foreground') : 'bg-muted text-muted-foreground';
}

const COLS = 'grid-cols-[1.1fr_1.8fr_0.8fr_0.8fr_1.4fr_1.3fr]';

/**
 * Atajos de arriba de la lista: los cortes que más se piden, a un toque, con
 * su cuenta al lado. Ponen los mismos filtros que los desplegables de abajo,
 * así que nunca se contradicen con ellos.
 */
const ATAJOS: { id: string; label: string; sex: string; status: string }[] = [
  { id: 'todos', label: 'Todos', sex: '', status: '' },
  { id: 'hembras', label: 'Hembras', sex: 'FEMALE', status: '' },
  { id: 'machos', label: 'Machos', sex: 'MALE', status: '' },
  { id: 'lactantes', label: 'En ordeño', sex: '', status: 'LACTANTE' },
  { id: 'prenadas', label: 'Preñadas', sex: '', status: 'PRENADA_CONFIRMADA' },
  { id: 'vacias', label: 'Vacías', sex: '', status: 'VACIA' },
];

/**
 * Dónde empieza la lista dentro del contenedor que de verdad hace scroll.
 *
 * La lista ya no tiene scroll propio (era una caja de 60vh dentro de una página
 * que también scrolleaba: dos barras, y el pulgar siempre movía la equivocada).
 * Ahora scrollea el <main> del layout, así que el virtualizador necesita saber
 * cuántos píxeles de encabezado y filtros hay por encima.
 */
function useScrollHost(listRef: React.RefObject<HTMLDivElement>, listo: boolean) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [margin, setMargin] = useState(0);

  useLayoutEffect(() => {
    // `listo` no se usa dentro: está en las dependencias porque el contenedor
    // de la lista no existe hasta que hay animales que pintar, y sin volver a
    // ejecutar esto en ese momento nos quedaríamos sin elemento que scrollea.
    const el = listRef.current;
    if (!el) return;
    const sc =
      (el.closest('main') as HTMLElement | null) ??
      (document.scrollingElement as HTMLElement | null);
    if (!sc) return;
    setHost(sc);
    const medir = () => {
      setMargin(el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop);
    };
    medir();
    // Lo de arriba (encabezado, filtros) cambia de alto al filtrar o al girar
    // el teléfono; sin volver a medir la lista queda corrida.
    const ro = new ResizeObserver(medir);
    if (el.parentElement) ro.observe(el.parentElement);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [listRef, listo]);

  return { host, margin };
}

export function AnimalsPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const online = useOnlineStatus();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sex, setSex] = useState('');
  const [status, setStatus] = useState('');
  const [paddockId, setPaddockId] = useState('');
  const [batchId, setBatchId] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  // Hato completo cacheado en IndexedDB → búsqueda instantánea y disponible offline
  const { data: herd, isLoading, isFetching } = useHerd(farmId!);
  const { data: paddocks = [] } = usePaddocks(farmId);
  const { data: batches = [] } = useBatches(farmId);
  // El lote no viaja en el animal: se resuelve pidiendo los miembros del lote
  // elegido. Solo se pide cuando hay uno elegido.
  const { data: batchDetail } = useBatch(batchId || null);

  const batchMembers = useMemo(() => {
    if (!batchId) return null;
    return new Set((batchDetail?.memberships ?? []).map((m) => m.animal.id));
  }, [batchId, batchDetail]);

  const animals = useMemo(() => {
    let list = herd ?? [];
    const q = debouncedSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
      );
    }
    if (sex) list = list.filter((a) => a.sex === sex);
    if (status) list = list.filter((a) => getStatusKey(a) === status);
    if (paddockId === SIN_POTRERO) list = list.filter((a) => !a.paddock);
    else if (paddockId) list = list.filter((a) => a.paddock?.id === paddockId);
    if (batchMembers) list = list.filter((a) => batchMembers.has(a.id));
    return list;
  }, [herd, debouncedSearch, sex, status, paddockId, batchMembers]);

  const listRef = useRef<HTMLDivElement>(null);
  const { host, margin } = useScrollHost(listRef, animals.length > 0);

  const virtualizer = useVirtualizer({
    count: animals.length,
    getScrollElement: () => host,
    estimateSize: () => 76,
    overscan: 8,
    scrollMargin: margin,
  });

  const virtualItems = virtualizer.getVirtualItems();

  // Cuenta de cada atajo sobre el hato completo (no sobre lo ya filtrado): es
  // lo que hay en la finca, no lo que se está viendo.
  const cuentas = useMemo(() => {
    const list = herd ?? [];
    return Object.fromEntries(
      ATAJOS.map((a) => [
        a.id,
        list.filter((x) => (!a.sex || x.sex === a.sex) && (!a.status || getStatusKey(x) === a.status)).length,
      ]),
    ) as Record<string, number>;
  }, [herd]);
  const hasFilters = !!(debouncedSearch || sex || status || paddockId || batchId);

  return (
    <PageContainer>
      <PageHeader
        icon={Beef}
        title="Animales"
        description={
          herd
            ? (
                <>
                  {hasFilters
                    ? `${animals.length} de ${herd.length} animales`
                    : `${herd.length} animales registrados`}
                  {isFetching && <span className="ml-2 text-primary">Actualizando...</span>}
                </>
              )
            : undefined
        }
        actions={
          <Button asChild>
            <Link to={`/farms/${farmId}/animals/new`}>
              <Plus className="h-4 w-4" />
              Registrar animal
            </Link>
          </Button>
        }
      />

      {/* Atajos */}
      {herd && herd.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none md:mx-0 md:flex-wrap md:px-0">
          {ATAJOS.filter((a) => a.id === 'todos' || cuentas[a.id]! > 0).map((a) => {
            const activo = sex === a.sex && status === a.status;
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={activo}
                onClick={() => {
                  setSex(a.sex);
                  setStatus(a.status);
                }}
                className={cn(
                  'flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
                  activo
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-accent',
                )}
              >
                {a.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs tabular-nums',
                    activo ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {cuentas[a.id]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Filtros */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Chapeta o nombre"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-11"
          />
        </div>
        <Select value={paddockId} onChange={(e) => setPaddockId(e.target.value)} aria-label="Potrero">
          <option value="">Todos los potreros</option>
          <option value={SIN_POTRERO}>Sin potrero asignado</option>
          {paddocks.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.headCount})
            </option>
          ))}
        </Select>
        <Select value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Lote de animales">
          <option value="">Todos los lotes de animales</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name ?? b.code}
            </option>
          ))}
        </Select>
        <Select value={sex} onChange={(e) => setSex(e.target.value)} aria-label="Sexo">
          <option value="">Todos los sexos</option>
          <option value="FEMALE">Hembra</option>
          <option value="MALE">Macho</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {ALL_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </Select>
      </div>

      {/* Encabezado de la tabla: solo en pantalla ancha; en el celular son tarjetas */}
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        <div
          className={`hidden ${COLS} gap-3 border-b border-border bg-muted/50 px-5 py-3 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground md:grid`}
        >
          <span>Chapeta</span>
          <span>Nombre / Raza</span>
          <span>Edad</span>
          <span>Peso</span>
          <span>Estado</span>
          <span>Potrero</span>
        </div>

        {isLoading && !herd ? (
          <LoadingScreen label="Cargando el hato…" className="h-40" />
        ) : animals.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center px-4 text-center text-muted-foreground">
            {herd && herd.length > 0 ? (
              <p>No se encontraron animales con esos filtros</p>
            ) : !online ? (
              <p>Sin conexión y sin inventario en caché. Conéctate para descargar el hato.</p>
            ) : (
              <>
                <p className="mb-3">No se encontraron animales</p>
                <Link
                  to={`/farms/${farmId}/animals/new`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Registrar el primero
                </Link>
              </>
            )}
          </div>
        ) : (
          <div ref={listRef} style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualItems.map((virtualRow) => {
              const animal = animals[virtualRow.index];
              if (!animal) return null;
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  onClick={() => navigate(`/farms/${farmId}/animals/${animal.id}`)}
                  className="absolute inset-x-0 top-0 cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-accent/50"
                  style={{ transform: `translateY(${virtualRow.start - margin}px)` }}
                >
                  <AnimalRow animal={animal} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageContainer>
  );
}

/**
 * En el celular es una tarjeta apilada; de tablet para arriba, un renglón de
 * tabla. La rejilla de cinco columnas dejaba cada dato en 60 px de ancho: se
 * leía "CO-9…" y ya.
 */
function AnimalRow({ animal }: { animal: Animal }) {
  const peso = animalWeightKg(animal);
  const pesoTxt = peso == null ? '—' : `${Math.round(peso)} kg`;
  const edad = formatAge(animal.birthDate);
  const potrero = animal.paddock?.name ?? 'Sin potrero';

  const estado = (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-medium',
        getStatusColor(animal),
      )}
    >
      {getStatusLabel(animal)}
    </span>
  );

  return (
    <>
      {/* Móvil */}
      <div className="flex items-start gap-3 px-4 py-3.5 md:hidden">
        <ChapetaTag animal={animal} className="mt-0.5 max-w-[45%]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-base font-semibold text-foreground">
              {animal.name ?? animal.breed ?? 'Sin nombre'}
            </p>
            {estado}
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {animal.name && animal.breed && <span>{animal.breed}</span>}
            <span>{edad}</span>
            <span className="font-semibold tabular-nums text-foreground">{pesoTxt}</span>
            <span className="truncate">{potrero}</span>
          </p>
        </div>
      </div>

      {/* Tablet y escritorio */}
      <div className={`hidden ${COLS} items-center gap-3 px-5 py-3 md:grid`}>
        <ChapetaTag animal={animal} />
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-label={animal.sex === 'FEMALE' ? 'Hembra' : 'Macho'}
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold',
              animal.sex === 'FEMALE' ? 'bg-chart-1/12 text-chart-1' : 'bg-chart-2/15 text-warning-foreground',
            )}
          >
            {animal.sex === 'FEMALE' ? '♀' : '♂'}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-foreground">{animal.name ?? '—'}</p>
            {animal.breed && <p className="truncate text-sm text-muted-foreground">{animal.breed}</p>}
          </div>
        </div>
        <span className="text-sm text-muted-foreground">{edad}</span>
        <span className="text-base font-semibold tabular-nums text-foreground">{pesoTxt}</span>
        {estado}
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="h-4 w-4 shrink-0 opacity-60" />
          <span className="truncate">{potrero}</span>
        </span>
      </div>
    </>
  );
}
