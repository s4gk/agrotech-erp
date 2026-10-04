import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin, Beef, ArrowRight, Plus } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { SECTION_LABELS, type FarmSection } from '@/lib/nav';
import { apiClient } from '@/lib/api-client';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Button } from '@/components/ui/button';

interface Farm {
  id: string;
  name: string;
  municipality: string | null;
  department: string | null;
  hectares: number | null;
  farmType: string;
  _count: { animals: number };
}

const FARM_TYPE_LABELS: Record<string, string> = {
  DUAL_PURPOSE: 'Doble propósito',
  BEEF: 'Ceba',
  DAIRY: 'Leche',
};

const FARM_TYPE_VARIANTS: Record<
  string,
  'default' | 'neutral' | 'success' | 'warning' | 'danger' | 'info'
> = {
  DUAL_PURPOSE: 'success',
  BEEF: 'warning',
  DAIRY: 'info',
};

export function FarmsPage() {
  const { currentOrganizationId } = useAuthStore();
  const [params] = useSearchParams();

  // Se llega aquí desde el menú cuando todavía no hay finca activa: el menú
  // manda el destino al que se quería ir para poder llevar hasta allí en
  // cuanto se elija una, en vez de soltar al ganadero en Animales sin más.
  const elegir = params.get('elegir') as FarmSection | null;
  const destino = elegir && elegir in SECTION_LABELS ? elegir : 'animals';

  const { data: farms = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['farms', currentOrganizationId],
    queryFn: () =>
      apiClient
        // Lista paginada { data, meta }: desempaquetamos a array.
        .get<{ data: { data: Farm[]; meta: unknown } }>(
          `/organizations/${currentOrganizationId}/farms`,
        )
        .then((r) => r.data.data.data),
    enabled: !!currentOrganizationId,
  });

  return (
    <PageContainer>
      <PageHeader
        icon={MapPin}
        title="Fincas"
        description={
          !isLoading
            ? `${farms.length} finca${farms.length !== 1 ? 's' : ''} registrada${farms.length !== 1 ? 's' : ''}`
            : undefined
        }
        actions={
          <Button asChild>
            <Link to="/farms/new">
              <Plus className="h-4 w-4" />
              Nueva finca
            </Link>
          </Button>
        }
      />

      {elegir && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-base text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          Elige una finca para entrar a <strong>{SECTION_LABELS[destino]}</strong>.
        </div>
      )}

      {isError && farms.length === 0 ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse p-5">
              <div className="mb-2 h-5 w-2/3 rounded bg-muted" />
              <div className="mb-6 h-4 w-1/2 rounded bg-muted" />
              <div className="h-9 rounded bg-muted" />
            </Card>
          ))}
        </div>
      ) : farms.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="Sin fincas"
          description="Registra tu primera finca para comenzar"
          action={
            <Button asChild>
              <Link to="/farms/new">
                <Plus className="h-4 w-4" />
                Crear finca
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {farms.map((farm) => (
            <Card
              key={farm.id}
              className="flex flex-col gap-4 p-5 transition-shadow hover:shadow-md"
            >
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-foreground">{farm.name}</h3>
                  {(farm.municipality || farm.department) && (
                    <div className="mt-1 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate text-sm text-muted-foreground">
                        {[farm.municipality, farm.department].filter(Boolean).join(', ')}
                      </span>
                    </div>
                  )}
                </div>
                <Badge
                  variant={FARM_TYPE_VARIANTS[farm.farmType] ?? 'neutral'}
                  className="ml-2 shrink-0"
                >
                  {FARM_TYPE_LABELS[farm.farmType] ?? farm.farmType}
                </Badge>
              </div>

              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <Beef className="h-4 w-4 text-muted-foreground" />
                  <span>
                    <strong className="text-foreground">{farm._count.animals}</strong> animales
                  </span>
                </div>
                {farm.hectares && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span>
                      <strong className="text-foreground">{farm.hectares}</strong> ha
                    </span>
                  </div>
                )}
              </div>

              <Button asChild variant="outline" className="mt-auto w-full">
                <Link to={`/farms/${farm.id}/${destino}`}>
                  {elegir ? `Entrar a ${SECTION_LABELS[destino]}` : 'Gestionar finca'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
