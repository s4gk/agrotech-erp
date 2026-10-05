import {
  LayoutDashboard,
  MapPin,
  Beef,
  Syringe,
  Scale,
  Heart,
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
  QrCode,
  User,
} from 'lucide-react';
import { UserRole } from '@agrotech/shared';

/*
 * Menú de la aplicación. Vive aparte del AppLayout porque lo leen dos
 * pantallas: el menú lateral de escritorio y la pantalla «Más» del celular.
 * Un solo listado: lo que se agregue aquí aparece en los dos sitios con los
 * mismos permisos.
 */

export interface NavItem {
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
  /** Rótulo corto para la cuadrícula de «Más» en el celular, donde caben ~10 letras. */
  short?: string;
}

export interface NavGroup {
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
export const NAV_GROUPS: NavGroup[] = [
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
      { label: 'Cómo va el hato', short: 'Cómo va', icon: BarChart3, to: '/analytics' },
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
      { label: 'Clientes y proveedores', short: 'Clientes', icon: Building2, to: '/counterparties' },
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
      { label: 'App del celular', icon: QrCode, to: '/servidor-qr', roles: [UserRole.OWNER] },
    ],
  },
];

/** Filtra items de navegación por el rol actual. */
export function visibleItems(items: NavItem[], role: UserRole | null): NavItem[] {
  return items.filter((item) => !item.roles || (role != null && item.roles.includes(role)));
}

