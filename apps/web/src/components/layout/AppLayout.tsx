import { useEffect, useState } from 'react';
import { Link, Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  House,
  Beef,
  ChevronDown,
  MoreHorizontal,
  Plus,
  Receipt,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { registrarSiYaPermitido } from '@/lib/push';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { TopBar } from '@/components/layout/TopBar';
import { farmHref, useActiveFarm } from '@/components/layout/FarmSwitcher';
import { QuickRecordSheet } from '@/components/quick/QuickRecordSheet';
import { NotificationsMenu } from '@/components/layout/NotificationsMenu';
import { UserMenu } from '@/components/layout/UserMenu';
import { NAV_GROUPS, visibleItems, type NavItem } from '@/components/layout/nav-groups';
import { MobileChromeProvider } from '@/components/mobile/mobile-chrome';
import { FallbackHero, mobileTabFor } from '@/components/mobile/FallbackHero';
import { useQueueState } from '@/hooks/useOfflineQueue';

/** Grupos abiertos la primera vez: lo del día y el hato. El resto se despliega. */
const DEFAULT_OPEN_GROUPS = ['hoy', 'hato'];
const OPEN_GROUPS_KEY = 'agrotech-nav-groups';
const COLLAPSED_KEY = 'agrotech-nav-collapsed';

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

export function AppLayout() {
  const { role } = useAuthStore();
  const { farmId } = useActiveFarm();
  // Plegado del menú lateral: se recuerda igual que los grupos abiertos.
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [openGroups, setOpenGroups] = useState<string[]>(readOpenGroups);
  const navigate = useNavigate();

  // App nativa con el permiso de avisos YA dado: registra el token (puede haber
  // rotado) y abre la pantalla del aviso que se toque. Nunca pregunta aquí:
  // el permiso se pide desde la tarjeta de avisos en «Más».
  useEffect(() => {
    void registrarSiYaPermitido((ruta) => navigate(ruta)).catch(() => undefined);
  }, [navigate]);

  // El plegado se recuerda: quien no usa Plata no quiere volver a cerrarla cada
  // vez que abre la aplicación.
  useEffect(() => {
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(openGroups));
    } catch {
      /* modo privado sin almacenamiento: se queda con el de por defecto */
    }
  }, [openGroups]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
      /* sin almacenamiento: vuelve a abrir desplegado */
    }
  }, [collapsed]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  }

  // Se llama como función, no como {renderSidebar()}: definido aquí dentro sería
  // un componente nuevo en cada render, React lo remontaría al navegar y el menú
  // volvería a saltar hasta arriba.
  const renderSidebar = () => (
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
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50 leading-none tracking-wider uppercase">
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

      {/* Pie: usuario y notificaciones en una sola fila (plegado, uno sobre otro). */}
      <div
        className={cn(
          'flex shrink-0 items-center gap-1 border-t border-sidebar-border p-2',
          collapsed && 'flex-col-reverse gap-2 py-3',
        )}
      >
        <UserMenu collapsed={collapsed} />
        <NotificationsMenu />
      </div>


    </div>
  );

  return (
    <MobileChromeProvider>
    <TooltipProvider delayDuration={0}>
      <div className="flex h-screen overflow-hidden bg-background">
        {/* Desktop Sidebar */}
        <aside
          className={cn(
            'hidden md:flex flex-col shrink-0 transition-[width] duration-300 ease-in-out relative border-r border-sidebar-border bg-sidebar shadow-[4px_0_24px_-4px_rgba(0,0,0,0.04)] dark:shadow-[4px_0_24px_-4px_rgba(0,0,0,0.4)] z-20',
            collapsed ? 'w-[64px]' : 'w-[240px]',
          )}
        >
          {renderSidebar()}
        </aside>

        {/* El cajón lateral del celular se fue: en su lugar está la pantalla
            «Más» (/mas), con el mismo menú en cuadrícula. */}

        {/* Main column */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {/* Top bar */}
          <div className="hidden md:block shrink-0">
            <TopBar sidebarCollapsed={collapsed} onToggleSidebar={() => setCollapsed((c) => !c)} />
          </div>

          {/* Page content. En el celular: fondo menta y, abajo, sitio para la
              barra flotante (68 px + 16 de margen + la zona de gestos) más
              un respiro; sin él la última tarjeta queda debajo de los botones. */}
          <main className="flex-1 overflow-auto p-4 pb-[calc(7rem+env(safe-area-inset-bottom))] max-md:bg-m-bg max-md:text-m-ink md:p-6 md:pb-6">
            <FallbackHero />
            <Outlet />
          </main>
        </div>

        <MobileTabBar farmId={farmId} />
      </div>
    </TooltipProvider>
    </MobileChromeProvider>
  );
}

/**
 * Barra inferior del celular: Hoy · Hato · + · Plata · Más.
 *
 * En el corral se navega con una mano y con el teléfono a la altura del pecho.
 * Las cinco cosas que se hacen a diario tienen que estar a un dedo de
 * distancia, no detrás de un botón de hamburguesa arriba a la izquierda.
 *
 * Flota como una píldora oscura a 16 px de los bordes (diseño móvil): así no
 * se confunde con el contenido que pasa por debajo y deja ver la curva del
 * fondo. La pestaña activa sale del grupo del menú al que pertenece la
 * pantalla: Pesos o Salud encienden «Hato», Cartera enciende «Plata», y lo que
 * no tiene pestaña propia enciende «Más».
 */
function MobileTabBar({ farmId }: { farmId: string | null }) {
  const [quickOpen, setQuickOpen] = useState(false);
  const { pathname } = useLocation();
  const active = mobileTabFor(pathname);
  // «Trabajo sin señal» vive en Más: un punto ahí avisa, sin gritar, que hay
  // cosas apuntadas por subir (lima) o que el servidor rechazó (rojo).
  const { pending, failed } = useQueueState();
  const porSubir = pending + failed;

  const tabClass = (on: boolean) =>
    cn(
      'flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs transition-colors',
      on ? 'font-semibold text-m-claro' : 'font-medium text-[#c3d0b9] hover:text-white',
    );

  return (
    <>
      <QuickRecordSheet open={quickOpen} onOpenChange={setQuickOpen} />
      <nav
        className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex h-[68px] items-center rounded-full bg-m-noche px-1.5 shadow-m-nav md:hidden"
        aria-label="Navegación principal"
      >
        <Link to="/dashboard" className={tabClass(active === 'hoy')} aria-current={active === 'hoy' ? 'page' : undefined}>
          <House className="h-5 w-5" />
          Hoy
        </Link>
        <Link
          to={farmHref(farmId, 'animals')}
          className={tabClass(active === 'hato')}
          aria-current={active === 'hato' ? 'page' : undefined}
        >
          <Beef className="h-5 w-5" />
          Hato
        </Link>
        <button
          type="button"
          onClick={() => setQuickOpen(true)}
          aria-label="Registrar algo"
          className="flex w-[60px] shrink-0 items-center justify-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-m-lima text-m-lima-ink">
            <Plus className="h-6 w-6" />
          </span>
        </button>
        <Link to="/sales" className={tabClass(active === 'plata')} aria-current={active === 'plata' ? 'page' : undefined}>
          <Receipt className="h-5 w-5" />
          Plata
        </Link>
        <Link
          to="/mas"
          className={tabClass(active === 'mas')}
          aria-current={active === 'mas' ? 'page' : undefined}
          aria-label={porSubir ? `Más, ${porSubir} por subir${failed ? `, ${failed} con error` : ''}` : undefined}
        >
          <span className="relative">
            <MoreHorizontal className="h-5 w-5" />
            {porSubir > 0 && (
              <span
                data-testid="mas-por-subir"
                className={cn(
                  'absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-m-noche',
                  failed ? 'bg-[#f04438]' : 'bg-m-lima',
                )}
              />
            )}
          </span>
          Más
        </Link>
      </nav>
    </>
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
        'w-full flex items-center gap-2 px-3 pb-1.5 pt-4 text-xs font-bold uppercase tracking-[0.15em] text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors group text-left outline-none focus:outline-none select-none',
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
