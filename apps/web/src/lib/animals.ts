import type { Animal } from '@/types/animal.types';
import { parseLocalDate } from './dates';

/**
 * Lo que toda pantalla necesita saber de un animal y estaba copiado seis veces:
 * cómo se llama, qué edad tiene, cuánto pesa y si está en retiro.
 *
 * Vive aquí y no en cada página porque el ganadero no acepta que la ficha diga
 * "2 años" y la lista diga "25 meses" del mismo animal.
 */

// ─── Nombre ──────────────────────────────────────────────────────────────────

/** Chapeta para columnas y tablas. Sin nombre de respaldo: la chapeta manda. */
export function animalTag(a: Pick<Animal, 'officialTag' | 'privateTag'>): string {
  return a.officialTag ?? a.privateTag ?? '(sin chapeta)';
}

/** Cómo se le llama en un botón o un renglón: chapeta y, si no hay, el nombre. */
export function animalLabel(a: Pick<Animal, 'officialTag' | 'privateTag' | 'name'>): string {
  return a.officialTag ?? a.privateTag ?? a.name ?? 'Sin chapeta';
}

// ─── Números que vienen como texto ───────────────────────────────────────────

/** Prisma manda los Decimal como string. Esto los vuelve número o null. */
export function toNumber(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Peso actual en kilos, ya normalizado. */
export function animalWeightKg(a: Pick<Animal, 'currentWeightKg'>): number | null {
  return toNumber(a.currentWeightKg);
}

/** Ganancia media diaria en kg/día, ya normalizada. */
export function animalGmd(a: Pick<Animal, 'dailyWeightGainKg'>): number | null {
  return toNumber(a.dailyWeightGainKg);
}

// ─── Edad ────────────────────────────────────────────────────────────────────

export function ageInDays(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const d = parseLocalDate(birthDate).getTime();
  if (Number.isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d) / 86_400_000));
}

/**
 * Meses cumplidos de calendario. Es la unidad en la que se habla del ganado
 * joven ("los terneros de menos de ocho meses"), y se cuentan en el calendario,
 * no dividiendo días entre 30,44: un ternero nacido el 15 de enero cumple un
 * mes el 15 de febrero, no el 16.
 */
export function ageInMonths(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const b = parseLocalDate(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  const hoy = new Date();
  let meses = (hoy.getFullYear() - b.getFullYear()) * 12 + (hoy.getMonth() - b.getMonth());
  if (hoy.getDate() < b.getDate()) meses--;
  return Math.max(0, meses);
}

/**
 * Edad en palabras de finca: días hasta el mes, meses hasta los dos años,
 * y de ahí en adelante "4 a 3 m", que es como se dice en el corral.
 */
export function formatAge(birthDate: string | null | undefined): string {
  const days = ageInDays(birthDate);
  if (days == null) return '—';
  if (days < 31) return `${days} día${days === 1 ? '' : 's'}`;
  const months = ageInMonths(birthDate)!;
  if (months < 24) return `${months} mes${months === 1 ? '' : 'es'}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0 ? `${years} años` : `${years} a ${rest} m`;
}

// ─── Orden por número de chapeta ─────────────────────────────────────────────

export function onlyDigits(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '');
}

/**
 * Ordena por chapeta como la lee una persona: la 9 antes que la 10, y las que
 * no tienen número al final de la lista. Ordenar como texto ponía la 100 entre
 * la 10 y la 11, que es justo lo que hace perder el renglón en el ordeño.
 */
export function compareByTag(
  a: Pick<Animal, 'officialTag' | 'privateTag' | 'name'>,
  b: Pick<Animal, 'officialTag' | 'privateTag' | 'name'>,
): number {
  const ta = animalTag(a as Animal);
  const tb = animalTag(b as Animal);
  const na = onlyDigits(ta);
  const nb = onlyDigits(tb);
  if (na && nb && na !== nb) return Number(na) - Number(nb) || ta.localeCompare(tb, 'es');
  if (na && !nb) return -1;
  if (!na && nb) return 1;
  return ta.localeCompare(tb, 'es');
}

// ─── Chapeta electrónica ─────────────────────────────────────────────────────

const MIN_TAG_DIGITS = 8;

/**
 * ¿Esta lectura del lector corresponde a este animal?
 *
 * El EPC son 15 dígitos ISO y la chapeta escrita en el lomo suele ser un trozo
 * de ese número (o al revés). Comparamos por el final y exigimos al menos 8
 * dígitos en común: con menos, dos animales distintos empatarían.
 */
export function tagMatchesEpc(a: Pick<Animal, 'officialTag' | 'privateTag'>, epc: string): boolean {
  const e = onlyDigits(epc);
  if (e.length < MIN_TAG_DIGITS) return false;
  return [a.officialTag, a.privateTag].some((tag) => {
    const t = onlyDigits(tag);
    return t.length >= MIN_TAG_DIGITS && (t.endsWith(e) || e.endsWith(t));
  });
}

// ─── Retiros (carencias) ─────────────────────────────────────────────────────

export type WithholdKind = 'milk' | 'meat';

export interface ActiveWithhold {
  kind: WithholdKind;
  /** Fin del retiro. Hasta ese día inclusive no se puede entregar. */
  until: Date;
  /** Días que faltan; 0 = termina hoy. */
  daysLeft: number;
}

function withholdOf(raw: string | null | undefined, kind: WithholdKind): ActiveWithhold | null {
  if (!raw) return null;
  const until = parseLocalDate(raw);
  if (Number.isNaN(until.getTime())) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const fin = new Date(until);
  fin.setHours(0, 0, 0, 0);
  if (fin < hoy) return null;
  return { kind, until, daysLeft: Math.round((fin.getTime() - hoy.getTime()) / 86_400_000) };
}

/** Retiro de leche vigente, o null. Es lo que pinta la franja roja en el ordeño. */
export function milkWithhold(a: Pick<Animal, 'milkWithholdUntil'>): ActiveWithhold | null {
  return withholdOf(a.milkWithholdUntil, 'milk');
}

/** Retiro de carne vigente, o null. */
export function meatWithhold(a: Pick<Animal, 'meatWithholdUntil'>): ActiveWithhold | null {
  return withholdOf(a.meatWithholdUntil, 'meat');
}

/** Fecha corta para las franjas y badges: "5 sep". */
export function shortDate(d: Date | string): string {
  const date = typeof d === 'string' ? parseLocalDate(d) : d;
  return date.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

// ─── Estado productivo ───────────────────────────────────────────────────────

/** Estados de hembra que significan "esta vaca se está ordeñando". */
export const LACTATING_STATUSES = new Set(['LACTANTE', 'RECIEN_PARIDA']);

export function isLactating(a: Pick<Animal, 'sex' | 'femaleStatus'>): boolean {
  return a.sex === 'FEMALE' && !!a.femaleStatus && LACTATING_STATUSES.has(a.femaleStatus);
}
