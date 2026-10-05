import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { del } from 'idb-keyval';
import { Camera, Server } from 'lucide-react';
import jsQR from 'jsqr';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { API_BASE } from '@/lib/api-client';
import {
  codigoDisponible,
  esAppNativa,
  guardarServidor,
  interpretarServidor,
  servidorGuardado,
  verificarServidor,
} from '@/lib/servidor';

/**
 * «¿A qué finca te conectas?» — la primera pantalla de la app instalada.
 *
 * La app de las tiendas es una sola para todos los clientes, y cada cliente
 * tiene su servidor. Quien instala la app en la finca escanea el QR que le da
 * el administrador (o escribe el código o la dirección) y listo: queda guardado
 * en el teléfono. Antes de guardar se comprueba que la dirección responde y es
 * de AgriTech, para que un error de copia no termine en un «error del
 * servidor» incomprensible en la pantalla de entrar.
 */
export function ServidorPage() {
  const [valor, setValor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [probando, setProbando] = useState(false);
  const [leyendoQr, setLeyendoQr] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const actual = servidorGuardado();

  async function conectar(entrada: string) {
    setError(null);
    const r = interpretarServidor(entrada);
    if (!r.ok) {
      setError(r.motivo);
      return;
    }
    setProbando(true);
    try {
      const v = await verificarServidor(r.base);
      if (!v.ok) {
        setError(v.motivo);
        return;
      }
      // Lo descargado del servidor anterior no sirve en este: se borra. La
      // cola NO: cada entrada lleva su cuenta y no sube con otra.
      try {
        await del(PERSIST_CACHE_KEY);
      } catch {
        /* noop */
      }
      guardarServidor(r.base);
    } finally {
      setProbando(false);
    }
  }

  /**
   * QR desde una foto: funciona igual en Android, iPhone y el navegador, sin
   * plugin de cámara (el selector de archivos con `capture` abre la cámara).
   */
  async function leerQr(file: File) {
    setLeyendoQr(true);
    setError(null);
    try {
      const texto = await decodificarQr(file);
      if (!texto) {
        setError('No se encontró un QR en la foto. Acércate y que salga entero y enfocado.');
        return;
      }
      setValor(texto);
      await conectar(texto);
    } finally {
      setLeyendoQr(false);
      if (archivo.current) archivo.current.value = '';
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Server className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-bold text-foreground">¿A qué finca te conectas?</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Escanea el QR que te dio el administrador
            {codigoDisponible() ? ', o escribe el código de la finca' : ''} o la dirección del servidor.
          </p>
        </div>

        <input
          ref={archivo}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void leerQr(f);
          }}
        />
        <Button
          type="button"
          className="w-full"
          onClick={() => archivo.current?.click()}
          disabled={leyendoQr || probando}
        >
          <Camera className="h-5 w-5" />
          {leyendoQr ? 'Leyendo el QR…' : 'Escanear QR'}
        </Button>

        <div className="my-5 flex items-center gap-3 text-sm text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> o escribe <span className="h-px flex-1 bg-border" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void conectar(valor);
          }}
          className="space-y-3"
        >
          <Field label={codigoDisponible() ? 'Código de la finca o dirección' : 'Dirección del servidor'}>
            <Input
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder={codigoDisponible() ? 'la-esperanza' : 'finca.ejemplo.co'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              inputMode="url"
            />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
          <Button type="submit" variant="outline" className="w-full" disabled={probando || !valor.trim()}>
            {probando ? 'Comprobando…' : 'Conectar'}
          </Button>
        </form>

        {actual && (
          <div className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">
            <p>
              Ahora: <span className="break-all font-mono">{actual}</span>
            </p>
            <div className="mt-2 flex gap-3">
              <Link to="/login" className="font-medium text-primary underline-offset-2 hover:underline">
                Seguir con este
              </Link>
              {!esAppNativa() && (
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => guardarServidor(null)}
                >
                  Volver al de fábrica
                </button>
              )}
            </div>
          </div>
        )}
        {!actual && !API_BASE.startsWith('/') && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            <Link to="/login" className="text-primary underline-offset-2 hover:underline">
              Seguir con el servidor de fábrica
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

async function decodificarQr(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;

  // Primero el lector nativo del navegador si existe (Chrome/Android): más rápido.
  const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (b: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (Detector) {
    try {
      const hallados = await new Detector({ formats: ['qr_code'] }).detect(bitmap);
      if (hallados[0]?.rawValue) return hallados[0].rawValue;
    } catch {
      /* se sigue con jsQR */
    }
  }

  // jsQR sobre la foto reducida: una foto de 12 MP no hace falta entera y en
  // un teléfono modesto tardaría segundos.
  const escala = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * escala);
  const h = Math.round(bitmap.height * escala);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, w, h);
  const datos = ctx.getImageData(0, 0, w, h);
  return jsQR(datos.data, w, h)?.data ?? null;
}
