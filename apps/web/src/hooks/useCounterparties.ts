import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type CounterpartyKind = 'CLIENT' | 'SUPPLIER' | 'BOTH';

export interface Counterparty {
  id: string;
  kind: CounterpartyKind;
  legalName: string;
  tradeName: string | null;
  taxId: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  isActive: boolean;
  _count?: { sales: number };
}

export interface CounterpartyDetail extends Counterparty {
  sales: Array<{
    id: string;
    saleDate: string;
    saleType: string;
    quantity: number | string;
    unit: string;
    totalAmount: number | string;
    invoiceNumber: string | null;
  }>;
}

export interface CreateCounterpartyInput {
  kind: CounterpartyKind;
  legalName: string;
  tradeName?: string;
  taxId?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  notes?: string;
}

export function useCounterparties(params: { kind?: CounterpartyKind; search?: string } = {}) {
  return useQuery(counterpartiesQuery(params));
}

export function counterpartiesQuery(params: { kind?: CounterpartyKind; search?: string } = {}) {
  return queryOptions({
    queryKey: ['counterparties', params],
    queryFn: () =>
      apiClient
        // Sobre uniforme { data, meta }: desempaquetamos a array para no cambiar
        // los consumidores. r.data = TransformInterceptor, .data = { data, meta }.
        .get<{ data: { data: Counterparty[]; meta: unknown } }>('/counterparties', { params })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function useCounterparty(id: string | null) {
  return useQuery({
    queryKey: ['counterparty', id],
    queryFn: () =>
      apiClient
        .get<{ data: CounterpartyDetail }>(`/counterparties/${id}`)
        .then((r) => r.data.data),
    enabled: !!id,
  });
}

export function useCreateCounterparty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateCounterpartyInput) => apiClient.post('/counterparties', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['counterparties'] }),
  });
}

export function useUpdateCounterparty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<CreateCounterpartyInput>) =>
      apiClient.patch(`/counterparties/${id}`, dto),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['counterparties'] });
      qc.invalidateQueries({ queryKey: ['counterparty', vars.id] });
    },
  });
}

export function useDeleteCounterparty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/counterparties/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['counterparties'] }),
  });
}
