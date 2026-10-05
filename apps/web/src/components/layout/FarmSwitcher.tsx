import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronsUpDown, MapPin } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useFarms, type Farm } from '@/hooks/useFarms';
import { parseFarmPath } from '@/lib/nav';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * La finca activa.
 *
 * El problema que resuelve: hasta ahora la finca solo existía si venía escrita
 * en la URL. Entrabas a la aplicación y el menú del hato no estaba; había que
 * pasar por Fincas y "entrar" a una para que apareciera. Al día siguiente, otra
 * vez. Ahora la finca vive en el store y se recuerda entre sesiones, así que
 * recién logueado ya se puede ir directo a Animales.
 *
 * Reglas, en este orden:
 *   1. Si la URL trae finca, esa manda (venir por un enlace cambia de finca).
 *   2. Si no hay ninguna guardada y la organización tiene una sola, se elige
 *      sola: no tiene sentido preguntar por algo que no tiene alternativa.
 *   3. Si la guardada ya no existe (la borraron, o cambió de organización) se
 *      suelta para no dejar enlaces que apunten a la nada.
 */
export function useActiveFarm(): {
  farmId: string | null;
  farm: Farm | null;
  farms: Farm[];
  isLoading: boolean;
} {
  const orgId = useAuthStore((s) => s.currentOrganizationId);
  const storedFarmId = useAuthStore((s) => s.currentFarmId);
  const setFarm = useAuthStore((s) => s.setFarm);
  const { pathname } = useLocation();
  const { farmId: urlFarmId } = parseFarmPath(pathname);
  const { data: farms = [], isLoading } = useFarms(orgId);

  useEffect(() => {
    if (urlFarmId) {
      if (urlFarmId !== storedFarmId) setFarm(urlFarmId);
      return;
    }
    const first = farms[0];
    if (!first) return;
    if (!storedFarmId) {
      if (farms.length === 1) setFarm(first.id);
      return;
    }
    if (!farms.some((f) => f.id === storedFarmId)) setFarm(null);
  }, [urlFarmId, storedFarmId, farms, setFarm]);

  const farmId = urlFarmId ?? storedFarmId ?? null;
  return {
    farmId,
    farm: farms.find((f) => f.id === farmId) ?? null,
    farms,
    isLoading,
  };
}

/**
 * Destino de un ítem de menú que vive dentro de una finca. Sin finca activa
 * mandamos a Fincas diciendo qué se quería abrir, para poder llevar allí
 * directamente en cuanto se elija una.
 */
export function farmHref(farmId: string | null, section: string): string {
  return farmId ? `/farms/${farmId}/${section}` : `/farms?elegir=${section}`;
}

/**
 * Selector de finca de la barra superior. Al cambiar de finca se queda en la
 * misma sección: si estabas en Pesos de La Esperanza, apareces en Pesos de San
 * José, no en una portada. Del detalle de un animal sí se sube a la sección,
 * porque ese animal no está en la otra finca.
 */
export function FarmSwitcher({
  className,
  tone = 'default',
}: {
  className?: string;
  /** `hero`: sobre el encabezado verde del celular (texto claro, sin caja). */
  tone?: 'default' | 'hero';
}) {
  const { farmId, farm, farms, isLoading } = useActiveFarm();
  const navigate = useNavigate();
  const setFarm = useAuthStore((s) => s.setFarm);
  const { pathname } = useLocation();
  const { section } = parseFarmPath(pathname);

  function pick(next: Farm) {
    setFarm(next.id);
    if (section) navigate(`/farms/${next.id}/${section}`);
  }

  const label = farm?.name ?? (isLoading ? 'Cargando…' : 'Elige una finca');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            tone === 'hero'
              ? 'flex h-11 max-w-full items-center gap-2 rounded-full text-[15px] font-medium text-m-hero'
              : 'flex h-11 md:h-9 max-w-[15rem] items-center gap-2 rounded-lg border border-border bg-card px-3 text-base md:text-sm font-semibold text-foreground transition-colors hover:bg-secondary',
            tone === 'default' && !farm && 'text-muted-foreground',
            className,
          )}
          title="Finca en la que estás trabajando"
          aria-label={tone === 'hero' ? `Cambiar de finca (ahora ${label})` : undefined}
        >
          {tone === 'hero' ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.12]">
              <MapPin className="h-4 w-4" />
            </span>
          ) : (
            <MapPin className="h-5 w-5 shrink-0 text-primary" />
          )}
          <span className="truncate">{label}</span>
          <ChevronsUpDown className={cn('h-4 w-4 shrink-0', tone === 'hero' ? 'opacity-70' : 'text-muted-foreground')} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Finca</DropdownMenuLabel>
        {farms.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {isLoading ? 'Cargando…' : 'Todavía no hay fincas registradas.'}
          </p>
        ) : (
          farms.map((f) => (
            <DropdownMenuItem key={f.id} onClick={() => pick(f)}>
              <Check
                className={cn('h-4 w-4 shrink-0', f.id === farmId ? 'text-primary' : 'opacity-0')}
              />
              <span className="truncate">{f.name}</span>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/farms">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            Ver todas las fincas
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
