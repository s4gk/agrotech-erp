import { useParams, Link } from 'react-router-dom';
import { Printer, FileText, CheckCircle2, ArrowLeft, PenLine } from 'lucide-react';
import { usePeritaje, useUpdatePeritaje } from '@/hooks/usePeritajes';
import { useAuthStore } from '@/store/auth.store';
import { SignaturePad } from '@/components/peritajes/SignaturePad';
import { useState, useEffect } from 'react';
import { PageContainer } from '@/components/ui/page';
import { Button } from '@/components/ui/button';
import { LoadingScreen } from '@/components/ui/loading';
import { ImagenProtegida } from '@/lib/archivos';

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Borrador',
  COMPLETED: 'Completado',
  SIGNED: 'Firmado',
  CANCELLED: 'Cancelado',
};

export function PeritajeDetailPage() {
  const { peritajeId } = useParams<{ peritajeId: string }>();
  const { user } = useAuthStore();
  const { data: peritaje, isLoading } = usePeritaje(peritajeId ?? null);
  const updateMutation = useUpdatePeritaje();
  const [signature, setSignature] = useState<string | null>(null);

  useEffect(() => {
    if (peritaje?.signature) setSignature(peritaje.signature);
  }, [peritaje?.signature]);

  if (isLoading) {
    return (
      <LoadingScreen label="Cargando el acta…" />
    );
  }

  if (!peritaje) {
    return (
      <div className="py-20 text-center text-muted-foreground">
        Acta no encontrada.{' '}
        <Link to="/peritajes" className="text-primary hover:underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  function print() {
    window.print();
  }

  async function saveSignature() {
    if (!signature || !peritajeId) return;
    await updateMutation.mutateAsync({
      id: peritajeId,
      signature,
      status: 'SIGNED',
    });
  }

  return (
    <PageContainer>
      {/* Header acciones (no se imprime) */}
      <div className="flex items-center justify-between print:hidden">
        <Link
          to="/peritajes"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al listado
        </Link>
        <div className="flex gap-2">
          <Button onClick={print}>
            <Printer className="h-4 w-4" />
            Imprimir / PDF
          </Button>
        </div>
      </div>

      {/* Documento imprimible */}
      <article className="bg-white border border-gray-200 rounded-xl p-8 print:border-0 print:rounded-none print:p-0">
        {/* Cabecera del dictamen */}
        <header className="border-b-2 border-gray-900 pb-4 mb-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-gray-500 font-semibold">
                Dictamen técnico
              </p>
              <h1 className="text-2xl font-bold text-gray-900 mt-1">
                {peritaje.schema?.name ?? '—'}
              </h1>
              <p className="text-sm text-gray-500 mt-1">{peritaje.schema?.description}</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-gray-500">N° {peritaje.peritajeNumber}</p>
              <p className="text-sm text-gray-500 mt-1">
                {new Date(peritaje.peritajeDate).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
              <span
                className={`inline-block mt-2 text-sm font-medium px-2 py-0.5 rounded-full ${
                  peritaje.status === 'SIGNED'
                    ? 'bg-green-100 text-green-700'
                    : peritaje.status === 'COMPLETED'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-gray-100 text-gray-700'
                }`}
              >
                {STATUS_LABELS[peritaje.status]}
              </span>
            </div>
          </div>
        </header>

        {/* Datos del perito y org */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mb-6">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase">Perito</p>
            <p className="text-gray-900">{peritaje.peritoName}</p>
            {peritaje.peritoTaxId && (
              <p className="text-sm text-gray-500">CC/NIT {peritaje.peritoTaxId}</p>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase">Emitido por</p>
            <p className="text-gray-900">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="text-sm text-gray-500">{user?.email}</p>
          </div>
        </section>

        {/* Secciones con respuestas */}
        {peritaje.schema?.sections.map((section, sIdx) => (
          <section key={sIdx} className="mb-6">
            <h2 className="text-base font-bold text-gray-900 border-b border-gray-300 pb-1 mb-3">
              {section.title}
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              {section.fields.map((field) => {
                const value = peritaje.responses[field.name];
                let display: React.ReactNode = '—';
                if (value !== undefined && value !== null && value !== '') {
                  if (field.type === 'boolean') {
                    display = value ? 'Sí' : 'No';
                  } else if (field.type === 'number') {
                    display = Number(value).toLocaleString('es-CO');
                  } else if (field.type === 'date' && typeof value === 'string') {
                    display = new Date(value).toLocaleDateString('es-CO');
                  } else {
                    display = String(value);
                  }
                }
                return (
                  <div
                    key={field.name}
                    className={field.type === 'textarea' ? 'col-span-2' : ''}
                  >
                    <dt className="text-xs font-medium text-gray-500 uppercase">{field.label}</dt>
                    <dd className="text-gray-900 mt-0.5 whitespace-pre-wrap">{display}</dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}

        {/* Fotos */}
        {peritaje.photos.length > 0 && (
          <section className="mb-6">
            <h2 className="text-base font-bold text-gray-900 border-b border-gray-300 pb-1 mb-3">
              Registro fotográfico ({peritaje.photos.length})
            </h2>
            <div className="grid grid-cols-3 gap-3">
              {peritaje.photos.map((p, i) => (
                <figure key={p.dataUrl} className="break-inside-avoid">
                  <ImagenProtegida
                    src={p.dataUrl}
                    alt={p.caption ?? `Foto ${i + 1}`}
                    className="w-full h-40 object-cover border border-gray-200 rounded-lg"
                  />
                  {p.caption && (
                    <figcaption className="text-sm text-gray-500 mt-1 text-center">
                      {p.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* Notas */}
        {peritaje.notes && (
          <section className="mb-6">
            <h2 className="text-base font-bold text-gray-900 border-b border-gray-300 pb-1 mb-3">
              Observaciones
            </h2>
            <p className="text-sm text-gray-900 whitespace-pre-wrap">{peritaje.notes}</p>
          </section>
        )}

        {/* Firma */}
        <section className="mt-10 pt-6">
          {peritaje.signature ? (
            <div className="max-w-xs">
              <ImagenProtegida
                src={peritaje.signature}
                alt="Firma del perito"
                className="border-b border-gray-900 pb-2 max-h-24"
              />
              <p className="text-xs font-semibold text-gray-900 mt-2 uppercase">
                {peritaje.peritoName}
              </p>
              {peritaje.peritoTaxId && (
                <p className="text-sm text-gray-500">CC/NIT {peritaje.peritoTaxId}</p>
              )}
            </div>
          ) : (
            <div className="max-w-xs print:hidden">
              <SignaturePad
                value={signature}
                onChange={setSignature}
                label="Firma del perito (sin firmar aún)"
              />
              {signature && (
                <Button
                  type="button"
                  size="sm"
                  onClick={saveSignature}
                  disabled={updateMutation.isPending}
                  className="mt-2"
                >
                  <PenLine className="h-3 w-3" />
                  Firmar el acta
                </Button>
              )}
              {/* En impresión, deja un cuadro con línea */}
              <div className="hidden print:block border-b border-gray-900 h-16" />
              <p className="hidden print:block text-xs font-semibold text-gray-900 mt-2 uppercase">
                {peritaje.peritoName}
              </p>
            </div>
          )}
        </section>

        <footer className="mt-10 pt-4 border-t border-gray-200 text-sm text-gray-400 text-center print:fixed print:bottom-4 print:left-0 print:right-0">
          <FileText className="w-3 h-3 inline mr-1" />
          Documento generado por AgriTech ERP el{' '}
          {new Date().toLocaleDateString('es-CO', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          <CheckCircle2 className="w-3 h-3 inline ml-2" /> Trazabilidad: {peritaje.id.slice(0, 13)}…
        </footer>
      </article>
    </PageContainer>
  );
}
