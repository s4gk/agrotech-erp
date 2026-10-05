import { useRef, useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Beef, ChevronRight, Plus, Radio, Search, SlidersHorizontal } from 'lucide-react';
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
import { animalTag, animalWeightKg, formatAge, isLactating } from '@/lib/animals';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { LoadingScreen } from '@/components/ui/loading';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { HeroBar, HeroLink, MobileHero, heroMuted } from '@/components/mobile/hero';
import { FilterChips, MPill, TagBlock } from '@/components/mobile/surfaces';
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

  // ── Celular: pastillas rápidas sobre los mismos filtros de escritorio ──
  // «Hembras», «Machos» y «Sin potrero» son atajos de los selects de abajo; el
  // resto (lote, estado, un potrero en particular) sigue en «Más filtros».
  const { farm } = useActiveFarm();
  const [showFilters, setShowFilters] = useState(false);
  const chip = paddockId === SIN_POTRERO ? SIN_POTRERO : sex || 'TODOS';
  const total = herd ?? [];
  const chipOptions = [
    { value: 'TODOS', label: 'Todos' },
    { value: 'FEMALE', label: 'Hembras', count: total.filter((a) => a.sex === 'FEMALE').length },
    { value: 'MALE', label: 'Machos', count: total.filter((a) => a.sex === 'MALE').length },
    { value: SIN_POTRERO, label: 'Sin potrero', count: total.filter((a) => !a.paddock).length },
  ];
  function pickChip(v: string) {
    setSex(v === 'FEMALE' || v === 'MALE' ? v : '');
    setPaddockId(v === SIN_POTRERO ? SIN_POTRERO : '');
  }
  const extraFilters = [status, batchId, paddockId && paddockId !== SIN_POTRERO].filter(Boolean).length;

  return (
    <>
      <MobileHero>
        <HeroBar
          eyebrow={farm?.name}
          size="lg"
          title={
            <>
              Animales{' '}
              {herd && (
                <span className={cn('font-medium', heroMuted)}>
                  · {hasFilters ? `${animals.length} de ${herd.length}` : herd.length}
                </span>
              )}
            </>
          }
          actions={
            <HeroLink to={`/farms/${farmId}/rfid/scan`} aria-label="Buscar con lector RFID">
              <Radio className="h-5 w-5" />
            </HeroLink>
          }
        />
        <label className="flex h-[52px] items-center gap-2.5 rounded-full border border-white/20 bg-white/[0.12] px-4">
          <Search className="h-5 w-5 shrink-0 opacity-80" aria-hidden />
          <input
            type="search"
            placeholder="Chapeta o nombre"
            aria-label="Buscar animal"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 border-0 bg-transparent text-base text-m-hero outline-none placeholder:text-m-hero/60"
          />
        </label>
        {isFetching && <p className={cn('-mt-2 text-sm', heroMuted)}>Actualizando…</p>}
      </MobileHero>

      {/* Fuera del PageContainer: dentro, aunque ocultos, empujarían el
          escritorio con el space-y del contenedor. */}
      <div className="mb-1 flex flex-col gap-1 md:hidden">
        <FilterChips label="Filtrar animales" options={chipOptions} value={chip} onChange={pickChip} />
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          className="inline-flex h-11 items-center gap-2 self-start px-1 text-sm font-medium text-m-mut"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {showFilters ? 'Menos filtros' : 'Más filtros'}
          {extraFilters > 0 && <MPill tone="lima">{extraFilters}</MPill>}
        </button>
      </div>

    <PageContainer className="max-md:space-y-4">
      <PageHeader
        className="max-md:hidden"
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

      {/* Filtros. En el celular la búsqueda va en el encabezado verde y el
          resto se despliega con «Más filtros». */}
      <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5', !showFilters && 'max-md:hidden')}>
        <Input
          type="text"
          placeholder="Buscar por chapeta o nombre..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-md:hidden lg:col-span-1"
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
      <div className="rounded-xl border border-border bg-card max-md:rounded-[22px] max-md:border-transparent max-md:bg-m-card max-md:py-1 max-md:shadow-m-card">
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
                  className="absolute inset-x-0 top-0 cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50 max-md:inset-x-3.5 max-md:border-m-bg max-md:hover:bg-transparent"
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
    </>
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
      {/* Móvil: la chapeta en bloque, que es lo que se lee de lejos; en lima
          si la vaca está en ordeño. */}
      <div className="flex min-h-16 items-center gap-3 py-2.5 text-m-ink md:hidden">
        <TagBlock lima={isLactating(animal)}>
          <span className="max-w-24 truncate">{animalTag(animal)}</span>
        </TagBlock>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{animal.name ?? animalTag(animal)}</span>
          <span className="block truncate text-sm text-m-mut">
            {[animal.breed, animal.sex === 'FEMALE' ? 'Hembra' : 'Macho', animal.paddock?.name]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        {isLactating(animal) && <MPill tone="ok">{getStatusLabel(animal)}</MPill>}
        <ChevronRight className="h-5 w-5 shrink-0 text-m-mut" aria-hidden />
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
