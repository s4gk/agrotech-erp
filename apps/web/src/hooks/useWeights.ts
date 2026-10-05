import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { offlineCapablePost, isQueued } from '@/lib/offline-queue';

export interface WeightRecord {
  id: string;
  date: string;
  weightKg: number;
  gmd: number | null;
  bodyConditionScore?: number;
}

export interface WeightInput {
  animalId: string;
  weightKg: number;
  weightDate: string;
  bodyConditionScore?: number;
  notes?: string;
}

export interface HerdGmdSummary {
  averageGmd: number | null;
  count: number;
}

export type RegisterWeightResult =
  | { queued: true }
  | { gmd: number | null; previousWeight: number | null };

/**
 * Un pesaje: con señal sube al instante, sin señal va a la cola. Suelto del
 * hook para que el pesaje en serie del lector y sus pruebas usen lo mismo.
 */
export async function registrarPeso(dto: WeightInput): Promise<RegisterWeightResult> {
  const res = await offlineCapablePost<{ data: { gmd: number | null; previousWeight: number | null } }>(
    '/weights',
    dto,
    { label: `Pesaje ${dto.weightKg} kg`, invalidate: ['weights', 'animals', 'animal', 'gmd-summary'] },
  );
  if (isQueued(res)) return { queued: true };
  return res.data;
}

export function useRegisterWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: registrarPeso,
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['weights', vars.animalId] });
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['gmd-summary'] });
    },
  });
}

export function useWeightHistory(animalId: string | null) {
  return useQuery({
    queryKey: ['weights', animalId],
    queryFn: () =>
      apiClient
        .get<{ data: { data: WeightRecord[]; meta: unknown } }>(
          `/weights/animals/${animalId}/history`,
        )
        .then((r) => r.data.data.data),
    enabled: !!animalId,
  });
}

export function useGmdSummary(farmId: string | null) {
  return useQuery({
    queryKey: ['gmd-summary', farmId],
    queryFn: () =>
      apiClient
        .get<{ data: HerdGmdSummary }>(`/weights/farms/${farmId}/gmd-summary`)
        .then((r) => r.data.data),
    enabled: !!farmId,
  });
}
