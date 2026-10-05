import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireRole } from '@/components/auth/RequireRole';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage';

// Páginas ligeras / de uso muy frecuente: import eager.
import { FarmsPage } from '@/pages/farms/FarmsPage';
import { FarmFormPage } from '@/pages/farms/FarmFormPage';
import { AnimalsPage } from '@/pages/animals/AnimalsPage';
import { AnimalFormPage } from '@/pages/animals/AnimalFormPage';
import { AnimalDetailPage } from '@/pages/animals/AnimalDetailPage';
import { PaddocksPage } from '@/pages/paddocks/PaddocksPage';
import { TasksPage } from '@/pages/tasks/TasksPage';
import { SuppliesPage } from '@/pages/supplies/SuppliesPage';
import { WorkersPage } from '@/pages/workers/WorkersPage';
import { CounterpartiesPage } from '@/pages/counterparties/CounterpartiesPage';
import { SalesPage } from '@/pages/sales/SalesPage';
import { NutritionPage } from '@/pages/nutrition/NutritionPage';
import { BatchesPage } from '@/pages/batches/BatchesPage';
import { MorePage } from '@/pages/more/MorePage';

// Páginas pesadas (recharts / leaflet / canvas / esquemas) o de bajo tráfico:
// se cargan bajo demanda para reducir el bundle inicial. Los named exports se
// remapean a default para que React.lazy los acepte.
const DashboardPage = lazy(() =>
  import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const AnalyticsPage = lazy(() =>
  import('@/pages/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const HealthPage = lazy(() =>
  import('@/pages/health/HealthPage').then((m) => ({ default: m.HealthPage })),
);
const ReproductionPage = lazy(() =>
  import('@/pages/reproduction/ReproductionPage').then((m) => ({ default: m.ReproductionPage })),
);
const ReportsPage = lazy(() =>
  import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const PurchasesPage = lazy(() =>
  import('@/pages/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage })),
);
const ReceivablesPage = lazy(() =>
  import('@/pages/receivables/ReceivablesPage').then((m) => ({ default: m.ReceivablesPage })),
);
const FinancePage = lazy(() =>
  import('@/pages/finance/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const CompliancePage = lazy(() =>
  import('@/pages/compliance/CompliancePage').then((m) => ({ default: m.CompliancePage })),
);
const PeritajesPage = lazy(() =>
  import('@/pages/peritajes/PeritajesPage').then((m) => ({ default: m.PeritajesPage })),
);
const PeritajeDetailPage = lazy(() =>
  import('@/pages/peritajes/PeritajeDetailPage').then((m) => ({ default: m.PeritajeDetailPage })),
);
const PartnersPage = lazy(() =>
  import('@/pages/partners/PartnersPage').then((m) => ({ default: m.PartnersPage })),
);
const FarmMapPage = lazy(() =>
  import('@/pages/map/FarmMapPage').then((m) => ({ default: m.FarmMapPage })),
);
const SecurityPage = lazy(() =>
  import('@/pages/settings/SecurityPage').then((m) => ({ default: m.SecurityPage })),
);
const WhatsappConfigPage = lazy(() =>
  import('@/pages/settings/WhatsappConfigPage').then((m) => ({ default: m.WhatsappConfigPage })),
);
// Lleva el generador de QR (uqr): que solo lo descargue quien abre la pantalla.
const ServidorQrPage = lazy(() =>
  import('@/pages/settings/ServidorQrPage').then((m) => ({ default: m.ServidorQrPage })),
);
const ServidorPage = lazy(() =>
  import('@/pages/auth/ServidorPage').then((m) => ({ default: m.ServidorPage })),
);
const PendientesPage = lazy(() =>
  import('@/pages/offline/PendientesPage').then((m) => ({ default: m.PendientesPage })),
);
const ProfilePage = lazy(() =>
  import('@/pages/settings/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const NotFoundPage = lazy(() =>
  import('@/pages/errors/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);
const MilkProductionPage = lazy(() =>
  import('@/pages/milk/MilkProductionPage').then((m) => ({ default: m.MilkProductionPage })),
);
const AnimalTimelinePage = lazy(() =>
  import('@/pages/traceability/AnimalTimelinePage').then((m) => ({ default: m.AnimalTimelinePage })),
);
const RfidScanPage = lazy(() =>
  import('@/pages/rfid/RfidScanPage').then((m) => ({ default: m.RfidScanPage })),
);
// recharts (chunk "charts" ~406kB) solo debe cargarse bajo demanda: estas dos
// páginas lo usan, así que se difieren para no arrastrar recharts al entry.
const WeightsPage = lazy(() =>
  import('@/pages/weights/WeightsPage').then((m) => ({ default: m.WeightsPage })),
);
const RfidDashboardPage = lazy(() =>
  import('@/pages/rfid/RfidDashboardPage').then((m) => ({ default: m.RfidDashboardPage })),
);

// Roles autorizados (deben coincidir con la navegación en AppLayout).
const FINANCE_ROLES = [UserRole.OWNER, UserRole.ACCOUNTANT];
const MANAGEMENT_ROLES = [UserRole.OWNER];

/** Fallback de carga mientras se resuelve el chunk diferido de una ruta. */
function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex w-full items-center justify-center gap-2 py-24 text-muted-foreground"
    >
      <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin" />
      <span className="text-sm">Cargando la pantalla…</span>
    </div>
  );
}

/** Outlet de las rutas protegidas envuelto en Suspense para el lazy-loading. */
function SuspenseOutlet() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Outlet />
    </Suspense>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireOrganization({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const orgId = useAuthStore((s) => s.currentOrganizationId);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!orgId) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/servidor',
    element: (
      <Suspense fallback={null}>
        <ServidorPage />
      </Suspense>
    ),
  },
  { path: '/register', element: <RegisterPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    path: '/onboarding',
    element: (
      <RequireAuth>
        <OnboardingPage />
      </RequireAuth>
    ),
  },
  {
    path: '/',
    element: (
      <RequireOrganization>
        <AppLayout />
      </RequireOrganization>
    ),
    children: [
      {
        element: <SuspenseOutlet />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'analytics', element: <AnalyticsPage /> },
          // «Más» del celular: el menú en cuadrícula (en escritorio redirige al Panel).
          { path: 'mas', element: <MorePage /> },

          // Org-level (sin farmId)
          { path: 'farms', element: <FarmsPage /> },
          {
            path: 'partners',
            element: (
              <RequireRole roles={FINANCE_ROLES}>
                <PartnersPage />
              </RequireRole>
            ),
          },
          { path: 'farms/new', element: <FarmFormPage /> },
          { path: 'supplies', element: <SuppliesPage /> },
          { path: 'nutrition', element: <NutritionPage /> },
          {
            path: 'security',
            element: (
              <RequireRole roles={MANAGEMENT_ROLES}>
                <SecurityPage />
              </RequireRole>
            ),
          },
          {
            path: 'whatsapp-config',
            element: (
              <RequireRole roles={MANAGEMENT_ROLES}>
                <WhatsappConfigPage />
              </RequireRole>
            ),
          },
          {
            // Solo el dueño reparte la dirección del servidor.
            path: 'servidor-qr',
            element: (
              <RequireRole roles={[UserRole.OWNER]}>
                <ServidorQrPage />
              </RequireRole>
            ),
          },
          { path: 'workers', element: <WorkersPage /> },
          { path: 'perfil', element: <ProfilePage /> },
          { path: 'pendientes', element: <PendientesPage /> },
          // Personas se absorbió dentro de Personal (el teléfono de WhatsApp es
          // ahora un campo de la ficha). La ruta se queda redirigiendo porque
          // hay enlaces viejos circulando por WhatsApp.
          { path: 'personas', element: <Navigate to="/workers" replace /> },
          {
            path: 'finance',
            element: (
              <RequireRole roles={FINANCE_ROLES}>
                <FinancePage />
              </RequireRole>
            ),
          },
          {
            path: 'reports',
            element: (
              <RequireRole roles={FINANCE_ROLES}>
                <ReportsPage />
              </RequireRole>
            ),
          },
          {
            path: 'purchases',
            element: (
              <RequireRole roles={FINANCE_ROLES}>
                <PurchasesPage />
              </RequireRole>
            ),
          },
          {
            path: 'receivables',
            element: (
              <RequireRole roles={FINANCE_ROLES}>
                <ReceivablesPage />
              </RequireRole>
            ),
          },
          { path: 'counterparties', element: <CounterpartiesPage /> },
          { path: 'sales', element: <SalesPage /> },
          {
            path: 'compliance',
            element: (
              <RequireRole roles={MANAGEMENT_ROLES}>
                <CompliancePage />
              </RequireRole>
            ),
          },
          { path: 'peritajes', element: <PeritajesPage /> },
          { path: 'peritajes/:peritajeId', element: <PeritajeDetailPage /> },

          // Farm-scoped
          { path: 'farms/:farmId/animals', element: <AnimalsPage /> },
          { path: 'farms/:farmId/animals/new', element: <AnimalFormPage /> },
          { path: 'farms/:farmId/animals/:animalId', element: <AnimalDetailPage /> },
          { path: 'farms/:farmId/animals/:animalId/edit', element: <AnimalFormPage /> },
          { path: 'farms/:farmId/animals/:animalId/timeline', element: <AnimalTimelinePage /> },
          { path: 'farms/:farmId/health', element: <HealthPage /> },
          { path: 'farms/:farmId/weights', element: <WeightsPage /> },
          { path: 'farms/:farmId/milk', element: <MilkProductionPage /> },
          { path: 'farms/:farmId/batches', element: <BatchesPage /> },
          { path: 'farms/:farmId/rfid', element: <RfidDashboardPage /> },
          { path: 'farms/:farmId/rfid/scan', element: <RfidScanPage /> },
          { path: 'farms/:farmId/reproduction', element: <ReproductionPage /> },
          { path: 'farms/:farmId/paddocks', element: <PaddocksPage /> },
          { path: 'farms/:farmId/map', element: <FarmMapPage /> },
          { path: 'farms/:farmId/tasks', element: <TasksPage /> },

          // Cualquier otra dirección cae aquí en vez de dejar el marco vacío.
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
