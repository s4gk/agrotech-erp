import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import { Search, Bell, ChevronRight, LogOut, User, X, Sun, Moon, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import { useAuthStore } from '@/store/auth.store';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { QUEUE_KEY } from '@/lib/offline-queue';
import { useTheme } from '@/components/theme/ThemeProvider';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useFarms } from '@/hooks/useFarms';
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

function useFarmName(farmId?: string) {
  const { currentOrganizationId } = useAuthStore();
  const { data } = useQuery({
    queryKey: ['farms', currentOrganizationId],
    queryFn: () =>
      apiClient
        // Lista paginada { data, meta }: desempaquetamos a array.
        .get<{ data: { data: { id: string; name: string }[]; meta: unknown } }>(
          `/organizations/${currentOrganizationId}/farms`,
        )
        .then((r) => r.data.data.data),
    enabled: !!currentOrganizationId,
    staleTime: 300_000,
  });
  return data?.find((f) => f.id === farmId)?.name;
}

function FarmSelect() {
  const { currentOrganizationId, currentFarmId, setFarm } = useAuthStore();
  const { farmId: routeFarmId } = useParams<{ farmId: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: farms } = useFarms(currentOrganizationId);

  // La URL de una finca manda: entrar a /farms/:id selecciona esa finca.
  useEffect(() => {
    if (routeFarmId && routeFarmId !== currentFarmId) setFarm(routeFarmId);
  }, [routeFarmId, currentFarmId, setFarm]);

  // Si la finca guardada ya no existe, volver a "Todas".
  useEffect(() => {
    if (farms && currentFarmId && !farms.some((f) => f.id === currentFarmId)) setFarm(null);
  }, [farms, currentFarmId, setFarm]);

  function onChange(id: string) {
    setFarm(id || null);
    if (routeFarmId) {
      // Dentro de una finca: conserva la sección (animales, salud...).
      if (!id) navigate('/farms');
      else navigate(`/farms/${id}/${pathname.split('/')[3] || 'animals'}`);
    }
  }

  return (
    <select
      value={currentFarmId ?? ''}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Seleccionar finca"
      className="h-9 max-w-[14rem] rounded-xl border border-gray-200 dark:border-border bg-white dark:bg-card px-3 text-sm font-medium text-gray-700 dark:text-foreground outline-none focus:ring-2 focus:ring-primary-500"
    >
      <option value="">Todas las fincas</option>
      {(farms ?? []).map((f) => (
        <option key={f.id} value={f.id}>{f.name}</option>
      ))}
    </select>
  );
}

function Breadcrumb() {
  const location = useLocation();
  const { farmId, animalId } = useParams<{ farmId: string; animalId: string }>();
  const farmName = useFarmName(farmId);

  const segments: { label: string; to?: string }[] = [];
  const path = location.pathname;

  if (path.startsWith('/dashboard')) {
    segments.push({ label: 'Dashboard' });
  } else if (path.startsWith('/farms') && !farmId) {
    segments.push({ label: 'Fincas' });
  } else if (farmId) {
    segments.push({ label: farmName ?? 'Finca', to: `/farms/${farmId}/animals` });
    if (path.includes('/animals')) {
      if (animalId && path.includes('/edit')) {
        segments.push({ label: 'Animales', to: `/farms/${farmId}/animals` });
        segments.push({ label: 'Editar' });
      } else if (path.includes('/new')) {
        segments.push({ label: 'Animales', to: `/farms/${farmId}/animals` });
        segments.push({ label: 'Nuevo animal' });
      } else if (animalId) {
        segments.push({ label: 'Animales', to: `/farms/${farmId}/animals` });
        segments.push({ label: 'Detalle' });
      } else {
        segments.push({ label: 'Animales' });
      }
    } else if (path.includes('/health')) {
      segments.push({ label: 'Salud' });
    } else if (path.includes('/weights')) {
      segments.push({ label: 'Pesos' });
    } else if (path.includes('/reproduction')) {
      segments.push({ label: 'Reproducción' });
    }
  }

  if (segments.length === 0) return null;

  return (
    <nav className="flex items-center gap-1 text-sm">
      {segments.map((seg, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-gray-300" />}
          {seg.to ? (
            <Link to={seg.to} className="text-gray-500 dark:text-muted-foreground hover:text-gray-800 dark:hover:text-foreground transition-colors font-medium">
              {seg.label}
            </Link>
          ) : (
            <span className={cn('font-semibold', i === segments.length - 1 ? 'text-gray-900 dark:text-foreground' : 'text-gray-500 dark:text-muted-foreground')}>
              {seg.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

function GlobalSearch({ farmId }: { farmId?: string }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['animal-search', farmId, query],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Animal[] } }>(`/farms/${farmId}/animals`, {
          params: { search: query, limit: 6 },
        })
        .then((r) => r.data.data.data),
    enabled: !!farmId && query.trim().length >= 2,
    staleTime: 10_000,
  });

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

  function selectAnimal(animal: Animal) {
    navigate(`/farms/${farmId}/animals/${animal.id}`);
    setQuery('');
    setOpen(false);
  }

  const showDropdown = open && farmId && query.trim().length >= 2;

  return (
    <div className="relative w-full max-w-sm">
      <div className={cn(
        'flex items-center gap-2 bg-gray-100 dark:bg-secondary rounded-xl px-3 py-2 transition-all',
        open && 'bg-white dark:bg-card ring-2 ring-primary-500 shadow-sm',
      )}>
        <Search className="w-4 h-4 text-gray-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          placeholder={farmId ? 'Buscar animal... ⌘K' : 'Entra a una finca para buscar'}
          value={query}
          disabled={!farmId}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="flex-1 bg-transparent text-sm text-gray-700 placeholder:text-gray-400 outline-none min-w-0 disabled:cursor-not-allowed"
        />
        {query && (
          <button onClick={() => { setQuery(''); setOpen(false); }} className="text-gray-400 hover:text-gray-600">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {!query && (
          <kbd className="hidden sm:inline-flex text-[10px] text-gray-400 border border-gray-300 rounded px-1.5 py-0.5 font-mono">
            ⌘K
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-border shadow-lg z-50 overflow-hidden">
          {isFetching && query.length >= 2 ? (
            <div className="px-4 py-3 text-sm text-gray-400 dark:text-muted-foreground">Buscando...</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-3 text-sm text-gray-400 dark:text-muted-foreground">Sin resultados para "{query}"</div>
          ) : (
            <ul>
              {results.map((animal) => (
                <li key={animal.id}>
                  <button
                    onMouseDown={() => selectAnimal(animal)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-secondary text-left transition-colors"
                  >
                    <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                      <span className="text-[10px] font-bold text-primary-700">
                        {animal.sex === 'FEMALE' ? '♀' : '♂'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 dark:text-foreground truncate">
                        {animal.officialTag ?? animal.privateTag ?? 'Sin chapeta'}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-muted-foreground truncate">
                        {[animal.name, animal.breed].filter(Boolean).join(' · ') || 'Sin nombre'}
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
        className="relative p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-secondary transition-colors"
      >
        <Bell className="w-5 h-5 text-gray-500 dark:text-muted-foreground" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 bg-red-500 rounded-full text-[10px] text-white font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] bg-white dark:bg-card border border-gray-200 dark:border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-gray-100 dark:border-border flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-900 dark:text-foreground">Notificaciones</span>
            {unread > 0 && (
              <span className="text-xs text-primary-600 dark:text-primary font-medium">
                {unread} sin leer
              </span>
            )}
          </div>
          <div className="max-h-80 overflow-auto">
            {items.length === 0 ? (
              <p className="text-sm text-gray-400 dark:text-muted-foreground text-center py-6 px-4">
                No tienes notificaciones todavía.
              </p>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  to={n.link ?? '#'}
                  onMouseDown={() => setOpen(false)}
                  className={cn(
                    'block px-4 py-2.5 text-sm border-b border-gray-50 dark:border-border last:border-0 hover:bg-gray-50 dark:hover:bg-secondary',
                    !n.isRead && 'bg-primary-50/40',
                  )}
                >
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'font-medium truncate',
                          n.severity === 'WARNING' || n.severity === 'CRITICAL'
                            ? 'text-amber-700'
                            : 'text-gray-900 dark:text-foreground',
                        )}
                      >
                        {n.title}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-muted-foreground truncate">{n.message}</p>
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

export function TopBar({
  sidebarHidden,
  onToggleSidebar,
}: {
  sidebarHidden?: boolean;
  onToggleSidebar?: () => void;
}) {
  const { user, clearAuth } = useAuthStore();
  const { farmId } = useParams<{ farmId: string }>();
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
    <header className="h-14 bg-white dark:bg-card border-b border-gray-200 dark:border-border flex items-center gap-4 px-6 shrink-0">
      {onToggleSidebar && (
        <button
          onClick={onToggleSidebar}
          aria-label={sidebarHidden ? 'Mostrar menú lateral' : 'Ocultar menú lateral'}
          title={sidebarHidden ? 'Mostrar menú lateral' : 'Ocultar menú lateral'}
          className="p-2 -ml-2 rounded-xl hover:bg-gray-100 dark:hover:bg-secondary transition-colors text-gray-500 dark:text-muted-foreground"
        >
          {sidebarHidden ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
        </button>
      )}
      <FarmSelect />
      <div className="flex-1 min-w-0">
        <Breadcrumb />
      </div>

      <GlobalSearch farmId={farmId} />

      <div className="flex items-center gap-1">
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-secondary transition-colors"
          title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        >
          {theme === 'dark'
            ? <Sun className="w-5 h-5 text-yellow-400" />
            : <Moon className="w-5 h-5 text-gray-500" />
          }
        </button>
        <AlertsBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 ml-1 p-1 rounded-xl hover:bg-gray-100 dark:hover:bg-secondary transition-colors">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
                <span className="text-xs font-bold text-white">{initials}</span>
              </div>
              <span className="hidden sm:block text-sm font-semibold text-gray-700 dark:text-foreground">
                {user?.firstName}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Mi cuenta</DropdownMenuLabel>
            <div className="px-3 py-1.5 mb-1">
              <p className="text-sm font-semibold text-gray-900 dark:text-foreground">{user?.firstName} {user?.lastName}</p>
              <p className="text-xs text-gray-500 dark:text-muted-foreground truncate">{user?.email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/dashboard')}>
              <User className="w-4 h-4 text-gray-400" />
              Perfil
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-red-600 hover:!bg-red-50 dark:hover:!bg-red-950/20 dark:hover:!text-red-400">
              <LogOut className="w-4 h-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
