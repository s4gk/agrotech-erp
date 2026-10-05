import { useMemo } from 'react';
import { AlertTriangle, Copy, Printer, QrCode } from 'lucide-react';
import { encode } from 'uqr';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { API_BASE } from '@/lib/api-client';
import { avisosDireccion, contenidoQrServidor, direccionDeEsteServidor } from '@/lib/servidor';

/**
 * «App del celular» (Ajustes, solo el dueño): el QR con la dirección de este
 * servidor. Quien instala la app lo escanea en «¿A qué finca te conectas?»
 * (/servidor) y queda conectado sin escribir una dirección larga en el campo.
 *
 * El QR se genera aquí mismo (uqr, sin servicios externos): la dirección del
 * servidor no sale del navegador.
 */
export function ServidorQrPage() {
  const base = direccionDeEsteServidor(API_BASE, window.location.origin);
  const contenido = contenidoQrServidor(base);
  const avisos = avisosDireccion(base);

  // Corrección M: aguanta un reflejo o una arruga en el papel impreso sin
  // volver el QR tan denso que la foto de un celular viejo no lo lea.
  const qr = useMemo(() => encode(contenido, { ecc: 'M', border: 4 }), [contenido]);
  const ruta = useMemo(() => {
    let d = '';
    qr.data.forEach((fila, y) =>
      fila.forEach((negro, x) => {
        if (negro) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return d;
  }, [qr]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(base);
      toast.ok('Dirección copiada');
    } catch {
      toast.error('No se pudo copiar; selecciónala a mano.');
    }
  }

  return (
    <PageContainer className="max-w-2xl">
      <PageHeader
        icon={QrCode}
        title="App del celular"
        description="Para conectar la app AgriTech de un trabajador a este servidor."
      />

      <Card className="flex flex-col items-center gap-4 p-6">
        <svg
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          role="img"
          aria-label={`Código QR con la dirección ${base}`}
          data-testid="qr-servidor"
          className="h-auto w-full max-w-[18rem] rounded-lg"
          shapeRendering="crispEdges"
        >
          {/* Fondo blanco fijo, también en modo oscuro: un QR invertido no lo
              lee la mitad de las cámaras. */}
          <rect width={qr.size} height={qr.size} fill="#fff" />
          <path d={ruta} fill="#000" />
        </svg>
        <code className="break-all rounded-md bg-muted px-3 py-1.5 text-center text-sm" data-testid="direccion-servidor">
          {base}
        </code>
        <div className="flex flex-wrap justify-center gap-2 print:hidden">
          <Button variant="outline" onClick={copiar}>
            <Copy className="mr-2 h-4 w-4" /> Copiar dirección
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Imprimir
          </Button>
        </div>
      </Card>

      {avisos.length > 0 && (
        <Card className="flex gap-3 border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <ul className="m-0 list-none space-y-1 p-0 text-sm">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="mb-2 text-base font-semibold">Cómo se usa</h2>
        <ol className="m-0 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>En el celular, instala AgriTech y ábrela.</li>
          <li>
            En «¿A qué finca te conectas?» toca <strong>Escanear QR</strong> y tómale la foto a este código (en
            pantalla o impreso).
          </li>
          <li>Entra con el correo y la contraseña de esa persona.</li>
        </ol>
      </Card>
    </PageContainer>
  );
}
