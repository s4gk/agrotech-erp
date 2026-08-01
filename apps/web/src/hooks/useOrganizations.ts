import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface Organization {
  id: string;
  name: string;
  taxId: string | null;
  country: string;
  currency: string;
}

export interface CreateOrganizationInput {
  name: string;
  taxId?: string;
  country?: string;
  currency?: string;
}

export function useOrganizations() {
  return useQuery({
    queryKey: ['organizations'],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Organization[]; meta: unknown } }>('/organizations')
        .then((r) => r.data.data.data),
  });
}

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateOrganizationInput) =>
      apiClient.post<{ data: Organization }>('/organizations', dto).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['organizations'] }),
  });
}
