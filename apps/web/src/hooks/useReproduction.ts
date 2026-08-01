import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { offlineCapablePost } from '@/lib/offline-queue';

export type ReproductiveEventType =
  | 'HEAT'
  | 'INSEMINATION'
  | 'NATURAL_MATING'
  | 'PREGNANCY_DIAGNOSIS'
  | 'BIRTH'
  | 'DRYING';

export interface ReproductiveEventInput {
  animalId: string;
  eventType: ReproductiveEventType;
  eventDate: string;
  sireReference?: string;
  technician?: string;
  pregnancyConfirmed?: boolean;
  diagnosisMethod?: string;
  birthType?: string;
  calves?: Array<{ sex: 'MALE' | 'FEMALE'; weightKg?: number; alive: boolean }>;
  notes?: string;
}

export interface ReproductiveEvent {
  id: string;
  eventType: ReproductiveEventType;
  eventDate: string;
  data: Record<string, unknown>;
  notes: string | null;
}

export interface ReproductiveKpis {
  iepDays: number | null;
  openDays: number | null;
  pregnancyRateFirstService: number | null;
  reproductiveEfficiency: number | null;
  animalsAnalyzed: number;
}

export function useRegisterReproductiveEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: ReproductiveEventInput) =>
      offlineCapablePost('/reproduction/events', dto, {
        label: 'Evento reproductivo',
        invalidate: ['repro-history', 'repro-kpis', 'animals', 'animal', 'notifications'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['repro-history'] });
      qc.invalidateQueries({ queryKey: ['repro-kpis'] });
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useReproductiveHistory(animalId: string | null) {
  return useQuery({
    queryKey: ['repro-history', animalId],
    queryFn: () =>
      apiClient
        .get<{ data: { data: ReproductiveEvent[]; meta: unknown } }>(
          `/reproduction/animals/${animalId}/history`,
        )
        .then((r) => r.data.data.data),
    enabled: !!animalId,
  });
}

export function useReproductiveKpis(farmId: string | null) {
  return useQuery({
    queryKey: ['repro-kpis', farmId],
    queryFn: () =>
      apiClient
        .get<{ data: ReproductiveKpis }>(`/reproduction/farms/${farmId}/kpis`)
        .then((r) => r.data.data),
    enabled: !!farmId,
  });
}
