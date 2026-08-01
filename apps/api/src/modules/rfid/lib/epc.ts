/**
 * Normalización de códigos RFID a un EPC canónico ISO 11784/11785 (FDX-B):
 * 15 dígitos = código de país (3, ISO-3166 numérico) + identidad nacional (12).
 *
 * Los lectores entregan el código en formatos variados (con espacios, puntos,
 * prefijos, hex). Esta capa lo normaliza y valida. Funciones puras y testeables.
 */

export interface NormalizedEpc {
  epc: string; // 15 dígitos canónicos
  countryCode: string; // 3 dígitos
  nationalId: string; // 12 dígitos
  valid: boolean;
  reason?: string;
}

// Países con producción ganadera relevante (ISO-3166 numérico). El "840" no es EE.UU.
// aquí: en ICAR es un prefijo de fabricante; aceptamos 3 dígitos numéricos en rango.
const MIN_COUNTRY = 4; // 000-003 reservados
const MAX_COUNTRY = 999;

/** Extrae solo dígitos de un valor crudo (tolera espacios, puntos, guiones, prefijos). */
export function digitsOnly(raw: string): string {
  return (raw ?? '').replace(/\D+/g, '');
}

/**
 * Normaliza un valor crudo a EPC de 15 dígitos.
 * - 15 dígitos → directo.
 * - <15 dígitos → se asume identidad nacional y se completa a 12, con país desconocido (000)
 *   salvo que vengan ≥15; preferimos marcar inválido si no se puede inferir país.
 */
export function normalizeEpc(raw: string): NormalizedEpc {
  const d = digitsOnly(raw);
  if (!d) return { epc: '', countryCode: '', nationalId: '', valid: false, reason: 'vacío' };

  let epc = d;
  if (d.length > 15) {
    // Algunos lectores anteponen ceros o un código de aplicación; tomamos los últimos 15.
    epc = d.slice(-15);
  } else if (d.length < 15) {
    // Sin país explícito: no es un EPC ISO completo.
    return {
      epc: d,
      countryCode: '',
      nationalId: d,
      valid: false,
      reason: `longitud ${d.length} (se esperan 15 dígitos ISO 11784)`,
    };
  }

  const countryCode = epc.slice(0, 3);
  const nationalId = epc.slice(3);
  const country = parseInt(countryCode, 10);
  if (country < MIN_COUNTRY || country > MAX_COUNTRY) {
    return { epc, countryCode, nationalId, valid: false, reason: `código de país inválido (${countryCode})` };
  }
  return { epc, countryCode, nationalId, valid: true };
}

/** ¿El valor crudo parece un escaneo RFID válido? */
export function isValidEpc(raw: string): boolean {
  return normalizeEpc(raw).valid;
}
