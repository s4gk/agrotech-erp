import { Link, useLocation } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { useActiveFarm, farmHref } from '@/components/layout/FarmSwitcher';
import { PageContainer } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Pantalla para las direcciones que no existen.
 *
 * Antes cualquier dirección equivocada —un enlace viejo de WhatsApp, un dedo
 * en la barra del navegador— dejaba el marco de la aplicación con el centro en
 * blanco, sin decir nada. Aquí al menos se sabe qué pasó y por dónde salir.
 */
export function NotFoundPage() {
  const { pathname } = useLocation();
  const { farmId } = useActiveFarm();

  return (
    <PageContainer>
      <Card className="flex flex-col items-center gap-4 p-10 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Compass className="h-8 w-8" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Esta página no existe</h1>
          <p className="mt-1 text-base text-muted-foreground">
            No encontramos nada en <span className="font-mono text-sm">{pathname}</span>. Puede que
            el enlace esté viejo o que la dirección tenga un error.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link to="/dashboard">
              <Home className="h-5 w-5" />
              Ir al panel
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={farmHref(farmId, 'animals')}>Ver los animales</Link>
          </Button>
        </div>
      </Card>
    </PageContainer>
  );
}
