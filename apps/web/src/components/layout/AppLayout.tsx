import { useEffect, useState } from 'react';
import { Outlet, NavLink, Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  MapPin,
  Beef,
  Syringe,
  Scale,
  Heart,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Trees,
  ListTodo,
  Package,
  Users,
  HandCoins,
  ShoppingCart,
  FileBarChart,
  Wallet,
  Building2,
  Receipt,
  FileSpreadsheet,
  ClipboardList,
  BarChart3,
  PieChart,
  Map,
  Wheat,
  ShieldCheck,
  Milk,
  Layers,
  Radio,
  MessageCircle,
  MoreHorizontal,
  Plus,
  User,
} from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { TopBar } from '@/components/layout/TopBar';
import { FarmSwitcher, farmHref, useActiveFarm } from '@/components/layout/FarmSwitcher';

interface NavItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Destino fijo (ámbito organización). */
  to?: string;
  /** Sección dentro de la finca activa; se resuelve con `farmHref`. */
  section?: string;
  /** Si se define, solo estos roles ven el item. Sin definir = visible para todos. */
  roles?: UserRole[];
  /** Marcar activo solo con coincidencia exacta. */
  exact?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

// Roles con acceso a módulos sensibles (gestión / financiero / cumplimiento).
// El backend sigue siendo la fuente de verdad; esto es UX + defensa en profundidad.
const FINANCE_ROLES = [UserRole.OWNER, UserRole.ACCOUNTANT];
const MANAGEMENT_ROLES = [UserRole.OWNER];

/**
 * El menú, en seis grupos.
 *
 * Antes eran 28 entradas sueltas en dos listas ("General" y "Esta finca") sin
 * más criterio que el orden en que se fueron programando los módulos: Ventas
 * entre Fincas y Clientes, RFID entre Lotes y Reproducción. Para encontrar algo
 * había que leerlas todas.
 *
 * Los grupos son los que usa el ganadero al hablar, no los del organigrama del
 * software: lo de hoy, el hato, el campo, la plata, los papeles y los ajustes.
 */
const NAV_GROUPS: NavGroup[] = [
  {
    id: 'hoy',
    label: 'Hoy',
    items: [
      { label: 'Panel', icon: LayoutDashboard, to: '/dashboard', exact: true },
      { label: 'Tareas', icon: ListTodo, section: 'tasks' },
    ],
  },
  {
    id: 'hato',
    label: 'Hato',
    items: [
      { label: 'Animales', icon: Beef, section: 'animals' },
      { label: 'Salud', icon: Syringe, section: 'health' },
      { label: 'Reproducción', icon: Heart, section: 'reproduction' },
      { label: 'Pesos', icon: Scale, section: 'weights' },
      { label: 'Ordeño', icon: Milk, section: 'milk' },
      { label: 'Lotes', icon: Layers, section: 'batches' },
      { label: 'RFID', icon: Radio, section: 'rfid' },
      { label: 'Cómo va el hato', icon: BarChart3, to: '/analytics' },
    ],
  },
  {
    id: 'campo',
    label: 'Campo',
    items: [
      { label: 'Potreros', icon: Trees, section: 'paddocks' },
      { label: 'Mapa', icon: Map, section: 'map' },
      { label: 'Insumos', icon: Package, to: '/supplies' },
      { label: 'Nutrición', icon: Wheat, to: '/nutrition' },
      { label: 'Personal', icon: Users, to: '/workers' },
    ],
  },
  {
    id: 'plata',
    label: 'Plata',
    items: [
      { label: 'Ventas', icon: Receipt, to: '/sales' },
      { label: 'Compras', icon: ShoppingCart, to: '/purchases', roles: FINANCE_ROLES },
      { label: 'Clientes y proveedores', icon: Building2, to: '/counterparties' },
      { label: 'Cartera', icon: HandCoins, to: '/receivables', roles: FINANCE_ROLES },
      { label: 'Finanzas', icon: Wallet, to: '/finance', roles: FINANCE_ROLES },
      { label: 'Reportes', icon: FileBarChart, to: '/reports', roles: FINANCE_ROLES },
      { label: 'Socios', icon: PieChart, to: '/partners', roles: FINANCE_ROLES },
    ],
  },
  {
    id: 'papeles',
    label: 'Papeles',
    items: [
      { label: 'Cumplimiento ICA', icon: FileSpreadsheet, to: '/compliance', roles: MANAGEMENT_ROLES },
      { label: 'Actas', icon: ClipboardList, to: '/peritajes' },
    ],
  },
  {
    id: 'ajustes',
    label: 'Ajustes',
    items: [
      { label: 'Fincas', icon: MapPin, to: '/farms', exact: true },
      { label: 'Perfil', icon: User, to: '/perfil' },
      { label: 'Seguridad', icon: ShieldCheck, to: '/security', roles: MANAGEMENT_ROLES },
      { label: 'WhatsApp', icon: MessageCircle, to: '/whatsapp-config', roles: MANAGEMENT_ROLES },
    ],
  },
];

/** Grupos abiertos la primera vez: lo del día y el hato. El resto se despliega. */
const DEFAULT_OPEN_GROUPS = ['hoy', 'hato'];
const OPEN_GROUPS_KEY = 'agrotech-nav-groups';

function readOpenGroups(): string[] {
  try {
    const raw = localStorage.getItem(OPEN_GROUPS_KEY);
    if (!raw) return DEFAULT_OPEN_GROUPS;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : DEFAULT_OPEN_GROUPS;
  } catch {
    return DEFAULT_OPEN_GROUPS;
  }
}

/** Filtra items de navegación por el rol actual. */
function visibleItems(items: NavItem[], role: UserRole | null): NavItem[] {
  return items.filter((item) => !item.roles || (role != null && item.roles.includes(role)));
}

export function AppLayout() {
  const { user, role } = useAuthStore();
  const { farmId } = useActiveFarm();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>(readOpenGroups);
  const { pathname } = useLocation();

  // El plegado se recuerda: quien no usa Plata no quiere volver a cerrarla cada
  // vez que abre la aplicación.
  useEffect(() => {
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(openGroups));
    } catch {
      /* modo privado sin almacenamiento: se queda con el de por defecto */
    }
  }, [openGroups]);

  // Al navegar en móvil el cajón se cierra solo; si no, tapa la pantalla a la
  // que acabas de llegar.
  useEffect(() => setMobileOpen(false), [pathname]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  }

  const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  const SidebarContent = () => (
    <div className="flex flex-col h-full select-none">
      {/* Logo */}
      <div className={cn(
        'flex items-center gap-3 px-4 h-14 border-b border-sidebar-border shrink-0 relative',
        collapsed && 'justify-center px-0',
      )}>
        <div className="w-8 h-8 bg-sidebar-primary rounded-lg flex items-center justify-center shrink-0 shadow-sm transition-all duration-300 hover:scale-105">
          <Beef className="w-4 h-4 text-sidebar-primary-foreground" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-zinc-900 dark:text-zinc-50 leading-none tracking-wider uppercase">
              AgriTech ERP
            </p>
            <p className="text-xs text-zinc-400 dark:text-sidebar-foreground/60 mt-1.5 font-bold tracking-widest uppercase">
              Gestión ganadera
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto scrollbar-none">
        {NAV_GROUPS.map((group) => {
          const items = visibleItems(group.items, role);
          if (items.length === 0) return null;
          const isOpen = openGroups.includes(group.id);
          return (
            <div key={group.id}>
              <NavSection
                label={group.label}
                collapsed={collapsed}
                isOpen={isOpen}
                onToggle={() => toggleGroup(group.id)}
              />
              <div className={cn(
                'collapsible-wrapper',
                (isOpen || collapsed) && 'collapsible-wrapper-open',
              )}>
                <div className="collapsible-content space-y-0.5">
                  {items.map((item) => (
                    <SideNavItem
                      key={item.label}
                      item={item}
                      collapsed={collapsed}
                      to={item.to ?? farmHref(farmId, item.section!)}
                      // Sin finca activa estos ítems apuntan todos a /farms; sin
                      // esto se encenderían los ocho a la vez al llegar allí.
                      neverActive={!farmId && !!item.section}
                    />
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* User card */}
      <div className="border-t border-sidebar-border p-3.5 shrink-0">
        <Link
          to="/perfil"
          className={cn(
            'flex items-center gap-2.5 p-2 rounded-xl bg-sidebar-accent/20 border border-sidebar-border/40 shadow-sm transition-all duration-300 hover:bg-sidebar-accent/60 hover:border-sidebar-border relative group',
            collapsed && 'justify-center p-1 bg-transparent border-transparent shadow-none',
          )}
        >
          <div className="relative shrink-0">
            <div className="w-8 h-8 rounded-full bg-sidebar-accent border border-sidebar-border/50 flex items-center justify-center shadow-inner">
              <span className="text-sm font-extrabold text-sidebar-foreground">{initials}</span>
            </div>
            {/* Elegant online status indicator */}
            <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white dark:border-[#0d1527] shadow-[0_0_6px_rgba(16,185,129,0.5)]" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 truncate leading-none group-hover:text-zinc-950 dark:group-hover:text-zinc-100 transition-colors">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-sm text-zinc-400 dark:text-sidebar-foreground/60 truncate mt-1.5">{user?.email}</p>
            </div>
          )}
        </Link>
      </div>

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed((c) => !c)}
        aria-label={collapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
        aria-expanded={!collapsed}
        className="hidden md:flex items-center justify-center w-full h-9 border-t border-sidebar-border text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all duration-200"
      >
        {collapsed
          ? <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 hover:scale-110" />
          : <ChevronLeft className="w-3.5 h-3.5 transition-transform duration-200 hover:scale-110" />
        }
      </button>
    </div>
  );

  return (
    <TooltipProvider delayDuration={0}>
      <div className="flex h-screen overflow-hidden bg-background">
        {/* Desktop Sidebar */}
        <aside
          className={cn(
            'hidden md:flex flex-col shrink-0 transition-[width] duration-300 ease-in-out relative border-r border-sidebar-border bg-sidebar shadow-[4px_0_24px_-4px_rgba(0,0,0,0.04)] dark:shadow-[4px_0_24px_-4px_rgba(0,0,0,0.4)] z-20',
            collapsed ? 'w-[64px]' : 'w-[240px]',
          )}
        >
          <SidebarContent />
        </aside>

        {/* Mobile overlay */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <aside
              className="absolute left-0 top-0 bottom-0 w-64 flex flex-col z-50 border-r border-sidebar-border bg-sidebar shadow-2xl relative overflow-hidden"
            >
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Cerrar menú"
                className="absolute top-3 right-3 w-11 h-11 flex items-center justify-center rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all duration-200"
              >
                <X className="w-5 h-5" />
              </button>
              <SidebarContent />
            </aside>
          </div>
        )}

        {/* Main column */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {/* Mobile header */}
          <div className="md:hidden flex items-center gap-2 px-3 h-14 border-b border-border bg-card shrink-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
              className="p-1.5 rounded-lg hover:bg-secondary transition-colors"
            >
              <Menu className="w-5 h-5 text-foreground" />
            </button>
            <FarmSwitcher className="min-w-0 flex-1" />
          </div>

          {/* Top bar */}
          <div className="hidden md:block shrink-0">
            <TopBar />
          </div>

          {/* Page content. El padding de abajo en móvil deja sitio a la barra
              inferior: sin él la última fila queda debajo de los botones. */}
          <main className="flex-1 overflow-auto p-4 pb-24 md:p-6 md:pb-6">
            <Outlet />
          </main>
        </div>

        <MobileTabBar farmId={farmId} onMore={() => setMobileOpen(true)} />
      </div>
    </TooltipProvider>
  );
}

/**
 * Barra inferior del celular: Hoy · Hato · + · Plata · Más.
 *
 * En el corral se navega con una mano y con el teléfono a la altura del pecho.
 * Las cinco cosas que se hacen a diario tienen que estar a un dedo de
 * distancia, no detrás de un botón de hamburguesa arriba a la izquierda.
 */
function MobileTabBar({ farmId, onMore }: { farmId: string | null; onMore: () => void }) {
  const [quickOpen, setQuickOpen] = useState(false);

  const tabClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-semibold transition-colors',
      isActive ? 'text-primary' : 'text-muted-foreground',
    );

  return (
    <>
      {quickOpen && (
        <QuickLinksSheet farmId={farmId} onClose={() => setQuickOpen(false)} />
      )}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 flex h-16 items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Navegación principal"
      >
        <NavLink to="/dashboard" className={tabClass}>
          <LayoutDashboard className="h-6 w-6" />
          Hoy
        </NavLink>
        <NavLink
          to={farmHref(farmId, 'animals')}
          className={({ isActive }) => tabClass({ isActive: isActive && !!farmId })}
        >
          <Beef className="h-6 w-6" />
          Hato
        </NavLink>
        <button
          type="button"
          onClick={() => setQuickOpen(true)}
          aria-label="Registrar algo"
          className="flex w-16 shrink-0 items-center justify-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
            <Plus className="h-6 w-6" />
          </span>
        </button>
        <NavLink to="/sales" className={tabClass}>
          <Receipt className="h-6 w-6" />
          Plata
        </NavLink>
        <button type="button" onClick={onMore} className={cn(tabClass({ isActive: false }))}>
          <MoreHorizontal className="h-6 w-6" />
          Más
        </button>
      </nav>
    </>
  );
}

/**
 * Atajos del botón +. De momento son enlaces a la pantalla que corresponde;
 * en F3 este mismo botón abre la hoja de registro rápido que graba sin salir
 * de donde estás.
 */
function QuickLinksSheet({ farmId, onClose }: { farmId: string | null; onClose: () => void }) {
  const links: { label: string; icon: React.ComponentType<{ className?: string }>; to: string }[] = [
    { label: 'Pesaje', icon: Scale, to: farmHref(farmId, 'weights') },
    { label: 'Ordeño', icon: Milk, to: farmHref(farmId, 'milk') },
    { label: 'Salud', icon: Syringe, to: farmHref(farmId, 'health') },
    { label: 'Reproducción', icon: Heart, to: farmHref(farmId, 'reproduction') },
    { label: 'Tarea', icon: ListTodo, to: farmHref(farmId, 'tasks') },
    {
      label: 'Nuevo animal',
      icon: Beef,
      to: farmId ? `/farms/${farmId}/animals/new` : '/farms?elegir=animals',
    },
  ];

  return (
    <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-label="Registrar algo">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="absolute bottom-16 left-0 right-0 rounded-t-2xl border-t border-border bg-card p-4 pb-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-base font-semibold text-foreground">Registrar</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {links.map((l) => (
            <Link
              key={l.label}
              to={l.to}
              onClick={onClose}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-background p-3 text-sm font-medium text-foreground"
            >
              <l.icon className="h-6 w-6 text-primary" />
              <span className="text-center leading-tight">{l.label}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

interface NavSectionProps {
  label: string;
  collapsed: boolean;
  isOpen?: boolean;
  onToggle?: () => void;
  className?: string;
}

function NavSection({ label, collapsed, isOpen, onToggle, className }: NavSectionProps) {
  if (collapsed) {
    return <div className={cn('h-px bg-sidebar-border mx-1.5 my-3', className)} />;
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className={cn(
        'w-full flex items-center gap-2 px-3 pb-1.5 pt-4 text-xs font-extrabold uppercase tracking-[0.15em] text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors group text-left outline-none focus:outline-none select-none',
        className
      )}
    >
      <span>{label}</span>
      <div className="h-[1px] flex-1 bg-sidebar-border group-hover:bg-sidebar-border transition-colors" />
      {onToggle && (
        <ChevronDown 
          className={cn(
            'w-3.5 h-3.5 text-sidebar-foreground/45 group-hover:text-sidebar-foreground transition-transform duration-200 shrink-0',
            !isOpen && '-rotate-90 text-sidebar-foreground/30'
          )}
        />
      )}
    </button>
  );
}

function SideNavItem({
  item,
  collapsed,
  to,
  neverActive,
}: {
  item: NavItem;
  collapsed: boolean;
  to: string;
  neverActive?: boolean;
}) {
  const Icon = item.icon;

  const content = (active: boolean) => (
    <div className={cn(
      'group flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 relative',
      active
        ? 'bg-sidebar-accent text-sidebar-accent-foreground border border-sidebar-border shadow-sm'
        : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground hover:translate-x-0.5',
      collapsed && 'justify-center px-0 py-2.5 hover:translate-x-0',
    )}>
      {/* Left indicator bar for active items */}
      {active && !collapsed && (
        <div className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r bg-sidebar-primary" />
      )}
      
      <Icon className={cn(
        'shrink-0 transition-transform duration-200 group-hover:scale-105',
        collapsed ? 'w-[18px] h-[18px]' : 'w-4 h-4',
        active ? 'text-sidebar-accent-foreground' : 'text-sidebar-foreground/60 group-hover:text-sidebar-foreground'
      )} />
      {!collapsed && <span className="min-w-0 truncate transition-colors duration-200">{item.label}</span>}
      {!collapsed && active && (
        <div className="ml-auto w-1.5 h-1.5 rounded-full bg-sidebar-primary shrink-0" />
      )}
    </div>
  );

  const link = (
    <NavLink to={to} end={item.exact}>
      {({ isActive }) => content(isActive && !neverActive)}
    </NavLink>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right" className="font-semibold bg-popover text-popover-foreground border border-border shadow-md">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return link;
}
