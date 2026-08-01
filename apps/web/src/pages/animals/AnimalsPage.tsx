import { useRef, useState, useMemo, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Beef, Plus } from 'lucide-react';
import { useHerd } from '@/hooks/useAnimals';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  FEMALE_STATUS_LABELS,
  MALE_STATUS_LABELS,
  STATUS_COLORS,
  type Animal,
} from '@/types/animal.types';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';

const ALL_STATUS_OPTIONS = [
  ...Object.entries(FEMALE_STATUS_LABELS).map(([v, l]) => ({ value: v, label: l })),
  ...Object.entries(MALE_STATUS_LABELS)
    .filter(([v]) => !FEMALE_STATUS_LABELS[v])
    .map(([v, l]) => ({ value: v, label: l })),
];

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

function getTag(animal: Animal): string {
  return animal.officialTag ?? animal.privateTag ?? '(sin chapeta)';
}

export function AnimalsPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const online = useOnlineStatus();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sex, setSex] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  // Hato completo cacheado en IndexedDB → búsqueda instantánea y disponible offline
  const { data: herd, isLoading, isFetching } = useHerd(farmId!);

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
    return list;
  }, [herd, debouncedSearch, sex, status]);

  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: animals.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 52,
    overscan: 10,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const hasFilters = !!(debouncedSearch || sex || status);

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

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <Input
          type="text"
          placeholder="Buscar por chapeta o nombre..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-[200px] flex-1"
        />
        <Select value={sex} onChange={(e) => setSex(e.target.value)} className="max-w-[200px]">
          <option value="">Todos los sexos</option>
          <option value="FEMALE">Hembra</option>
          <option value="MALE">Macho</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[220px]">
          <option value="">Todos los estados</option>
          {ALL_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </Select>
      </div>

      {/* Table header */}
      <div className="grid grid-cols-[2fr_2fr_1fr_2fr_1fr] rounded-t-xl border border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span>Chapeta</span>
        <span>Nombre / Raza</span>
        <span>Sexo</span>
        <span>Estado</span>
        <span>Eventos</span>
      </div>

      {/* Virtualized list */}
      <div
        ref={parentRef}
        className="overflow-auto rounded-b-xl border border-t-0 border-border bg-card"
        style={{ height: '60vh' }}
      >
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
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualItems.map((virtualRow) => {
              const animal = animals[virtualRow.index];
              if (!animal) return null;
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  onClick={() => navigate(`/farms/${farmId}/animals/${animal.id}`)}
                  className="absolute inset-x-0 grid cursor-pointer grid-cols-[2fr_2fr_1fr_2fr_1fr] items-center border-b border-border/60 px-4 transition-colors hover:bg-muted/50"
                  style={{
                    top: virtualRow.start,
                    height: 52,
                  }}
                >
                  <span className="truncate text-sm font-medium text-foreground">
                    {getTag(animal)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">{animal.name ?? '—'}</p>
                    {animal.breed && (
                      <p className="truncate text-xs text-muted-foreground">{animal.breed}</p>
                    )}
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">
                    {animal.sex === 'FEMALE' ? 'Hembra' : 'Macho'}
                  </span>
                  <span
                    className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(animal)}`}
                  >
                    {getStatusLabel(animal)}
                  </span>
                  <span className="text-sm text-muted-foreground">{animal._count?.events ?? 0}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
