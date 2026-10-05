import { useLocation } from 'react-router-dom';
import { crumbsFor, parseFarmPath } from '@/lib/nav';
import { FarmSwitcher, useActiveFarm } from '@/components/layout/FarmSwitcher';
import { NAV_GROUPS } from '@/components/layout/nav-groups';
import { usePageHasHero } from '@/components/mobile/mobile-chrome';
import { HeroBar, HeroShell } from '@/components/mobile/hero';

export type MobileTab = 'hoy' | 'hato' | 'plata' | 'mas';

/**
 * Pestaña de la barra inferior que corresponde a una ruta. Sale del grupo del
 * menú (NAV_GROUPS) donde vive la pantalla, para no mantener una segunda lista.
 */
export function mobileTabFor(pathname: string): MobileTab {
  if (pathname.startsWith('/mas')) return 'mas';
  const { section } = parseFarmPath(pathname);
  for (const group of NAV_GROUPS) {
    const hit = group.items.some((item) =>
      item.section
        ? item.section === section
        : item.to && (item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)),
    );
    if (!hit) continue;
    if (group.id === 'hoy' || group.id === 'hato' || group.id === 'plata') return group.id;
    return 'mas';
  }
  return 'mas';
}

/**
 * Encabezado verde para las pantallas que no traen el suyo (las de nivel
 * escritorio: Compras, Insumos, Cumplimiento…). Solo título, volver y, si la
 * pantalla es de una finca, el selector de finca: lo justo para no perderse.
 */
export function FallbackHero() {
  const hasOwn = usePageHasHero();
  const { pathname } = useLocation();
  const { farm } = useActiveFarm();
  if (hasOwn) return null;

  const { farmId } = parseFarmPath(pathname);
  // La miga de la finca no es «atrás»: es el selector de finca de arriba.
  const crumbs = crumbsFor(pathname, farm?.name).slice(farmId ? 1 : 0);
  const title = crumbs[crumbs.length - 1]?.label;
  if (!title) return null;
  const parent = crumbs.length > 1 ? crumbs[crumbs.length - 2]?.to : undefined;

  return (
    <HeroShell>
      <HeroBar
        back={parent ?? '/mas'}
        backLabel={parent ? `Volver a ${crumbs[crumbs.length - 2]?.label}` : 'Volver al menú'}
        eyebrow={farmId ? <FarmSwitcher tone="hero" className="-my-2.5 h-11" /> : undefined}
        title={title}
      />
    </HeroShell>
  );
}
