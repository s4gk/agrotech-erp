export type CountryCode = 'CO' | 'EC' | 'PE' | 'MX';

export interface CountryProfile {
  code: CountryCode;
  name: string;
  currency: string; // ISO 4217
  currencySymbol: string;
  locale: string; // para Intl.NumberFormat
  taxIdLabel: string; // NIT / RUC / RFC
  taxIdExample: string;
  sanitaryAuthority: string; // autoridad sanitaria pecuaria
  taxAuthority: string; // autoridad tributaria
  eInvoiceName: string; // nombre local de la facturación electrónica
}

// Catálogo de localización por país. Todos hispanohablantes → no se traduce la UI;
// lo que cambia es moneda, documento tributario y autoridades regulatorias.
export const COUNTRIES: Record<CountryCode, CountryProfile> = {
  CO: {
    code: 'CO',
    name: 'Colombia',
    currency: 'COP',
    currencySymbol: '$',
    locale: 'es-CO',
    taxIdLabel: 'NIT',
    taxIdExample: '900.123.456-7',
    sanitaryAuthority: 'ICA',
    taxAuthority: 'DIAN',
    eInvoiceName: 'Facturación electrónica DIAN',
  },
  EC: {
    code: 'EC',
    name: 'Ecuador',
    currency: 'USD',
    currencySymbol: '$',
    locale: 'es-EC',
    taxIdLabel: 'RUC',
    taxIdExample: '1790012345001',
    sanitaryAuthority: 'AGROCALIDAD',
    taxAuthority: 'SRI',
    eInvoiceName: 'Comprobantes electrónicos SRI',
  },
  PE: {
    code: 'PE',
    name: 'Perú',
    currency: 'PEN',
    currencySymbol: 'S/',
    locale: 'es-PE',
    taxIdLabel: 'RUC',
    taxIdExample: '20123456789',
    sanitaryAuthority: 'SENASA',
    taxAuthority: 'SUNAT',
    eInvoiceName: 'Comprobantes electrónicos SUNAT',
  },
  MX: {
    code: 'MX',
    name: 'México',
    currency: 'MXN',
    currencySymbol: '$',
    locale: 'es-MX',
    taxIdLabel: 'RFC',
    taxIdExample: 'XAXX010101000',
    sanitaryAuthority: 'SENASICA',
    taxAuthority: 'SAT',
    eInvoiceName: 'CFDI (SAT)',
  },
};

export const COUNTRY_CODES = Object.keys(COUNTRIES) as CountryCode[];

export function getCountryProfile(code?: string | null): CountryProfile {
  return COUNTRIES[(code ?? '') as CountryCode] ?? COUNTRIES.CO;
}

export function formatMoney(amount: number, countryCode?: string | null): string {
  const p = getCountryProfile(countryCode);
  return new Intl.NumberFormat(p.locale, {
    style: 'currency',
    currency: p.currency,
    maximumFractionDigits: p.currency === 'COP' ? 0 : 2,
  }).format(amount);
}

// ─── Validación del documento tributario por país ─────────────────────────────

interface TaxIdRule {
  normalize: (v: string) => string;
  regex: RegExp;
  hint: string;
}

const TAX_ID_RULES: Record<CountryCode, TaxIdRule> = {
  CO: {
    normalize: (v) => v.replace(/[.\s-]/g, ''),
    regex: /^\d{9,11}$/,
    hint: 'NIT: 9 a 11 dígitos (con o sin dígito de verificación)',
  },
  EC: {
    normalize: (v) => v.replace(/\s/g, ''),
    regex: /^\d{13}$/,
    hint: 'RUC: 13 dígitos',
  },
  PE: {
    normalize: (v) => v.replace(/\s/g, ''),
    regex: /^(10|15|16|17|20)\d{9}$/,
    hint: 'RUC: 11 dígitos (inicia en 10, 15, 16, 17 o 20)',
  },
  MX: {
    normalize: (v) => v.replace(/\s/g, '').toUpperCase(),
    regex: /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/,
    hint: 'RFC: 12-13 caracteres (letras + AAMMDD + homoclave)',
  },
};

/** Pista del formato del documento tributario del país (para placeholders/ayuda). */
export function getTaxIdHint(countryCode?: string | null): string {
  return TAX_ID_RULES[getCountryProfile(countryCode).code].hint;
}

export interface TaxIdValidation {
  valid: boolean;
  message?: string;
}

/**
 * Valida el documento tributario según el país. Vacío = válido (el campo es opcional).
 * Valida el formato (no verifica dígito de control ni existencia real).
 */
export function validateTaxId(
  countryCode: string | null | undefined,
  value: string,
): TaxIdValidation {
  const raw = (value ?? '').trim();
  if (!raw) return { valid: true };
  const rule = TAX_ID_RULES[getCountryProfile(countryCode).code];
  return rule.regex.test(rule.normalize(raw))
    ? { valid: true }
    : { valid: false, message: rule.hint };
}
