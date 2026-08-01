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

export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat(getCountryProfile(activeCountry()).locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}
