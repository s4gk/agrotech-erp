import * as React from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GLOSARIO, type ClaveGlosario, type TerminoGlosario } from '@/lib/glosario';

/* ─────────────────────────────────────────────────────────────────────────────
   Ayuda en sitio: el signo de interrogación.

   Por qué no `Tooltip` (el de Radix que ya está en components/ui): ese abre al
   pasar el ratón por encima. En el celular no hay ratón, así que la mitad de la
   aplicación tenía explicaciones que en el corral no existen. Aquí se abre al
   TOCAR, y se queda abierto hasta que se toca fuera o se pulsa Escape.

   Por qué se dibuja en un portal con posición fija y no dentro de la tarjeta:
   varias tarjetas del Panel llevan `overflow-hidden` para redondear la rejilla
   de celdas. Una burbuja posicionada dentro de ellas se corta por la mitad. El
   portal la saca del árbol visual y la coloca contra la ventana.
   ────────────────────────────────────────────────────────────────────────── */

const ANCHO = 288; // 18rem: cabe en 360 px con margen y no obliga a leer renglones largos
const MARGEN = 12;

interface Posicion {
  top: number;
  left: number;
  arriba: boolean;
}

type HelpTipProps = {
  /** Alineación de la burbuja respecto del botón. */
  className?: string;
} & (
  | { term: ClaveGlosario; titulo?: never; texto?: never; pista?: never }
  | { term?: never; titulo: string; texto: string; pista?: string }
);

export function HelpTip({ term, titulo, texto, pista, className }: HelpTipProps) {
  const contenido: TerminoGlosario = term
    ? GLOSARIO[term]
    : { titulo: titulo!, texto: texto!, ...(pista ? { pista } : {}) };

  const [abierto, setAbierto] = React.useState(false);
  const [pos, setPos] = React.useState<Posicion | null>(null);
  const botonRef = React.useRef<HTMLButtonElement>(null);
  const burbujaRef = React.useRef<HTMLDivElement>(null);

  const colocar = React.useCallback(() => {
    const b = botonRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const ancho = Math.min(ANCHO, window.innerWidth - MARGEN * 2);
    // Centrada sobre el botón, pero sin salirse por ningún lado de la ventana.
    const left = Math.min(
      Math.max(MARGEN, r.left + r.width / 2 - ancho / 2),
      window.innerWidth - ancho - MARGEN,
    );
    // Debajo salvo que no quepa: en la última fila de una tabla larga la
    // burbuja quedaría fuera de la pantalla y habría que adivinar dónde está.
    const arriba = r.bottom + 180 > window.innerHeight && r.top > 180;
    setPos({ top: arriba ? r.top - 6 : r.bottom + 6, left, arriba });
  }, []);

  React.useLayoutEffect(() => {
    if (!abierto) return;
    colocar();
  }, [abierto, colocar]);

  React.useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (botonRef.current?.contains(t) || burbujaRef.current?.contains(t)) return;
      setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        botonRef.current?.focus();
      }
    };
    // Al desplazarse se cierra en vez de perseguir el botón: es más barato y
    // no deja la burbuja flotando sobre un dato que ya no es el suyo.
    const cerrar = () => setAbierto(false);
    document.addEventListener('pointerdown', fuera, true);
    document.addEventListener('keydown', tecla);
    window.addEventListener('scroll', cerrar, true);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', fuera, true);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('scroll', cerrar, true);
      window.removeEventListener('resize', cerrar);
    };
  }, [abierto]);

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-label={`Qué quiere decir ${contenido.titulo}`}
        // -my-2 devuelve el alto que se le dio al área táctil: el botón mide
        // 36 px para el dedo pero no engorda la línea del rótulo.
        className={cn(
          'inline-flex h-9 w-9 -my-2 shrink-0 items-center justify-center rounded-full align-middle',
          'text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          abierto && 'bg-muted text-foreground',
          className,
        )}
      >
        <HelpCircle className="h-4 w-4" />
      </button>

      {abierto &&
        pos &&
        createPortal(
          <div
            ref={burbujaRef}
            role="dialog"
            aria-label={contenido.titulo}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: Math.min(ANCHO, window.innerWidth - MARGEN * 2),
              ...(pos.arriba ? { transform: 'translateY(-100%)' } : {}),
            }}
            className="z-[70] rounded-xl border border-border bg-card p-4 text-left shadow-lg"
          >
            <p className="text-sm font-bold text-foreground">{contenido.titulo}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{contenido.texto}</p>
            {contenido.pista && (
              <p className="mt-2 border-t border-border pt-2 text-sm leading-relaxed text-muted-foreground">
                {contenido.pista}
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   Glosario de pantalla.

   El signo de interrogación resuelve la duda de quien ya sabe dónde mirar. El
   glosario resuelve la de quien abre la pantalla por primera vez y no sabe ni
   qué preguntar. Va plegado al final de la página: quien no lo necesita no lo
   ve, y no se lleva por delante el sitio de un dato.
   ────────────────────────────────────────────────────────────────────────── */

export function Glosario({
  claves,
  titulo = 'Qué quiere decir cada palabra',
  className,
}: {
  claves: ClaveGlosario[];
  titulo?: string;
  className?: string;
}) {
  const [abierto, setAbierto] = React.useState(false);

  return (
    <div className={cn('rounded-xl border border-border bg-card shadow-sm', className)}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        className="flex w-full items-center gap-2.5 rounded-xl px-5 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <HelpCircle className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="flex-1 text-sm font-bold text-foreground">{titulo}</span>
        <ChevronDown
          className={cn(
            'h-5 w-5 shrink-0 text-muted-foreground transition-transform',
            abierto && 'rotate-180',
          )}
        />
      </button>

      {abierto && (
        <dl className="divide-y divide-border border-t border-border">
          {claves.map((clave) => {
            const t = GLOSARIO[clave];
            return (
              <div key={clave} className="px-5 py-3.5">
                <dt className="text-sm font-bold text-foreground">{t.titulo}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {t.texto}
                  {'pista' in t && t.pista && (
                    <span className="mt-1 block text-muted-foreground/80">{t.pista}</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
