import { useState } from 'react';
import { Outlet, NavLink, useParams, useLocation } from 'react-router-dom';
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
  ShieldCheck,
  Milk,
  Layers,
  Radio,
  MessageCircle,
  Contact,
} from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { TopBar } from '@/components/layout/TopBar';

interface NavItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
  /** Si se define, solo estos roles ven el item. Sin definir = visible para todos. */
  roles?: UserRole[];
}

// Roles con acceso a módulos sensibles (gestión / financiero / cumplimiento).
// El backend sigue siendo la fuente de verdad; esto es UX + defensa en profundidad.
const FINANCE_ROLES = [UserRole.OWNER, UserRole.ACCOUNTANT];
const MANAGEMENT_ROLES = [UserRole.OWNER];
const PEOPLE_ROLES = [UserRole.OWNER, UserRole.FOREMAN];

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'resumen',
    label: 'Resumen',
    items: [
      { label: 'Dashboard', icon: LayoutDashboard, to: '/dashboard' },
      { label: 'Inteligencia', icon: BarChart3, to: '/analytics' },
    ],
  },
  {
    id: 'operacion',
    label: 'Operación',
    items: [
      { label: 'Fincas', icon: MapPin, to: '/farms' },
      { label: 'Insumos', icon: Package, to: '/supplies' },
      { label: 'Peritajes', icon: ClipboardList, to: '/peritajes' },
    ],
  },
  {
    id: 'comercial',
    label: 'Comercial',
    items: [
      { label: 'Ventas', icon: Receipt, to: '/sales' },
      { label: 'Compras', icon: ShoppingCart, to: '/purchases', roles: FINANCE_ROLES },
      { label: 'Clientes', icon: Building2, to: '/counterparties' },
    ],
  },
  {
    id: 'finanzas',
    label: 'Finanzas',
    items: [
      { label: 'Finanzas', icon: Wallet, to: '/finance', roles: FINANCE_ROLES },
      { label: 'Cartera', icon: HandCoins, to: '/receivables', roles: FINANCE_ROLES },
      { label: 'Socios', icon: PieChart, to: '/partners', roles: FINANCE_ROLES },
      { label: 'Reportes', icon: FileBarChart, to: '/reports', roles: FINANCE_ROLES },
    ],
  },
  {
    id: 'equipo',
    label: 'Equipo',
    items: [
      { label: 'Personal', icon: Users, to: '/workers' },
      { label: 'Personas', icon: Contact, to: '/personas', roles: PEOPLE_ROLES },
    ],
  },
  {
    id: 'administracion',
    label: 'Administración',
    items: [
      { label: 'Cumplimiento ICA', icon: FileSpreadsheet, to: '/compliance', roles: MANAGEMENT_ROLES },
      { label: 'Seguridad', icon: ShieldCheck, to: '/security', roles: MANAGEMENT_ROLES },
      { label: 'WhatsApp / Chatbot', icon: MessageCircle, to: '/whatsapp-config', roles: MANAGEMENT_ROLES },
    ],
  },
];

/** Filtra items de navegación por el rol actual. */
function visibleNav(items: NavItem[], role: UserRole | null): NavItem[] {
  return items.filter((item) => !item.roles || (role != null && item.roles.includes(role)));
}

const FARM_NAV: NavItem[] = [
  { label: 'Animales', icon: Beef, to: 'animals' },
  { label: 'Salud', icon: Syringe, to: 'health' },
  { label: 'Pesos', icon: Scale, to: 'weights' },
  { label: 'Producción lechera', icon: Milk, to: 'milk' },
  { label: 'Lotes', icon: Layers, to: 'batches' },
  { label: 'RFID', icon: Radio, to: 'rfid' },
  { label: 'Reproducción', icon: Heart, to: 'reproduction' },
  { label: 'Potreros', icon: Trees, to: 'paddocks' },
  { label: 'Mapa', icon: Map, to: 'map' },
  { label: 'Tareas', icon: ListTodo, to: 'tasks' },
];

export function AppLayout() {
  const { user, role } = useAuthStore();
  const { farmId } = useParams<{ farmId: string }>();
  const { pathname } = useLocation();
  const groups = NAV_GROUPS
    .map((g) => ({ ...g, items: visibleNav(g.items, role) }))
    .filter((g) => g.items.length > 0);
  const farmNav = visibleNav(FARM_NAV, role);
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Grupos plegados por el usuario; por defecto todos abiertos. El grupo de la
  // ruta activa nunca se oculta para no esconder dónde está parado el usuario.
  const [closedGroups, setClosedGroups] = useState<Set<string>>(() => new Set());
  const toggleGroup = (id: string) =>
    setClosedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [farmOpen, setFarmOpen] = useState(true);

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
            <p className="text-[13px] font-extrabold text-zinc-900 dark:text-zinc-50 leading-none tracking-wider uppercase">
              AgriTech ERP
            </p>
            <p className="text-[9px] text-zinc-400 dark:text-sidebar-foreground/60 mt-1.5 font-bold tracking-widest uppercase">
              Gestión ganadera
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto scrollbar-none">
        {groups.map((group, i) => {
          const hasActive = group.items.some((it) => pathname === it.to || pathname.startsWith(`${it.to}/`));
          const isOpen = hasActive || !closedGroups.has(group.id);
          return (
            <div key={group.id}>
              <NavSection
                label={group.label}
                collapsed={collapsed}
                isOpen={isOpen}
                onToggle={() => toggleGroup(group.id)}
                className={i === 0 ? 'pt-1' : undefined}
              />
              <div className={cn('collapsible-wrapper', (isOpen || collapsed) && 'collapsible-wrapper-open')}>
                <div className="collapsible-content space-y-0.5">
                  {group.items.map((item) => (
                    <SideNavItem key={item.to} item={item} collapsed={collapsed} to={item.to} exact />
                  ))}
                </div>
              </div>
              {i === 0 && farmId && (
          <>
            <NavSection 
              label="Esta finca" 
              collapsed={collapsed} 
              isOpen={farmOpen}
              onToggle={() => setFarmOpen(!farmOpen)}
              className="mt-1" 
            />
            <div className={cn(
              'collapsible-wrapper',
              (farmOpen || collapsed) && 'collapsible-wrapper-open'
            )}>
              <div className="collapsible-content space-y-0.5">
                {farmNav.map((item) => (
                  <SideNavItem
                    key={item.to}
                    item={item}
                    collapsed={collapsed}
                    to={`/farms/${farmId}/${item.to}`}
                  />
                ))}
              </div>
            </div>
          </>
              )}
            </div>
          );
        })}

      </nav>

      {/* User card */}
      <div className="border-t border-sidebar-border p-3.5 shrink-0">
        <div className={cn(
          'flex items-center gap-2.5 p-2 rounded-xl bg-sidebar-accent/20 border border-sidebar-border/40 shadow-sm transition-all duration-300 hover:bg-sidebar-accent/60 hover:border-sidebar-border relative group cursor-pointer',
          collapsed && 'justify-center p-1 bg-transparent border-transparent shadow-none',
        )}>
          <div className="relative shrink-0">
            <div className="w-8 h-8 rounded-full bg-sidebar-accent border border-sidebar-border/50 flex items-center justify-center shadow-inner">
              <span className="text-[11px] font-extrabold text-sidebar-foreground">{initials}</span>
            </div>
            {/* Elegant online status indicator */}
            <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white dark:border-[#0d1527] shadow-[0_0_6px_rgba(16,185,129,0.5)]" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-50 truncate leading-none group-hover:text-zinc-950 dark:group-hover:text-zinc-100 transition-colors">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-[10px] text-zinc-400 dark:text-sidebar-foreground/60 truncate mt-1.5">{user?.email}</p>
            </div>
          )}
        </div>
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
            sidebarHidden ? 'hidden' : 'hidden md:flex',
            'flex-col shrink-0 transition-[width] duration-300 ease-in-out relative border-r border-sidebar-border bg-sidebar shadow-[4px_0_24px_-4px_rgba(0,0,0,0.04)] dark:shadow-[4px_0_24px_-4px_rgba(0,0,0,0.4)] z-20',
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
                className="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all duration-200"
              >
                <X className="w-4 h-4" />
              </button>
              <SidebarContent />
            </aside>
          </div>
        )}

        {/* Main column */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {/* Mobile header */}
          <div className="md:hidden flex items-center gap-3 px-4 h-14 border-b border-border bg-card shrink-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
              className="p-1.5 rounded-lg hover:bg-secondary transition-colors"
            >
              <Menu className="w-5 h-5 text-foreground" />
            </button>
            <span className="font-bold text-primary text-sm">AgriTech ERP</span>
          </div>

          {/* Top bar */}
          <div className="hidden md:block shrink-0">
            <TopBar sidebarHidden={sidebarHidden} onToggleSidebar={() => setSidebarHidden((h) => !h)} />
          </div>

          {/* Page content */}
          <main className="flex-1 overflow-auto p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </TooltipProvider>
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
      className={cn(
        'w-full flex items-center gap-2 px-3 pb-1.5 pt-4 text-[9px] font-extrabold uppercase tracking-[0.15em] text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors group text-left outline-none focus:outline-none select-none',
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
  exact,
}: {
  item: NavItem;
  collapsed: boolean;
  to: string;
  exact?: boolean;
}) {
  const Icon = item.icon;

  const content = (active: boolean) => (
    <div className={cn(
      'group flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 relative',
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
      {!collapsed && <span className="transition-colors duration-200">{item.label}</span>}
      {!collapsed && active && (
        <div className="ml-auto w-1.5 h-1.5 rounded-full bg-sidebar-primary" />
      )}
    </div>
  );

  const link = (
    <NavLink to={to} end={exact}>
      {({ isActive }) => content(isActive)}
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
