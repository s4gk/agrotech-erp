import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type PaddockStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESTING' | 'CLOSED';

export interface Paddock {
  id: string;
  farmId: string;
  name: string;
  hectares: number | string | null;
  mainForage: string | null;
  status: PaddockStatus;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  occupations: PaddockOccupation[];
  /** Cabezas CONTADAS: animales activos con este potrero asignado. */
  headCount: number;
  /**
   * Cabezas que alguien declaró al abrir la ocupación. Se conserva porque para
   * los potreros anteriores a los traslados por animal es el único dato que hay,
   * pero no se usa para decidir nada.
   */
  headCountDeclarado: number | null;
}

export interface PaddockOccupation {
  id: string;
  paddockId: string;
  startDate: string;
  plannedDays: number;
  actualEndDate: string | null;
  headCount: number | null;
  batchLabel: string | null;
  notes: string | null;
}

export interface PaddockSummary {
  totals: {
    total: number;
    available: number;
    occupied: number;
    resting: number;
    hectares: number;
    /** Cabezas en potrero, sumadas de verdad. */
    heads: number;
    /** Carga animal: cabezas por hectárea. null si no hay hectáreas registradas. */
    headsPerHectare: number | null;
  };
  overgrazed: Array<{
    paddockId: string;
    paddockName: string;
    daysOver: number;
    plannedDays: number;
    headCount: number;
  }>;
}

export interface PaddockAnimal {
  id: string;
  officialTag: string | null;
  privateTag: string | null;
  name: string | null;
  sex: 'MALE' | 'FEMALE';
  breed: string | null;
  birthDate: string | null;
  currentWeightKg: number | string | null;
}

export interface CreatePaddockInput {
  name: string;
  hectares?: number;
  mainForage?: string;
  status?: PaddockStatus;
  notes?: string;
}

export interface StartOccupationInput {
  paddockId: string;
  startDate: string;
  plannedDays: number;
  headCount?: number;
  batchLabel?: string;
  notes?: string;
}

export function usePaddocks(farmId: string | null | undefined) {
  return useQuery(paddocksQuery(farmId));
}

export function paddocksQuery(farmId: string | null | undefined) {
  return queryOptions({
    queryKey: ['paddocks', farmId],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Paddock[]; meta: unknown } }>(`/farms/${farmId}/paddocks`)
        .then((r) => r.data.data.data),
    enabled: !!farmId,
    staleTime: 30_000,
  });
}

export function usePaddockSummary(farmId: string | null | undefined) {
  return useQuery({
    queryKey: ['paddock-summary', farmId],
    queryFn: () =>
      apiClient
        .get<{ data: PaddockSummary }>(`/farms/${farmId}/paddocks/summary`)
        .then((r) => r.data.data),
    enabled: !!farmId,
    staleTime: 60_000,
  });
}

/**
 * Quién está HOY en el potrero, contado desde `animals.paddock_id` y no desde
 * el número que alguien escribió a mano al abrir la ocupación.
 */
export function usePaddockAnimals(farmId: string | null | undefined, paddockId: string | null) {
  return useQuery({
    queryKey: ['paddocks', farmId, paddockId, 'animals'],
    queryFn: () =>
      apiClient
        .get<{ data: PaddockAnimal[] }>(`/farms/${farmId}/paddocks/${paddockId}/animals`)
        .then((r) => r.data.data),
    enabled: !!farmId && !!paddockId,
    staleTime: 30_000,
  });
}

export function useCreatePaddock(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreatePaddockInput) =>
      apiClient.post(`/farms/${farmId}/paddocks`, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paddocks', farmId] });
      qc.invalidateQueries({ queryKey: ['paddock-summary', farmId] });
    },
  });
}

export function useStartOccupation(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: StartOccupationInput) =>
      apiClient.post(`/farms/${farmId}/paddocks/occupations`, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paddocks', farmId] });
      qc.invalidateQueries({ queryKey: ['paddock-summary', farmId] });
    },
  });
}

export function useEndOccupation(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      occupationId,
      actualEndDate,
    }: {
      occupationId: string;
      actualEndDate?: string;
    }) =>
      apiClient.patch(`/farms/${farmId}/paddocks/occupations/${occupationId}/end`, {
        actualEndDate,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paddocks', farmId] });
      qc.invalidateQueries({ queryKey: ['paddock-summary', farmId] });
    },
  });
}

export function useMarkPaddockAvailable(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paddockId: string) =>
      apiClient.patch(`/farms/${farmId}/paddocks/${paddockId}/available`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paddocks', farmId] });
      qc.invalidateQueries({ queryKey: ['paddock-summary', farmId] });
    },
  });
}
