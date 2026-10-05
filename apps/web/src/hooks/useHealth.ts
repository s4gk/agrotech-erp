import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
        invalidate: ['animals', 'animal', 'withhold-alerts', 'notifications', 'health-history'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['withhold-alerts'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['health-history'] });
    },
  });
}

export function useRegisterTreatment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: TreatmentInput) =>
      offlineCapablePost('/health/treatments', dto, {
        label: `Tratamiento ${dto.medication}`,
        invalidate: ['animals', 'animal', 'withhold-alerts', 'notifications', 'health-history'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['animal'] });
      qc.invalidateQueries({ queryKey: ['withhold-alerts'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['health-history'] });
    },
  });
}

export function useWithholdAlerts() {
  return useQuery(withholdAlertsQuery());
}

/** Retiros activos de la organización: pocos renglones, se bajan con la finca. */
export function withholdAlertsQuery() {
  return queryOptions({
    queryKey: ['withhold-alerts'],
    queryFn: () =>
      apiClient
        .get<{ data: WithholdAlertEntry[] }>('/health/withhold-alerts')
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}

/** Evento sanitario (vacuna o tratamiento) tal como lo devuelve el API. */
export interface HealthEvent {
  id: string;
  eventType: 'VACCINATION' | 'TREATMENT';
  eventDate: string;
  data: Record<string, unknown> | null;
  notes: string | null;
}

/**
 * Vacunas y tratamientos de un animal (pestaña «Salud» de la ficha). Queda
 * guardado en el teléfono (query-persister) para verlo sin señal.
 */
export function useHealthHistory(animalId: string | null) {
  return useQuery({
    queryKey: ['health-history', animalId],
    queryFn: () =>
      apiClient.get<{ data: HealthEvent[] }>(`/health/animals/${animalId}/history`).then((r) => r.data.data),
    enabled: !!animalId,
  });
}
