import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type FinancialMovementType = 'INCOME' | 'EXPENSE';

export interface FinancialMovement {
  id: string;
  farmId: string | null;
  type: FinancialMovementType;
  category: string;
  amount: number | string;
  txDate: string;
  description: string | null;
  costCenter: string | null;
  reference: string | null;
  receiptUrl: string | null;
}

export interface MonthlyCashflow {
  year: number;
  months: Array<{
    month: number;
    income: number;
    expense: number;
    balance: number;
  }>;
  ytdIncome: number;
  ytdExpense: number;
  ytdNet: number;
}

export interface CategorySummary {
  category: string;
  income: number;
  expense: number;
  net: number;
}

export interface CreateMovementInput {
  type: FinancialMovementType;
  category: string;
  amount: number;
  txDate: string;
  description?: string;
  farmId?: string;
  costCenter?: string;
  reference?: string;
}

export function useFinancialMovements(params: {
  farmId?: string;
  type?: FinancialMovementType;
  from?: string;
  to?: string;
  category?: string;
  page?: number;
  limit?: number;
} = {}) {
  return useQuery({
    queryKey: ['financial-movements', params],
    queryFn: () =>
      apiClient
        .get<{
          data: {
            data: FinancialMovement[];
            meta: { total: number; page: number; totalPages: number };
          };
        }>('/finance/movements', { params })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

export function useMonthlyCashflow(year: number, farmId?: string) {
  return useQuery({
    queryKey: ['cashflow', year, farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: MonthlyCashflow }>(`/finance/cashflow/${year}`, { params: { farmId } })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

export function useCategorySummary(params: {
  from?: string;
  to?: string;
  farmId?: string;
} = {}) {
  return useQuery({
    queryKey: ['category-summary', params],
    queryFn: () =>
      apiClient
        .get<{ data: CategorySummary[] }>('/finance/categories/summary', { params })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

export function useCreateMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateMovementInput) =>
      apiClient.post('/finance/movements', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financial-movements'] });
      qc.invalidateQueries({ queryKey: ['cashflow'] });
      qc.invalidateQueries({ queryKey: ['category-summary'] });
    },
  });
}

export function useDeleteMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/finance/movements/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financial-movements'] });
      qc.invalidateQueries({ queryKey: ['cashflow'] });
      qc.invalidateQueries({ queryKey: ['category-summary'] });
    },
  });
}
