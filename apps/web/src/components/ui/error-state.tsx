import { AlertTriangle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';

interface ErrorStateProps {
  /** Título del error. */
  title?: React.ReactNode;
  /** Descripción opcional. */
  description?: React.ReactNode;
  /** Callback de reintento (normalmente `refetch` de react-query). */
  onRetry?: () => void;
  className?: string;
}

/**
 * Estado de error consistente para listados cuya query falló (p.ej. API caída).
 * Reutiliza EmptyState para mantener la coherencia visual y ofrece un botón de
 * reintentar.
 */
export function ErrorState({ title, description, onRetry, className }: ErrorStateProps) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title={title ?? 'No se pudieron cargar los datos'}
      description={
        description ?? 'Hubo un problema al contactar el servidor. Revisa tu conexión e intenta de nuevo.'
      }
      action={
        onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        ) : undefined
      }
      {...(className ? { className } : {})}
    />
  );
}
