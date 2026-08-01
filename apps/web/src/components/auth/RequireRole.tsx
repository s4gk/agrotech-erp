import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { PageContainer } from '@/components/ui/page';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';

interface RequireRoleProps {
  /** Roles autorizados para ver el contenido. */
  roles: UserRole[];
  children: React.ReactNode;
}

/**
 * Guard de UI por rol (defensa en profundidad). El backend sigue siendo la
 * fuente de verdad sobre autorización; esto evita mostrar pantallas que el
 * usuario no puede usar y ofrece un 403 amigable en su lugar.
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const role = useAuthStore((s) => s.role);

  if (role != null && roles.includes(role)) {
    return <>{children}</>;
  }

  return (
    <PageContainer>
      <EmptyState
        icon={ShieldAlert}
        title="No tienes acceso a esta sección"
        description="Tu rol no cuenta con permisos para ver este módulo. Si crees que es un error, contacta al administrador de tu organización."
        action={
          <Button asChild variant="secondary">
            <Link to="/dashboard">Volver al inicio</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
