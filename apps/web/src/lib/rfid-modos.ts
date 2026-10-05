import { normalizarEpc } from './rfid-local';
import type { Animal } from '@/types/animal.types';

/**
 * Modo «Inventario» del lector: se elige un potrero o un lote, se pasa el
 * lector por los animales y la pantalla dice quién está, quién falta y quién
 * sobra. Todo con lo descargado: en el potrero no hay señal.
 */

/** Lo mínimo para nombrar un animal en la lista (el hato o los socios de un lote). */
export interface AnimalContable {
  id: string;
  name: string | null;
  officialTag: string | null;
  privateTag: string | null;
  paddock?: { id: string; name: string } | null;
}

export type ObjetivoInventario =
  { tipo: 'potrero'; id: string; nombre: string } | { tipo: 'lote'; id: string; nombre: string };

export interface ResultadoInventario {
  /** Esperados que se leyeron (o se marcaron a mano). */
  presentes: AnimalContable[];
  /** Esperados que no aparecieron. */
  faltantes: AnimalContable[];
  /** Leídos que, según lo descargado, deberían estar en otro lado. */
  sobrantes: AnimalContable[];
  /** Chapetas leídas que no son de ningún animal conocido. */
  desconocidas: string[];
  /** Ids marcados presentes a mano (sin chapeta o que no leyó). */
  manuales: string[];
}

/** Animales que se espera encontrar en el potrero: los activos que el hato ubica ahí. */
export function esperadosDePotrero(hato: Animal[], paddockId: string): AnimalContable[] {
  return hato.filter((a) => a.isActive && a.paddock?.id === paddockId);
}

/**
 * Cruza lo esperado con lo leído.
 *
 * `lecturas` es EPC → animal resuelto (null si la chapeta no es de nadie).
 * Leer dos veces el mismo animal no cuenta doble: el lector en la manga lee
 * la misma oreja tres o cuatro veces seguidas.
 */
export function calcularInventario(
  esperados: AnimalContable[],
  lecturas: ReadonlyMap<string, string | null>,
  manuales: ReadonlySet<string>,
  hato: AnimalContable[],
): ResultadoInventario {
  const esperadoPorId = new Map(esperados.map((a) => [a.id, a]));
  const hatoPorId = new Map(hato.map((a) => [a.id, a]));
  const leidos = new Set<string>();
  const desconocidas = new Set<string>();
  for (const [epc, animalId] of lecturas) {
    if (animalId) leidos.add(animalId);
    else desconocidas.add(normalizarEpc(epc));
  }
  const vistos = new Set([...leidos, ...[...manuales].filter((id) => esperadoPorId.has(id))]);

  const presentes = esperados.filter((a) => vistos.has(a.id));
  const faltantes = esperados.filter((a) => !vistos.has(a.id));
  const sobrantes = [...leidos]
    .filter((id) => !esperadoPorId.has(id))
    .map((id) => hatoPorId.get(id) ?? { id, name: null, officialTag: null, privateTag: null });

  return {
    presentes,
    faltantes,
    sobrantes,
    desconocidas: [...desconocidas],
    manuales: [...manuales].filter((id) => esperadoPorId.has(id)),
  };
}

/** Cuerpo de POST /rfid/inventory-counts (ver CreateInventoryCountDto del API). */
export interface ConteoPayload {
  id: string;
  farmId: string;
  paddockId?: string;
  batchId?: string;
  expectedCount: number;
  presentAnimalIds: string[];
  missingAnimalIds: string[];
  extraAnimalIds: string[];
  manualAnimalIds: string[];
  unknownEpcs: string[];
  startedAt: string;
  finishedAt: string;
}

export function payloadConteo(
  id: string,
  farmId: string,
  objetivo: ObjetivoInventario,
  esperados: number,
  r: ResultadoInventario,
  inicio: Date,
  fin: Date,
): ConteoPayload {
  return {
    id,
    farmId,
    ...(objetivo.tipo === 'potrero' ? { paddockId: objetivo.id } : { batchId: objetivo.id }),
    expectedCount: esperados,
    presentAnimalIds: r.presentes.map((a) => a.id),
    missingAnimalIds: r.faltantes.map((a) => a.id),
    extraAnimalIds: r.sobrantes.map((a) => a.id),
    manualAnimalIds: r.manuales,
    unknownEpcs: r.desconocidas,
    startedAt: inicio.toISOString(),
    finishedAt: fin.toISOString(),
  };
}

/**
 * Peso escrito en la manga: acepta coma o punto («321,5») y descarta lo que
 * no puede ser un bovino. Devuelve null si no sirve.
 */
export function leerPeso(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const kg = Number(t);
  return kg >= 1 && kg <= 2000 ? kg : null;
}
