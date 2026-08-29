import { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Beef, Plus } from 'lucide-react';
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

const COLS = 'grid-cols-[1.3fr_1.7fr_0.8fr_0.8fr_1.4fr_1.3fr]';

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

      {/* Filtros */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          type="text"
          placeholder="Buscar por chapeta o nombre..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="lg:col-span-1"
        />
        <Select value={paddockId} onChange={(e) => setPaddockId(e.target.value)} aria-label="Potrero">
          <option value="">Todos los potreros</option>
          <option value={SIN_POTRERO}>Sin potrero asignado</option>
          {paddocks.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.headCount})
            </option>
          ))}
        </Select>
        <Select value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Lote">
          <option value="">Todos los lotes</option>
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
      <div className="rounded-xl border border-border bg-card">
        <div
          className={`hidden ${COLS} rounded-t-xl border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid`}
        >
          <span>Chapeta</span>
          <span>Nombre / Raza</span>
          <span>Edad</span>
          <span>Peso</span>
          <span>Estado</span>
          <span>Potrero</span>
        </div>

        {isLoading && !herd ? (
          <div className="flex h-40 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
          </div>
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
                  className="absolute inset-x-0 top-0 cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50"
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

  return (
    <>
      {/* Móvil */}
      <div className="flex flex-col gap-1.5 px-4 py-3 md:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-base font-semibold text-foreground">{animalTag(animal)}</span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(animal)}`}
          >
            {getStatusLabel(animal)}
          </span>
        </div>
        {(animal.name || animal.breed) && (
          <p className="truncate text-sm text-muted-foreground">
            {[animal.name, animal.breed].filter(Boolean).join(' · ')}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>{edad}</span>
          <span>{pesoTxt}</span>
          <span className="truncate">{potrero}</span>
        </div>
      </div>

      {/* Tablet y escritorio */}
      <div className={`hidden ${COLS} items-center px-4 py-3 md:grid`}>
        <span className="truncate text-sm font-medium text-foreground">{animalTag(animal)}</span>
        <div className="min-w-0">
          <p className="truncate text-sm text-foreground">{animal.name ?? '—'}</p>
          {animal.breed && <p className="truncate text-sm text-muted-foreground">{animal.breed}</p>}
        </div>
        <span className="text-sm text-muted-foreground">{edad}</span>
        <span className="text-sm text-muted-foreground">{pesoTxt}</span>
        <span
          className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-sm font-medium ${getStatusColor(animal)}`}
        >
          {getStatusLabel(animal)}
        </span>
        <span className="truncate text-sm text-muted-foreground">{potrero}</span>
      </div>
    </>
  );
}
