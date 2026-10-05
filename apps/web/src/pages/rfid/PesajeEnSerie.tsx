import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudOff, Radio, Scale, Tag } from 'lucide-react';
import { detectorDeRafaga } from '@/hooks/useHidScanner';
import { useRegisterWeight } from '@/hooks/useWeights';
import { animalTag, animalWeightKg } from '@/lib/animals';
import { todayLocalISO } from '@/lib/dates';
import { leerPeso } from '@/lib/rfid-modos';
import { formatNumber } from '@/lib/utils';
import { MCard, MPill, TagBlock } from '@/components/mobile/surfaces';
import type { Animal } from '@/types/animal.types';

/**
 * Modo «Pesaje» del lector, pensado para la manga con guantes: cada lectura
 * abre un campo de peso enorme para ese animal; Enter guarda (con la cola si
 * no hay señal) y la pantalla queda lista para la siguiente oreja.
 */

export interface LecturaPesaje {
  /** Distinto en cada lectura: leer el mismo animal otra vez reabre el campo. */
  clave: string;
  epc: string;
  animal: Animal | null;
}

interface Pesado {
  clave: string;
  etiqueta: string;
  kg: number;
  sinSenal: boolean;
}

export function PesajeEnSerie({
  farmId,
  lectura,
  onLectura,
  onListo,
}: {
  farmId: string;
  lectura: LecturaPesaje | null;
  /** El lector escribió una chapeta DENTRO del campo de peso. */
  onLectura: (epc: string) => void;
  /** Guardado: se suelta el animal y se espera la siguiente lectura. */
  onListo: () => void;
}) {
  const registrar = useRegisterWeight();
  const [peso, setPeso] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pesados, setPesados] = useState<Pesado[]>([]);
  const detector = useRef(detectorDeRafaga());
  const campo = useRef<HTMLInputElement>(null);

  // Cada lectura nueva empieza con el campo vacío y el foco puesto: con
  // guantes no se toca la pantalla entre animal y animal.
  useEffect(() => {
    setPeso('');
    setError(null);
    if (lectura?.animal) campo.current?.focus();
  }, [lectura?.clave, lectura?.animal]);

  const animal = lectura?.animal ?? null;

  const guardar = async () => {
    if (!animal) return;
    const kg = leerPeso(peso);
    if (kg == null) {
      setError('Escriba un peso entre 1 y 2000 kg');
      return;
    }
    try {
      const r = await registrar.mutateAsync({
        animalId: animal.id,
        weightKg: kg,
        weightDate: todayLocalISO(),
      });
      setPesados((l) => [
        {
          clave: lectura!.clave,
          etiqueta: animal.name ? `${animal.name} · ${animalTag(animal)}` : animalTag(animal),
          kg,
          sinSenal: 'queued' in r,
        },
        ...l,
      ]);
      onListo();
    } catch {
      setError('No se pudo guardar este peso. Inténtelo de nuevo.');
    }
  };

  const tecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const epc = detector.current.tecla(e.key, Date.now());
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // El lector es un teclado: con el foco aquí, la siguiente chapeta se
    // escribe en el peso. Si fue una ráfaga del lector, es otro animal.
    if (epc) onLectura(epc);
    else void guardar();
  };

  const previo = animal ? animalWeightKg(animal) : null;

  return (
    <div className="flex flex-col gap-2.5 md:hidden" data-testid="modo-pesaje">
      {!lectura ? (
        <MCard className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-m-hoja text-m-hoja-ink">
            <Radio className="h-5 w-5" />
          </span>
          <span className="text-m-ink">
            {pesados.length
              ? 'Listo para el siguiente animal.'
              : 'Lea la chapeta del primer animal.'}
            <span className="block text-sm text-m-mut">El peso se escribe y Enter guarda.</span>
          </span>
        </MCard>
      ) : !animal ? (
        <div className="flex items-center gap-3 rounded-[20px] bg-[#fdf1d6] p-3 text-[#3d2a00] shadow-m-chip">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#fbe3ad] text-[#8a5a00]">
            <Tag className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Chapeta sin dueño</span>
            <span className="block truncate text-sm tabular-nums opacity-80">{lectura.epc}</span>
          </span>
          <Link
            to={`/farms/${farmId}/animals/new`}
            className="flex h-11 shrink-0 items-center rounded-full bg-m-noche px-3.5 text-sm font-semibold text-m-hero"
          >
            Dar de alta
          </Link>
        </div>
      ) : (
        <MCard className="flex flex-col gap-3" aria-label={`Peso de ${animalTag(animal)}`}>
          <div className="flex items-center gap-3">
            <TagBlock lima>{animalTag(animal)}</TagBlock>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-semibold">
                {animal.name ?? animalTag(animal)}
              </span>
              <span className="block truncate text-sm text-m-mut">
                {previo != null ? `Último peso ${formatNumber(previo, 1)} kg` : 'Sin peso anterior'}
              </span>
            </span>
          </div>
          <label className="flex flex-col gap-1">
            <span className="px-1 text-sm font-medium text-m-mut">Peso (kg)</span>
            <input
              ref={campo}
              // Texto y no number: el número del navegador se come la coma
              // decimal y deja el campo vacío.
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              aria-label="Peso en kilos"
              value={peso}
              onChange={(e) => {
                setPeso(e.target.value);
                setError(null);
              }}
              onKeyDown={tecla}
              placeholder="0"
              className="h-20 w-full min-w-0 rounded-[18px] border-0 bg-m-bg px-4 text-center text-[44px] font-semibold tabular-nums text-m-ink outline-none focus:ring-4 focus:ring-m-lima"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm font-medium text-[#b42318]">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={registrar.isPending}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-m-lima text-lg font-semibold text-m-lima-ink disabled:opacity-60"
          >
            <Scale className="h-5 w-5" />
            {registrar.isPending ? 'Guardando…' : 'Guardar peso'}
          </button>
        </MCard>
      )}

      <h2 className="mx-1 mb-0.5 mt-2 text-lg font-semibold leading-6">
        Pesados en esta tanda{pesados.length ? ` · ${pesados.length}` : ''}
      </h2>
      {pesados.length === 0 ? (
        <p className="rounded-[20px] bg-m-card p-5 text-center text-m-mut">
          Aún no hay pesos en esta tanda.
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Pesados en esta tanda">
          {pesados.map((p) => (
            <li
              key={p.clave}
              className="flex items-center gap-3 rounded-[20px] bg-m-card p-3 text-m-ink shadow-m-chip"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{p.etiqueta}</span>
              {p.sinSenal && (
                <MPill tone="warn">
                  <CloudOff className="h-3.5 w-3.5" />
                  Por subir
                </MPill>
              )}
              <span className="shrink-0 text-lg font-semibold tabular-nums">
                {formatNumber(p.kg, 1)} kg
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
