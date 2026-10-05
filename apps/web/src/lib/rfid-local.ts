import { onlyDigits, tagMatchesEpc } from './animals';
import type { Animal } from '@/types/animal.types';

/**
 * Resolución del lector RFID EN EL TELÉFONO.
 *
 * En la manga o el brete no hay señal, y ahí es justo donde pasan cien
 * animales por el lector. Preguntarle al servidor por cada uno no sirve: la
 * respuesta tiene que salir del teléfono. Hay dos fuentes, las dos descargadas
 * con la finca (ver «Descargar finca»):
 *  1. el índice de chapetas electrónicas (EPC → animal) del servidor;
 *  2. las chapetas escritas del hato (officialTag/privateTag), que muchas
 *     veces son un trozo del mismo número.
 * Lo que no aparece en ninguna se encola como lectura pendiente y se ofrece
 * darlo de alta (ver useRfidResolver).
 */

export interface TagIndexEntry {
  epc: string;
  animalId: string;
}

/**
 * EPC canónico: solo dígitos y, si viene más largo, los últimos 15 (mismo
 * criterio que `normalizeEpc` del API: algunos lectores anteponen ceros o un
 * código de aplicación).
 */
export function normalizarEpc(raw: string): string {
  const d = onlyDigits(raw);
  return d.length > 15 ? d.slice(-15) : d;
}

/** Con menos dígitos que esto, dos animales distintos empatarían. */
const MIN_DIGITOS = 8;

export function resolverEpcLocal(
  raw: string,
  herd: Animal[],
  index: TagIndexEntry[],
): Animal | null {
  const epc = normalizarEpc(raw);
  if (epc.length < MIN_DIGITOS) return null;
  const activos = herd.filter((a) => a.isActive);
  const porId = new Map(activos.map((a) => [a.id, a]));

  // 1. Índice de chapetas electrónicas: exacto primero, luego por el final
  //    (lectores que entregan solo la identidad nacional, sin el país).
  const exacta = index.find((t) => t.epc === epc);
  const porFinal = exacta ?? index.find((t) => t.epc.endsWith(epc) || epc.endsWith(t.epc));
  const desdeIndice = porFinal ? porId.get(porFinal.animalId) : undefined;
  if (desdeIndice) return desdeIndice;

  // 2. Chapetas escritas del hato. Si dos animales coinciden, no se adivina.
  const candidatos = activos.filter((a) => tagMatchesEpc(a, epc));
  return candidatos.length === 1 ? candidatos[0]! : null;
}
