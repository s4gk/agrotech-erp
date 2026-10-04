import { useState, useEffect, useRef } from 'react';
import { iconActionClass } from '@/components/ui/button';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Search, Bell, ChevronRight, LogOut, Plus, User, X, Sun, Moon } from 'lucide-react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import { useAuthStore } from '@/store/auth.store';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { QUEUE_KEY } from '@/lib/offline-queue';
import { useTheme } from '@/components/theme/ThemeProvider';
import { apiClient } from '@/lib/api-client';
import { crumbsFor } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { FarmSwitcher, useActiveFarm } from '@/components/layout/FarmSwitcher';
import { QuickRecordSheet } from '@/components/quick/QuickRecordSheet';
import type { Farm } from '@/hooks/useFarms';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface Animal {
  id: string;
  officialTag: string | null;
  privateTag: string | null;
  name: string | null;
  breed: string | null;
  sex: 'MALE' | 'FEMALE';
}

/** Un resultado de búsqueda sabe de qué finca salió: sin eso no se puede abrir. */
interface SearchHit extends Animal {
  farmId: string;
  farmName: string;
}

/**
 * Migas de pan.
 *
 * Salen de la tabla de rutas de `lib/nav.ts`. La versión anterior era una
 * escalera de `if (path.includes(...))` que solo conocía cuatro pantallas: en
 * Ordeño, Lotes, RFID, Potreros, Mapa y Tareas la barra quedaba en blanco y no
 * había forma de saber en qué finca estabas.
 */
function Breadcrumb() {
  const { pathname } = useLocation();
  const { farm } = useActiveFarm();
  const segments = crumbsFor(pathname, farm?.name);

  if (segments.length === 0) return null;

  return (
    <nav className="flex items-center gap-1 text-sm">
      {segments.map((seg, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
          {seg.to ? (
            <Link to={seg.to} className="text-muted-foreground hover:text-foreground transition-colors font-medium">
              {seg.label}
            </Link>
          ) : (
            <span className={cn('font-semibold', i === segments.length - 1 ? 'text-foreground' : 'text-muted-foreground')}>
              {seg.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

/**
 * Búsqueda de animales.
 *
 * Antes el buscador estaba apagado ("Entra a una finca para buscar") mientras
 * la URL no llevara finca, que era casi siempre. Ahora busca en la finca activa
 * —que ya existe siempre— y deja pasar a "en todas" para el caso de "la vaca
 * 0453 la pasamos a la otra finca, ¿o no?".
 */
function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [allFarms, setAllFarms] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { farmId, farm, farms } = useActiveFarm();

  const term = query.trim();
  const enabled = term.length >= 2;

  // Una consulta por finca: el listado de animales es por finca en el API y
  // esta fase no toca el backend. Las organizaciones tienen pocas fincas.
  const scope: Farm[] = allFarms ? farms : farms.filter((f) => f.id === farmId);
  const queries = useQueries({
    queries: scope.map((f) => ({
      queryKey: ['animal-search', f.id, term],
      queryFn: () =>
        apiClient
          .get<{ data: { data: Animal[] } }>(`/farms/${f.id}/animals`, {
            params: { search: term, limit: 6 },
          })
          .then((r) => r.data.data.data),
      enabled,
      staleTime: 10_000,
    })),
  });

  const isFetching = queries.some((q) => q.isFetching);
  const results: SearchHit[] = queries
    .flatMap((q, i) => {
      const source = scope[i];
      if (!source) return [];
      return (q.data ?? []).map((a) => ({ ...a, farmId: source.id, farmName: source.name }));
    })
    .slice(0, 8);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (e.key === 'Escape') {
        setQuery('');
        setOpen(false);
        inputRef.current?.blur();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function selectAnimal(hit: SearchHit) {
    navigate(`/farms/${hit.farmId}/animals/${hit.id}`);
    setQuery('');
    setOpen(false);
  }

  const showDropdown = open && enabled;

  return (
    <div className="relative w-full max-w-sm">
      <div className={cn(
        'flex items-center gap-2 bg-card border border-border rounded-xl px-3 py-2 transition-all',
        open && 'bg-card border-ring ring-2 ring-ring/20',
      )}>
        <Search className="w-4 h-4 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          type="text"
          placeholder="Buscar animal por chapeta o nombre"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="flex-1 bg-transparent text-base md:text-sm text-foreground placeholder:text-muted-foreground outline-none min-w-0"
        />
        {query && (
          <button
            onClick={() => { setQuery(''); setOpen(false); }}
            aria-label="Limpiar búsqueda"
            className={cn(iconActionClass, '-my-1.5 -mr-1.5 text-muted-foreground hover:text-muted-foreground')}
          >
            <X className="w-5 h-5" />
          </button>
        )}
        {!query && (
          <kbd className="hidden lg:inline-flex text-xs text-muted-foreground border border-border rounded px-1.5 py-0.5 font-mono">
            ⌘K
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-card rounded-xl border border-border shadow-lg z-50 overflow-hidden">
          {farms.length > 1 && (
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
              <span className="truncate text-sm text-muted-foreground">
                {allFarms ? 'Buscando en todas las fincas' : `Buscando en ${farm?.name ?? 'la finca activa'}`}
              </span>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); setAllFarms((v) => !v); }}
                className="shrink-0 text-sm font-semibold text-primary hover:underline"
              >
                {allFarms ? 'Solo esta finca' : 'En todas'}
              </button>
            </div>
          )}
          {isFetching && results.length === 0 ? (
            <div className="px-4 py-3 text-sm text-muted-foreground">Buscando...</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-3 text-sm text-muted-foreground">Sin resultados para "{query}"</div>
          ) : (
            <ul>
              {results.map((hit) => (
                <li key={`${hit.farmId}:${hit.id}`}>
                  <button
                    onMouseDown={() => selectAnimal(hit)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-secondary text-left transition-colors"
                  >
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <span className="text-sm font-bold text-primary">
                        {hit.sex === 'FEMALE' ? '♀' : '♂'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {hit.officialTag ?? hit.privateTag ?? 'Sin chapeta'}
                      </p>
                      <p className="text-sm text-muted-foreground truncate">
                        {[hit.name, hit.breed].filter(Boolean).join(' · ') || 'Sin nombre'}
                        {allFarms && ` · ${hit.farmName}`}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function AlertsBell() {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ['notifications', { limit: 12 }],
    queryFn: () =>
      apiClient
        .get<{ data: { data: NotificationSummary[]; meta: { unreadCount: number } } }>(
          '/notifications',
          { params: { limit: 12 } },
        )
        .then((r) => r.data.data),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const unread = data?.meta.unreadCount ?? 0;
  const items = data?.data ?? [];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        className="relative p-2 rounded-xl hover:bg-secondary transition-colors"
      >
        <Bell className="w-5 h-5 text-muted-foreground" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 bg-danger rounded-full text-xs text-destructive-foreground font-bold flex items-center justify-center ring-2 ring-background">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] bg-card border border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">Notificaciones</span>
            {unread > 0 && (
              <span className="text-sm text-primary font-medium">
                {unread} sin leer
              </span>
            )}
          </div>
          <div className="max-h-80 overflow-auto">
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6 px-4">
                No tienes notificaciones todavía.
              </p>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  to={n.link ?? '#'}
                  onMouseDown={() => setOpen(false)}
                  className={cn(
                    'block px-4 py-2.5 text-sm border-b border-border last:border-0 hover:bg-secondary',
                    !n.isRead && 'bg-primary/5',
                  )}
                >
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'font-medium truncate',
                          n.severity === 'WARNING' || n.severity === 'CRITICAL'
                            ? 'text-warning-foreground'
                            : 'text-foreground',
                        )}
                      >
                        {n.title}
                      </p>
                      <p className="text-sm md:text-xs text-muted-foreground truncate">{n.message}</p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface NotificationSummary {
  id: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
}

/**
 * El mismo botón + de la barra inferior del celular, aquí arriba.
 *
 * En escritorio no hay barra inferior, y sin este botón el registro rápido solo
 * existiría en el teléfono. La hoja es la misma: cambia dónde se toca.
 */
function QuickRecordButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Registrar algo"
        title="Registrar pesaje, vacuna, ordeño…"
        className="flex h-11 md:h-9 items-center gap-2 rounded-xl bg-primary px-3 text-base md:text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <Plus className="h-5 w-5" />
        <span className="hidden lg:inline">Registrar</span>
      </button>
      <QuickRecordSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

export function TopBar() {
  const { user, clearAuth } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, toggle: toggleTheme } = useTheme();
  const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  async function handleLogout() {
    try { await apiClient.post('/auth/logout'); } finally {
      clearAuth();
      // Limpiar el cache en memoria de react-query (evita fuga de datos entre
      // usuarios en el mismo dispositivo).
      try {
        queryClient.clear();
      } catch {
        /* noop */
      }
      // Borrar el cache persistido en IndexedDB y la cola offline.
      try {
        await del(PERSIST_CACHE_KEY);
        await del(QUEUE_KEY);
      } catch {
        /* noop */
      }
      navigate('/login');
    }
  }

  return (
    <header className="h-16 bg-background/85 backdrop-blur border-b border-border/70 flex items-center gap-3 px-6 shrink-0">
      <FarmSwitcher />

      <div className="flex-1 min-w-0">
        <Breadcrumb />
      </div>

      <GlobalSearch />

      <div className="flex items-center gap-1">
        <QuickRecordButton />
        <button
          onClick={toggleTheme}
          className="p-2.5 rounded-xl hover:bg-secondary transition-colors"
          title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        >
          {theme === 'dark'
            ? <Sun className="w-5 h-5 text-warning" />
            : <Moon className="w-5 h-5 text-muted-foreground" />
          }
        </button>
        <AlertsBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 ml-1 p-1 rounded-xl hover:bg-secondary transition-colors">
              <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center">
                <span className="text-sm md:text-xs font-bold text-primary-foreground">{initials}</span>
              </div>
              <span className="hidden sm:block text-sm font-semibold text-foreground">
                {user?.firstName}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Mi cuenta</DropdownMenuLabel>
            <div className="px-3 py-1.5 mb-1">
              <p className="text-sm font-semibold text-foreground">{user?.firstName} {user?.lastName}</p>
              <p className="text-sm md:text-xs text-muted-foreground truncate">{user?.email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/perfil')}>
              <User className="w-4 h-4 text-muted-foreground" />
              Perfil
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-danger-foreground hover:!bg-danger/12">
              <LogOut className="w-4 h-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
