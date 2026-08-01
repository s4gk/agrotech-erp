import { useAuthStore } from '@/store/auth.store';
import { getCountryProfile, formatMoney as fmt } from '@agrotech/shared';

// Perfil de localización del país de la organización activa (moneda, documento, autoridades).
export function useCountry() {
  const code = useAuthStore((s) => s.currentCountry);
  const profile = getCountryProfile(code);
  return {
    profile,
    formatMoney: (amount: number) => fmt(amount, code),
  };
}
