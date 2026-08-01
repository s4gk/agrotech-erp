/** Utilidades compartidas por los grupos de herramientas. */

/** Fecha de hoy en yyyy-mm-dd (zona del servidor). */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Normaliza una fecha: acepta yyyy-mm-dd; cualquier otra cosa → hoy. */
export function isoDateOrToday(v: unknown): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  return today();
}

/** yyyy-mm-dd válido o undefined (para campos opcionales de fecha). */
export function isoDateOrUndefined(v: unknown): string | undefined {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  return undefined;
}

/** Número finito o null. Acepta strings con coma decimal. */
export function toNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.').replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** String no vacío o undefined. */
export function str(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length ? t : undefined;
}

/** Formatea moneda en pesos colombianos para mensajes de WhatsApp. */
export function cop(n: number): string {
  return `$${Math.round(n).toLocaleString('es-CO')}`;
}

/** Recorta una lista a `max` y añade "… y N más" cuando sobra. */
export function capList(lines: string[], max = 20): string {
  if (lines.length <= max) return lines.join('\n');
  return `${lines.slice(0, max).join('\n')}\n… y ${lines.length - max} más.`;
}
