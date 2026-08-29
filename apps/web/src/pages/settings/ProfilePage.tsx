import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import { LogOut, MapPin, MessageCircle, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { useTheme } from '@/components/theme/ThemeProvider';
import { apiClient } from '@/lib/api-client';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { QUEUE_KEY } from '@/lib/offline-queue';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';

/** Cómo se llama cada rol fuera del código. */
const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.OWNER]: 'Dueño',
  [UserRole.VETERINARIAN]: 'Veterinario',
  [UserRole.FOREMAN]: 'Mayordomo',
  [UserRole.WORKER]: 'Trabajador',
  [UserRole.ACCOUNTANT]: 'Contador',
  [UserRole.READ_ONLY]: 'Solo consulta',
};

const COUNTRY_LABELS: Record<string, string> = {
  CO: 'Colombia',
  EC: 'Ecuador',
  PE: 'Perú',
  MX: 'México',
};

/**
 * Perfil.
 *
 * Existía el ítem "Perfil" en el menú de la cuenta y llevaba al Panel: se
 * hacía clic esperando ver quién eres y aparecía otra pantalla. Aquí está lo
 * que se venía a mirar (quién soy, con qué permisos, en qué finca) y la puerta
 * de salida.
 */
export function ProfilePage() {
  const { user, role, currentCountry, clearAuth } = useAuthStore();
  const { farm } = useActiveFarm();
  const { theme, toggle: toggleTheme } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Sin nombre';
  const initials =
    [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  async function handleLogout() {
    const ok = await confirm({
      title: 'Cerrar sesión',
      description: 'Se cerrará la sesión en este dispositivo. Los datos guardados sin enviar se pierden.',
      confirmLabel: 'Cerrar sesión',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearAuth();
      try {
        queryClient.clear();
      } catch {
        /* noop */
      }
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
    <PageContainer>
      <PageHeader icon={User} title="Perfil" description="Tu cuenta en la aplicación." />

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold text-foreground">{fullName}</p>
          <p className="truncate text-base text-muted-foreground">{user?.email}</p>
        </div>
      </Card>

      <Card className="divide-y divide-border">
        <Row label="Permisos" value={role ? ROLE_LABELS[role] : '—'} />
        <Row label="País" value={currentCountry ? COUNTRY_LABELS[currentCountry] ?? currentCountry : '—'} />
        <Row label="Finca activa" value={farm?.name ?? 'Sin elegir'} />
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={toggleTheme}>
          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </Button>
        <Button asChild variant="outline">
          <Link to="/farms">
            <MapPin className="h-5 w-5" />
            Cambiar de finca
          </Link>
        </Button>
        {role === UserRole.OWNER && (
          <>
            <Button asChild variant="outline">
              <Link to="/security">
                <ShieldCheck className="h-5 w-5" />
                Seguridad
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/whatsapp-config">
                <MessageCircle className="h-5 w-5" />
                WhatsApp
              </Link>
            </Button>
          </>
        )}
        <Button variant="destructive" onClick={handleLogout}>
          <LogOut className="h-5 w-5" />
          Cerrar sesión
        </Button>
      </div>
    </PageContainer>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="text-base text-muted-foreground">{label}</span>
      <span className="truncate text-base font-semibold text-foreground">{value}</span>
    </div>
  );
}
