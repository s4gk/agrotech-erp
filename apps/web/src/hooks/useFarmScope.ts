import { useAuthStore } from '@/store/auth.store';

/**
 * Finca seleccionada en la barra superior (filtro global).
 * '' = todas las fincas. Misma forma que useState<string> para que las
 * páginas cambien `useState('')` por este hook sin más.
 */
export function useFarmScope(): [string, (farmId: string) => void] {
  const farmId = useAuthStore((s) => s.currentFarmId) ?? '';
  const setFarm = useAuthStore((s) => s.setFarm);
  return [farmId, (id: string) => setFarm(id || null)];
}
