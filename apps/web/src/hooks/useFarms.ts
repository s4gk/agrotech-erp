import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface Farm {
  id: string;
  organizationId: string;
  name: string;
  location: string | null;
  municipality: string | null;
  department: string | null;
  hectares: number | null;
  farmType: 'DUAL_PURPOSE' | 'BEEF' | 'DAIRY';
  isActive: boolean;
  createdAt: string;
  _count?: { animals: number };
}

export interface CreateFarmInput {
  name: string;
  location?: string;
  municipality?: string;
  department?: string;
  hectares?: number;
  farmType: Farm['farmType'];
}

export function useFarms(organizationId: string | null) {
  return useQuery({
    queryKey: ['farms', organizationId],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Farm[]; meta: unknown } }>(`/organizations/${organizationId}/farms`)
        .then((r) => r.data.data.data),
    enabled: !!organizationId,
  });
}

export function useFarm(organizationId: string | null, farmId: string) {
  return useQuery({
    queryKey: ['farm', organizationId, farmId],
    queryFn: () =>
      apiClient
        .get<{ data: Farm }>(`/organizations/${organizationId}/farms/${farmId}`)
        .then((r) => r.data.data),
    enabled: !!organizationId && !!farmId,
  });
}

export function useCreateFarm(organizationId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateFarmInput) =>
      apiClient
        .post<{ data: Farm }>(`/organizations/${organizationId}/farms`, dto)
        .then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['farms', organizationId] }),
  });
}
