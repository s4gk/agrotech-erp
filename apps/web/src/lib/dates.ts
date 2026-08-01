// Utilidades de fecha timezone-safe.
//
// Un string date-only ("YYYY-MM-DD") parseado con `new Date(s)` se interpreta en
// UTC, lo que en husos negativos (p.ej. Colombia, UTC-5) "retrocede" un día al
// mostrarlo en hora local. Forzamos hora local añadiendo 'T00:00'.

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parsea un string de fecha respetando la zona horaria local.
 * - "YYYY-MM-DD" → medianoche local (no UTC).
 * - cualquier otro formato → delega en `new Date(s)`.
 */
export function parseLocalDate(s: string): Date {
  if (DATE_ONLY_RE.test(s)) {
    return new Date(s + 'T00:00');
  }
  return new Date(s);
}

/**
 * Fecha de "hoy" en formato YYYY-MM-DD usando la zona horaria local
 * (no `toISOString()`, que devuelve UTC y puede adelantar/atrasar el día).
 */
export function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
