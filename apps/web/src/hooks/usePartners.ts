import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface Partner {
  id: string;
  fullName: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  sharePercent: number | string;
  role: string | null;
  joinedAt: string | null;
  notes: string | null;
  isActive: boolean;
}

export interface DistributionShare {
  id: string;
  partnerId: string;
  partnerName: string;
  sharePercent: number | string;
  amount: number | string;
}

export interface ProfitDistribution {
  id: string;
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  totalProfit: number | string;
  notes: string | null;
  shares: DistributionShare[];
}

export interface CreatePartnerInput {
  fullName: string;
  taxId?: string;
  email?: string;
  phone?: string;
  sharePercent?: number;
  role?: string;
  joinedAt?: string;
  notes?: string;
}

export function usePartners() {
  return useQuery({
    queryKey: ['partners'],
    queryFn: () =>
      apiClient
        .get<{ data: { partners: Partner[]; totalShare: number } }>('/partners')
        .then((r) => r.data.data),
  });
}

export function useProfitDistributions() {
  return useQuery({
    queryKey: ['profit-distributions'],
    queryFn: () =>
      apiClient
        .get<{ data: { data: ProfitDistribution[]; meta: unknown } }>('/partners/distributions/all')
        .then((r) => r.data.data.data),
  });
}

export function useCreatePartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreatePartnerInput) => apiClient.post('/partners', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['partners'] }),
  });
}

export function useUpdatePartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<CreatePartnerInput> & { isActive?: boolean }) =>
      apiClient.patch(`/partners/${id}`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['partners'] }),
  });
}

export function useDeletePartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/partners/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['partners'] }),
  });
}

export function useCreateDistribution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { periodLabel: string; periodFrom: string; periodTo: string; totalProfit: number; notes?: string }) =>
      apiClient.post('/partners/distributions', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profit-distributions'] }),
  });
}

export function useDeleteDistribution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/partners/distributions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profit-distributions'] }),
  });
}
