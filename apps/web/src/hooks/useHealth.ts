import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { offlineCapablePost } from '@/lib/offline-queue';

export interface VaccinationInput {
  animalIds: string[];
  vaccine: string;
  lotNumber?: string;
  doseMl: number;
  route: string;
  applicationDate: string;
  milkWithholdDays?: number;
  meatWithholdDays?: number;
  veterinarian?: string;
  notes?: string;
}

export interface TreatmentInput {
  animalId: string;
  diagnosis: string;
  medication: string;
  doseMl: number;
  route: string;
  durationDays: number;
  startDate: string;
  milkWithholdDays?: number;
  meatWithholdDays?: number;
  veterinarian?: string;
  notes?: string;
}

export interface WithholdAlertEntry {
  id: string;
  officialTag: string | null;
  privateTag: string | null;
  name: string | null;
  milkWithholdUntil: string | null;
  meatWithholdUntil: string | null;
}

export function useRegisterVaccination() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: VaccinationInput) =>
      offlineCapablePost('/health/vaccinations', dto, {
        label: `Vacunación ${dto.vaccine} (${dto.animalIds.length} animal${dto.animalIds.length === 1 ? '' : 'es'})`,
        invalidate: ['animals', 'animal', 'withhold-alerts', 'notifications'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['withhold-alerts'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useRegisterTreatment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: TreatmentInput) =>
      offlineCapablePost('/health/treatments', dto, {
        label: `Tratamiento ${dto.medication}`,
        invalidate: ['animals', 'animal', 'withhold-alerts', 'notifications'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['withhold-alerts'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useWithholdAlerts() {
  return useQuery({
    queryKey: ['withhold-alerts'],
    queryFn: () =>
      apiClient
        .get<{ data: WithholdAlertEntry[] }>('/health/withhold-alerts')
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}
