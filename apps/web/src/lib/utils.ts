import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatMoney, getCountryProfile } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** País de la organización activa (leído imperativamente del store para usarse fuera de hooks). */
function activeCountry(): string | null {
  return useAuthStore.getState().currentCountry;
}

/** Formatea moneda según el país de la organización activa (COP/USD/PEN/MXN). */
export function formatCurrency(value: number, countryCode = activeCountry()): string {
  return formatMoney(value || 0, countryCode);
}

/**
 * Moneda abreviada para los KPI, donde la cifra completa no cabe: "$646,2 M".
 * Por debajo de mil devuelve la cifra tal cual.
 */
export function formatCompactCurrency(value: number, countryCode = activeCountry()): string {
  const v = value || 0;
  const abs = Math.abs(v);
  const [divisor, suffix] =
    abs >= 1_000_000_000
      ? [1_000_000_000, ' MM']
      : abs >= 1_000_000
        ? [1_000_000, ' M']
        : abs >= 1_000
          ? [1_000, ' k']
          : [1, ''];
  if (divisor === 1) return formatMoney(v, countryCode);
  const p = getCountryProfile(countryCode);
  return (
    new Intl.NumberFormat(p.locale, {
      style: 'currency',
      currency: p.currency,
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(v / divisor) + suffix
  );
}

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat(getCountryProfile(activeCountry()).locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}
