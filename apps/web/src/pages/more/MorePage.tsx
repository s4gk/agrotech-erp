import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, CloudOff, FileSpreadsheet, LogOut, Moon, Settings, Sun } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useTheme } from '@/components/theme/ThemeProvider';
import { useLogout } from '@/hooks/useLogout';
import { useQueueState } from '@/hooks/useOfflineQueue';
import { ROLE_LABELS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { farmHref, useActiveFarm } from '@/components/layout/FarmSwitcher';
import { NAV_GROUPS, visibleItems, type NavItem } from '@/components/layout/nav-groups';
import { HeroButton, MobileHero, heroMuted } from '@/components/mobile/hero';
import { MIcon } from '@/components/mobile/surfaces';
import { AvisosPush } from '@/components/mobile/AvisosPush';

/**
 * «Más»: todo el menú en cuadrícula, la cuarta pestaña de la barra del celular.
 *
 * Reemplaza al cajón lateral que se abría con la hamburguesa. Un cajón de 28
 * renglones en un teléfono obliga a leerlos todos; en cuadrícula de cuatro, por
 * grupos, el ícono se encuentra de un vistazo. Lo de todos los días (hato,
 * campo, plata) va en cuadrícula; papeles y ajustes, que se abren poco, en una
 * fila que se despliega.
 *
 * Sale del mismo NAV_GROUPS que el menú de escritorio, con el mismo filtro de
 * roles: un vaquero no ve Compras aquí si no la ve allá.
 */

/** Grupos que se muestran en cuadrícula; el resto, en fila desplegable. */
const GRID_GROUPS = ['hato', 'campo', 'plata'];

/** El Panel ya es la pestaña «Hoy»: repetirlo en la cuadrícula sobra. */
const SKIP = new Set(['/dashboard']);

const GROUP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  papeles: FileSpreadsheet,
  ajustes: Settings,
};

function isDesktop() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
}

export function MorePage() {
  const { user, role } = useAuthStore();
  const { farmId } = useActiveFarm();
  const logout = useLogout();
  const { theme, toggle: toggleTheme } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const cola = useQueueState();

  // En escritorio el menú está siempre a la vista en la barra lateral.
  if (isDesktop()) return <Navigate to="/dashboard" replace />;

  const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';
  const hrefOf = (item: NavItem) => item.to ?? farmHref(farmId, item.section!);

  return (
    <div className="flex flex-col gap-2.5">
      <MobileHero className="mb-2">
        <div className="flex items-center gap-3">
          <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border-2 border-white/35 bg-m-hoja text-lg font-bold text-m-noche">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold leading-6">
              {[user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Mi cuenta'}
            </div>
            <div className={cn('truncate text-sm', heroMuted)}>
              {user?.email}
              {role ? ` · ${ROLE_LABELS[role]}` : ''}
            </div>
          </div>
          <HeroButton aria-label="Cerrar sesión" onClick={logout}>
            <LogOut className="h-5 w-5" />
          </HeroButton>
        </div>
      </MobileHero>

      {/* Lo de «Hoy» que no es el Panel (las tareas) va primero y a lo ancho:
          una sola baldosa suelta en una cuadrícula de cuatro parecía un hueco. */}
      {visibleItems(NAV_GROUPS.find((g) => g.id === 'hoy')?.items ?? [], role)
        .filter((i) => !SKIP.has(i.to ?? ''))
        .map((item) => (
          <Link
            key={item.label}
            to={hrefOf(item)}
            className="flex h-14 items-center gap-3 rounded-[18px] bg-m-card px-3.5 font-medium text-m-ink"
          >
            <MIcon size={32}>
              <item.icon className="h-4 w-4" />
            </MIcon>
            <span className="flex-1">{item.label}</span>
            <ChevronRight className="h-5 w-5 text-m-mut" />
          </Link>
        ))}

      {/* «Trabajo sin señal» vivía solo en el menú de la cuenta del escritorio.
          En el celular es justo donde se usa: descargar la finca antes de salir
          y ver qué falta por subir al volver. */}
      <Link
        to="/pendientes"
        className="flex h-14 items-center gap-3 rounded-[18px] bg-m-card px-3.5 font-medium text-m-ink"
      >
        <MIcon size={32}>
          <CloudOff className="h-4 w-4" />
        </MIcon>
        <span className="flex-1">Trabajo sin señal</span>
        {cola.failed > 0 ? (
          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-semibold text-red-800">
            {cola.failed} no subieron
          </span>
        ) : cola.pending > 0 ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-900">
            {cola.pending} por subir
          </span>
        ) : null}
        <ChevronRight className="h-5 w-5 text-m-mut" />
      </Link>

      {/* Solo en la app nativa y mientras no estén activos (ver AvisosPush). */}
      <AvisosPush />

      {NAV_GROUPS.filter((g) => GRID_GROUPS.includes(g.id)).map((group) => {
        const items = visibleItems(group.items, role).filter((i) => !SKIP.has(i.to ?? ''));
        if (items.length === 0) return null;
        return (
          <section key={group.id} aria-labelledby={`mas-${group.id}`} className="flex flex-col gap-2.5">
            <h2 id={`mas-${group.id}`} className="mx-1 mt-1.5 text-sm font-semibold text-m-mut">
              {group.label}
            </h2>
            <div className="grid grid-cols-4 gap-2">
              {items.map((item) => (
                <Link
                  key={item.label}
                  to={hrefOf(item)}
                  className="flex min-h-[84px] flex-col items-center gap-1.5 rounded-[18px] bg-m-card px-1 pb-2.5 pt-3 text-center text-xs font-medium leading-4 text-m-ink hover:shadow-[inset_0_0_0_2px_rgb(var(--m-lima))]"
                >
                  <MIcon size={36}>
                    <item.icon className="h-5 w-5" />
                  </MIcon>
                  {item.short ?? item.label}
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      <div className="mt-1.5 flex flex-col gap-2.5">
        {NAV_GROUPS.filter((g) => !GRID_GROUPS.includes(g.id) && g.id !== 'hoy').map((group) => {
          const items = visibleItems(group.items, role);
          if (items.length === 0) return null;
          const Icon = GROUP_ICONS[group.id] ?? Settings;
          const isOpen = open === group.id;
          return (
            <div key={group.id} className="overflow-hidden rounded-[18px] bg-m-card text-m-ink">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : group.id)}
                aria-expanded={isOpen}
                className="flex h-14 w-full items-center gap-3 px-3.5 text-left font-medium"
              >
                <MIcon size={32}>
                  <Icon className="h-4 w-4" />
                </MIcon>
                <span className="min-w-0 flex-1 truncate">
                  {group.label} · {items.map((i) => i.label).join(', ')}
                </span>
                <ChevronDown className={cn('h-5 w-5 shrink-0 text-m-mut transition-transform', isOpen && 'rotate-180')} />
              </button>
              {isOpen && (
                <ul className="border-t border-m-bg px-3.5 py-1">
                  {items.map((item) => (
                    <li key={item.label}>
                      <Link to={hrefOf(item)} className="flex min-h-12 items-center gap-3 pl-11 text-m-ink">
                        <span className="flex-1">{item.label}</span>
                        <ChevronRight className="h-5 w-5 text-m-mut" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}

        {/* El cambio de tema vivía en el menú de la cuenta del cajón lateral. */}
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-14 w-full items-center gap-3 rounded-[18px] bg-m-card px-3.5 text-left font-medium text-m-ink"
        >
          <MIcon size={32}>{theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</MIcon>
          <span className="flex-1">{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
        </button>
      </div>
    </div>
  );
}
