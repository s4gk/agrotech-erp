import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CloudOff, MapPin, Layers, Tag } from 'lucide-react';
import { usePaddocks } from '@/hooks/usePaddocks';
import { useBatch, useBatches } from '@/hooks/useBatches';
import { useGuardarConteo } from '@/hooks/useRfid';
import { animalTag } from '@/lib/animals';
import { isQueued, nuevoId } from '@/lib/offline-queue';
import {
  calcularInventario,
  esperadosDePotrero,
  payloadConteo,
  type AnimalContable,
  type ObjetivoInventario,
} from '@/lib/rfid-modos';
import { cn } from '@/lib/utils';
import { FilterChips, MCard, MPill, TagBlock } from '@/components/mobile/surfaces';
import type { Animal } from '@/types/animal.types';

/**
 * Modo «Inventario» del lector: se elige el potrero o el lote, cada lectura
 * marca presente y la pantalla lleva la cuenta de faltantes y sobrantes contra
 * lo descargado. Al terminar se puede guardar el conteo (sube con la cola).
 */

/** Estado del conteo: vive en la pantalla del lector, que es quien recibe las lecturas. */
export function useInventario() {
  const [objetivo, setObjetivo] = useState<ObjetivoInventario | null>(null);
  const [lecturas, setLecturas] = useState<Map<string, string | null>>(() => new Map());
  const [manuales, setManuales] = useState<Set<string>>(() => new Set());
  const [inicio, setInicio] = useState<Date | null>(null);

  const registrar = useCallback((epc: string, animalId: string | null) => {
    setInicio((i) => i ?? new Date());
    setLecturas((m) => (m.get(epc) === animalId ? m : new Map(m).set(epc, animalId)));
  }, []);

  const marcarManual = useCallback((id: string) => {
    setInicio((i) => i ?? new Date());
    setManuales((s) => new Set(s).add(id));
  }, []);

  const empezar = useCallback((o: ObjetivoInventario | null) => {
    setObjetivo(o);
    setLecturas(new Map());
    setManuales(new Set());
    setInicio(null);
  }, []);

  return { objetivo, lecturas, manuales, inicio, registrar, marcarManual, empezar };
}

export type Inventario = ReturnType<typeof useInventario>;

type Vista = 'faltan' | 'sobran' | 'sin-dueno' | 'presentes';

export function InventarioRfid({
  farmId,
  hato,
  inv,
}: {
  farmId: string;
  hato: Animal[];
  inv: Inventario;
}) {
  const { objetivo } = inv;
  const lote = useBatch(objetivo?.tipo === 'lote' ? objetivo.id : null);

  const esperados: AnimalContable[] | null = useMemo(() => {
    if (!objetivo) return null;
    if (objetivo.tipo === 'potrero') return esperadosDePotrero(hato, objetivo.id);
    return lote.data ? lote.data.memberships.map((m) => m.animal) : null;
  }, [objetivo, hato, lote.data]);

  if (!objetivo) return <ElegirObjetivo farmId={farmId} hato={hato} onElegir={inv.empezar} />;
  if (!esperados) {
    return (
      <MCard className="md:hidden">
        <p className="text-m-mut">
          {lote.isLoading
            ? 'Cargando el lote…'
            : 'Este lote no está en el teléfono. Descargue la finca con señal (Más → Trabajo sin señal).'}
        </p>
        <button
          type="button"
          onClick={() => inv.empezar(null)}
          className="mt-3 h-11 font-semibold text-m-hoja-ink"
        >
          Elegir otro
        </button>
      </MCard>
    );
  }
  return <Conteo farmId={farmId} hato={hato} inv={inv} objetivo={objetivo} esperados={esperados} />;
}

function ElegirObjetivo({
  farmId,
  hato,
  onElegir,
}: {
  farmId: string;
  hato: Animal[];
  onElegir: (o: ObjetivoInventario) => void;
}) {
  const [tipo, setTipo] = useState<'potrero' | 'lote'>('potrero');
  const potreros = usePaddocks(farmId);
  const lotes = useBatches(farmId);
  const porPotrero = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of hato)
      if (a.isActive && a.paddock) m.set(a.paddock.id, (m.get(a.paddock.id) ?? 0) + 1);
    return m;
  }, [hato]);

  const opciones =
    tipo === 'potrero'
      ? (potreros.data ?? []).map((p) => ({
          id: p.id,
          nombre: p.name,
          n: porPotrero.get(p.id) ?? 0,
        }))
      : (lotes.data ?? [])
          .filter((b) => b.status === 'ACTIVE')
          .map((b) => ({
            id: b.id,
            nombre: b.name ? `${b.code} · ${b.name}` : b.code,
            n: b.headCount,
          }));

  return (
    <div className="flex flex-col gap-2.5 md:hidden" data-testid="modo-inventario">
      <h2 className="mx-1 text-lg font-semibold leading-6">¿Qué va a contar?</h2>
      <FilterChips
        label="Contar un potrero o un lote"
        options={[
          { value: 'potrero', label: 'Potrero' },
          { value: 'lote', label: 'Lote' },
        ]}
        value={tipo}
        onChange={setTipo}
      />
      {opciones.length === 0 ? (
        <p className="rounded-[20px] bg-m-card p-5 text-center text-m-mut">
          {tipo === 'potrero'
            ? 'No hay potreros en el teléfono.'
            : 'No hay lotes activos en el teléfono.'}{' '}
          Descargue la finca con señal.
        </p>
      ) : (
        <div className="rounded-[22px] bg-m-card px-3.5 py-1 text-m-ink shadow-m-card">
          {opciones.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onElegir({ tipo, id: o.id, nombre: o.nombre })}
              className="flex min-h-16 w-full items-center gap-3 border-b border-m-bg py-2 text-left last:border-b-0"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-m-hoja text-m-hoja-ink">
                {tipo === 'potrero' ? (
                  <MapPin className="h-5 w-5" />
                ) : (
                  <Layers className="h-5 w-5" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{o.nombre}</span>
              <span className="shrink-0 text-sm tabular-nums text-m-mut">
                {o.n} animal{o.n === 1 ? '' : 'es'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const nombre = (a: AnimalContable) => a.name ?? animalTag(a);

function Conteo({
  farmId,
  hato,
  inv,
  objetivo,
  esperados,
}: {
  farmId: string;
  hato: Animal[];
  inv: Inventario;
  objetivo: ObjetivoInventario;
  esperados: AnimalContable[];
}) {
  const [vista, setVista] = useState<Vista>('faltan');
  const [terminado, setTerminado] = useState(false);
  const [guardado, setGuardado] = useState<'en-linea' | 'en-cola' | null>(null);
  // Un id por conteo: si se pulsa «Guardar» dos veces, o la cola lo reintenta,
  // el servidor ve el mismo conteo y no lo duplica.
  const [idConteo] = useState(nuevoId);
  const guardar = useGuardarConteo();
  const r = useMemo(
    () => calcularInventario(esperados, inv.lecturas, inv.manuales, hato),
    [esperados, inv.lecturas, inv.manuales, hato],
  );

  const enviar = async () => {
    const payload = payloadConteo(
      idConteo,
      farmId,
      objetivo,
      esperados.length,
      r,
      inv.inicio ?? new Date(),
      new Date(),
    );
    const res = await guardar.mutateAsync({ payload, nombre: objetivo.nombre });
    setGuardado(isQueued(res) ? 'en-cola' : 'en-linea');
  };

  const lista: { a: AnimalContable; sub: string; manual?: boolean }[] =
    vista === 'faltan'
      ? r.faltantes.map((a) => ({ a, sub: animalTag(a), manual: true }))
      : vista === 'sobran'
        ? r.sobrantes.map((a) => ({
            a,
            sub: a.paddock
              ? `Según el hato: potrero ${a.paddock.name}`
              : 'Según el hato: en otro lado',
          }))
        : vista === 'presentes'
          ? r.presentes.map((a) => ({
              a,
              sub: r.manuales.includes(a.id) ? 'Marcado a mano' : animalTag(a),
            }))
          : [];

  return (
    <div className="flex flex-col gap-2.5 md:hidden" data-testid="modo-inventario">
      <MCard className="flex flex-col gap-2" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm text-m-mut">
            {objetivo.tipo === 'potrero' ? 'Potrero' : 'Lote'} {objetivo.nombre}
          </span>
          {!terminado && (
            <button
              type="button"
              onClick={() => inv.empezar(null)}
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-m-hoja-ink"
            >
              Cambiar
            </button>
          )}
        </div>
        <div
          className="text-[40px] font-semibold leading-[44px] tabular-nums"
          data-testid="inventario-cuenta"
        >
          {r.presentes.length}
          <span className="text-2xl text-m-mut"> de {esperados.length}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <MPill tone={r.faltantes.length ? 'danger' : 'ok'}>Faltan {r.faltantes.length}</MPill>
          <MPill tone={r.sobrantes.length ? 'warn' : 'neutral'}>Sobran {r.sobrantes.length}</MPill>
          {r.desconocidas.length > 0 && (
            <MPill tone="warn">Sin dueño {r.desconocidas.length}</MPill>
          )}
        </div>
      </MCard>

      {terminado ? (
        <MCard className="flex flex-col gap-3">
          {guardado ? (
            <p className="flex items-center gap-2 font-semibold text-m-hoja-ink" role="status">
              {guardado === 'en-cola' ? (
                <CloudOff className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              {guardado === 'en-cola'
                ? 'Conteo guardado sin señal: sube al volver la señal.'
                : 'Conteo guardado.'}
            </p>
          ) : (
            <p className="text-m-ink">
              ¿Guardar el conteo? Queda en la finca con quién lo hizo, lo que faltó y lo que sobró.
            </p>
          )}
          {!guardado && (
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={guardar.isPending}
              className="flex h-14 items-center justify-center rounded-full bg-m-lima text-lg font-semibold text-m-lima-ink disabled:opacity-60"
            >
              {guardar.isPending ? 'Guardando…' : 'Guardar conteo'}
            </button>
          )}
          {guardar.isError && (
            <p role="alert" className="text-sm font-medium text-[#b42318]">
              No se pudo guardar el conteo. Inténtelo de nuevo.
            </p>
          )}
          <div className="flex gap-2">
            {!guardado && (
              <button
                type="button"
                onClick={() => setTerminado(false)}
                className="h-12 flex-1 rounded-full bg-m-bg font-semibold text-m-ink"
              >
                Seguir contando
              </button>
            )}
            <button
              type="button"
              onClick={() => inv.empezar(null)}
              className="h-12 flex-1 rounded-full bg-m-bg font-semibold text-m-ink"
            >
              {guardado ? 'Contar otro' : 'Descartar'}
            </button>
          </div>
        </MCard>
      ) : (
        <button
          type="button"
          onClick={() => setTerminado(true)}
          className="h-12 rounded-full bg-m-noche font-semibold text-m-hero"
        >
          Terminar conteo
        </button>
      )}

      <FilterChips
        tabs
        label="Resultado del conteo"
        options={[
          { value: 'faltan', label: 'Faltan', count: r.faltantes.length },
          { value: 'sobran', label: 'Sobran', count: r.sobrantes.length },
          // Solo si hay: casi nunca aparece, y es otra cosa que «sobra» (no
          // es de ningún animal conocido; hay que darlo de alta).
          ...(r.desconocidas.length
            ? [{ value: 'sin-dueno' as const, label: 'Sin dueño', count: r.desconocidas.length }]
            : []),
          { value: 'presentes', label: 'Presentes', count: r.presentes.length },
        ]}
        value={vista}
        onChange={setVista}
      />

      {lista.length === 0 && !(vista === 'sin-dueno' && r.desconocidas.length) ? (
        <p className="rounded-[20px] bg-m-card p-5 text-center text-m-mut">
          {vista === 'faltan'
            ? 'No falta ninguno.'
            : vista === 'sobran'
              ? 'No sobra ninguno.'
              : 'Aún no se ha leído ninguno.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Animales">
          {lista.map(({ a, sub, manual }) => (
            <li
              key={a.id}
              className={cn(
                'flex items-center gap-3 rounded-[20px] p-3 shadow-m-chip',
                vista === 'sobran' ? 'bg-[#fdf1d6] text-[#3d2a00]' : 'bg-m-card text-m-ink',
              )}
            >
              <TagBlock lima={vista === 'presentes'}>{animalTag(a).slice(-6)}</TagBlock>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{nombre(a)}</span>
                <span className="block truncate text-sm opacity-80">{sub}</span>
              </span>
              {manual && !terminado && (
                <button
                  type="button"
                  onClick={() => inv.marcarManual(a.id)}
                  aria-label={`Marcar presente ${nombre(a)}`}
                  className="flex h-11 shrink-0 items-center rounded-full bg-m-hoja px-3.5 text-sm font-semibold text-m-hoja-ink"
                >
                  Está
                </button>
              )}
            </li>
          ))}
          {vista === 'sin-dueno' &&
            r.desconocidas.map((epc) => (
              <li
                key={epc}
                className="flex items-center gap-3 rounded-[20px] bg-[#fdf1d6] p-3 text-[#3d2a00] shadow-m-chip"
              >
                <span className="flex h-11 w-14 shrink-0 items-center justify-center rounded-[14px] bg-[#fbe3ad] text-[#8a5a00]">
                  <Tag className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Chapeta sin dueño</span>
                  <span className="block truncate text-sm tabular-nums opacity-80">{epc}</span>
                </span>
                <Link
                  to={`/farms/${farmId}/animals/new`}
                  className="flex h-11 shrink-0 items-center rounded-full bg-m-noche px-3.5 text-sm font-semibold text-m-hero"
                >
                  Dar de alta
                </Link>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
