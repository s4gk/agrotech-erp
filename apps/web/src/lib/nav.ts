import { matchPath } from 'react-router-dom';

/**
 * Modelo de navegación de la aplicación.
 *
 * Antes cada pieza de la interfaz resolvía esto por su cuenta: el menú lateral
 * leía `useParams()` (que dentro de un layout padre viene vacío), la barra
 * superior armaba las migas con una escalera de `if (path.includes(...))` que
 * solo cubría cuatro pantallas, y la finca "activa" no existía en ningún sitio:
 * era el trozo de la URL que hubiera quedado.
 *
 * Aquí vive una sola respuesta a tres preguntas: en qué finca estoy, en qué
 * sección estoy, y cómo se llama en cristiano lo que estoy mirando.
 */

/** Secciones que cuelgan de una finca: /farms/<id>/<seccion>. */
export const FARM_SECTIONS = [
  'animals',
  'health',
  'weights',
  'milk',
  'batches',
  'rfid',
  'reproduction',
  'paddocks',
  'map',
  'tasks',
] as const;

export type FarmSection = (typeof FARM_SECTIONS)[number];

/**
 * Saca la finca y la sección de una ruta.
 *
 * Se lee de la URL con una expresión regular y no con `useParams()` a
 * propósito: el menú lateral y la barra superior se pintan por encima de la
 * ruta que hace el match, así que ahí `useParams()` no ve el `:farmId`.
 */
export function parseFarmPath(pathname: string): {
  farmId: string | null;
  section: FarmSection | null;
} {
  const m = /^\/farms\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  const farmId = m?.[1];
  if (!farmId || farmId === 'new') return { farmId: null, section: null };
  const section = (FARM_SECTIONS as readonly string[]).includes(m?.[2] ?? '')
    ? (m?.[2] as FarmSection)
    : null;
  return { farmId, section };
}

/** Nombre de finca de cada sección, en el idioma de la finca. */
export const SECTION_LABELS: Record<FarmSection, string> = {
  animals: 'Animales',
  health: 'Salud',
  weights: 'Pesos',
  milk: 'Ordeño',
  batches: 'Lotes',
  rfid: 'RFID',
  reproduction: 'Reproducción',
  paddocks: 'Potreros',
  map: 'Mapa',
  tasks: 'Tareas',
};

/* ── Migas de pan ──────────────────────────────────────────────────────── */

type Params = Record<string, string | undefined>;

export interface Crumb {
  label: string;
  /** Sin destino = es la pantalla en la que estás. */
  to?: string;
}

interface CrumbRule {
  /** Patrón de ruta, en el mismo formato que usa el router. */
  path: string;
  /** Migas de la cola; la de la finca se antepone sola cuando hay `:farmId`. */
  crumbs: (p: Params) => Crumb[];
}

/**
 * Tabla de rutas → migas. El orden importa: gana la primera que hace match,
 * así que las rutas largas van antes que las cortas.
 */
const CRUMB_RULES: CrumbRule[] = [
  // ── Dentro de una finca ──────────────────────────────────────────────
  {
    path: '/farms/:farmId/animals/:animalId/edit',
    crumbs: (p) => [
      { label: 'Animales', to: `/farms/${p.farmId}/animals` },
      { label: 'Ficha', to: `/farms/${p.farmId}/animals/${p.animalId}` },
      { label: 'Editar' },
    ],
  },
  {
    path: '/farms/:farmId/animals/:animalId/timeline',
    crumbs: (p) => [
      { label: 'Animales', to: `/farms/${p.farmId}/animals` },
      { label: 'Ficha', to: `/farms/${p.farmId}/animals/${p.animalId}` },
      { label: 'Historia' },
    ],
  },
  {
    path: '/farms/:farmId/animals/new',
    crumbs: (p) => [
      { label: 'Animales', to: `/farms/${p.farmId}/animals` },
      { label: 'Nuevo animal' },
    ],
  },
  {
    path: '/farms/:farmId/animals/:animalId',
    crumbs: (p) => [{ label: 'Animales', to: `/farms/${p.farmId}/animals` }, { label: 'Ficha' }],
  },
  {
    path: '/farms/:farmId/rfid/scan',
    crumbs: (p) => [{ label: 'RFID', to: `/farms/${p.farmId}/rfid` }, { label: 'Lectura' }],
  },
  ...FARM_SECTIONS.map((section) => ({
    path: `/farms/:farmId/${section}`,
    crumbs: () => [{ label: SECTION_LABELS[section] }],
  })),

  // ── Ámbito de la organización ────────────────────────────────────────
  { path: '/dashboard', crumbs: () => [{ label: 'Panel' }] },
  { path: '/analytics', crumbs: () => [{ label: 'Cómo va el hato' }] },
  { path: '/farms/new', crumbs: () => [{ label: 'Fincas', to: '/farms' }, { label: 'Nueva finca' }] },
  { path: '/farms', crumbs: () => [{ label: 'Fincas' }] },
  { path: '/supplies', crumbs: () => [{ label: 'Insumos' }] },
  { path: '/nutrition', crumbs: () => [{ label: 'Nutrición' }] },
  { path: '/workers', crumbs: () => [{ label: 'Personal' }] },
  { path: '/sales', crumbs: () => [{ label: 'Ventas' }] },
  { path: '/pendientes', crumbs: () => [{ label: 'Trabajo sin señal' }] },
  { path: '/purchases', crumbs: () => [{ label: 'Compras' }] },
  { path: '/counterparties', crumbs: () => [{ label: 'Clientes y proveedores' }] },
  { path: '/receivables', crumbs: () => [{ label: 'Cartera' }] },
  { path: '/finance', crumbs: () => [{ label: 'Finanzas' }] },
  { path: '/reports', crumbs: () => [{ label: 'Reportes' }] },
  { path: '/partners', crumbs: () => [{ label: 'Socios' }] },
  { path: '/compliance', crumbs: () => [{ label: 'Cumplimiento ICA' }] },
  { path: '/peritajes/:peritajeId', crumbs: () => [{ label: 'Actas', to: '/peritajes' }, { label: 'Detalle' }] },
  { path: '/peritajes', crumbs: () => [{ label: 'Actas' }] },
  { path: '/perfil', crumbs: () => [{ label: 'Perfil' }] },
  { path: '/security', crumbs: () => [{ label: 'Seguridad' }] },
  { path: '/servidor-qr', crumbs: () => [{ label: 'App del celular' }] },
  { path: '/whatsapp-config', crumbs: () => [{ label: 'WhatsApp' }] },
];

/**
 * Migas de pan de una ruta. `farmName` solo se usa cuando la ruta cuelga de
 * una finca: ahí la primera miga es el nombre de la finca, para que se vea de
 * un golpe en cuál se está trabajando.
 */
export function crumbsFor(pathname: string, farmName?: string): Crumb[] {
  for (const rule of CRUMB_RULES) {
    const match = matchPath({ path: rule.path, end: true }, pathname);
    if (!match) continue;
    const tail = rule.crumbs(match.params as Params);
    const farmId = (match.params as Params).farmId;
    if (!farmId) return tail;
    return [{ label: farmName ?? 'Finca', to: `/farms/${farmId}/animals` }, ...tail];
  }
  return [];
}
