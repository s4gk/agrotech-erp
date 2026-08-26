import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type SupplyCategory =
  | 'MEDICATION'
  | 'FEED'
  | 'MINERAL_SALT'
  | 'FERTILIZER'
  | 'SEED'
  | 'CONSUMABLE'
  | 'OTHER';

export type SupplyTransactionType = 'IN' | 'OUT';

export interface Supply {
  id: string;
  name: string;
  category: SupplyCategory;
  unit: string;
  currentStock: number | string;
  minStock: number | string;
  unitPrice: number | string | null;
  defaultTaxRate?: number | string;
  expiresAt: string | null;
  supplierLot: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface SupplyTransaction {
  id: string;
  supplyId: string;
  type: SupplyTransactionType;
  quantity: number | string;
  unitPrice: number | string | null;
  reason: string | null;
  reference: string | null;
  txDate: string;
  createdAt: string;
}

export interface SupplySummary {
  totalSupplies: number;
  lowStockCount: number;
  expiringSoonCount: number;
  lowStock: Array<{
    id: string;
    name: string;
    unit: string;
    currentStock: number;
    minStock: number;
  }>;
  expiringSoon: Array<{ id: string; name: string; expiresAt: string | null }>;
  valueByCategory: Record<string, number>;
  totalValue: number;
}

export interface CreateSupplyInput {
  name: string;
  category?: SupplyCategory;
  unit?: string;
  currentStock?: number;
  minStock?: number;
  unitPrice?: number;
  expiresAt?: string;
  supplierLot?: string;
  notes?: string;
}

export interface CreateTransactionInput {
  supplyId: string;
  type: SupplyTransactionType;
  quantity: number;
  unitPrice?: number;
  reason?: string;
  reference?: string;
  txDate: string;
}

export function useSupplies(params: { category?: string; lowStock?: boolean } = {}) {
  return useQuery({
    queryKey: ['supplies', params],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Supply[]; meta: unknown } }>('/supplies', {
          params: {
            category: params.category,
            lowStock: params.lowStock ? 'true' : undefined,
          },
        })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function useSupply(supplyId: string | null) {
  return useQuery({
    queryKey: ['supply', supplyId],
    queryFn: () =>
      apiClient
        .get<{ data: Supply & { transactions: SupplyTransaction[] } }>(`/supplies/${supplyId}`)
        .then((r) => r.data.data),
    enabled: !!supplyId,
  });
}

export function useSuppliesSummary() {
  return useQuery({
    queryKey: ['supplies-summary'],
    queryFn: () =>
      apiClient
        .get<{ data: SupplySummary }>('/supplies/summary')
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}

export function useCreateSupply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateSupplyInput) => apiClient.post('/supplies', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplies'] });
      qc.invalidateQueries({ queryKey: ['supplies-summary'] });
    },
  });
}

export function useUpdateSupply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<CreateSupplyInput>) =>
      apiClient.patch(`/supplies/${id}`, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplies'] });
      qc.invalidateQueries({ queryKey: ['supplies-summary'] });
    },
  });
}

export function useDeleteSupply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/supplies/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplies'] });
      qc.invalidateQueries({ queryKey: ['supplies-summary'] });
    },
  });
}

export function useAddSupplyTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateTransactionInput) =>
      apiClient.post('/supplies/transactions', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['supplies'] });
      qc.invalidateQueries({ queryKey: ['supply'] });
      qc.invalidateQueries({ queryKey: ['supplies-summary'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
