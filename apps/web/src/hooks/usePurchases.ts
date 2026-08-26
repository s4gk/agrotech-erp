import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { PaymentStatus } from '@/hooks/useReceivables';

export type PurchaseStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';

export interface PurchaseItem {
  id?: string;
  supplyId?: string | null;
  description: string;
  quantity: number | string;
  unit: string;
  unitPrice: number | string;
  totalAmount: number | string;
}

export interface Purchase {
  id: string;
  farmId: string | null;
  counterpartyId: string | null;
  purchaseDate: string;
  dueDate: string | null;
  invoiceNumber: string | null;
  subtotal: number | string;
  taxRate: number | string;
  taxAmount: number | string;
  totalAmount: number | string;
  paidAmount: number | string;
  paymentStatus: PaymentStatus;
  status: PurchaseStatus;
  notes: string | null;
  items: PurchaseItem[];
  counterparty?: { id: string; legalName: string } | null;
}

export interface PurchaseSummary {
  ytdTotal: number;
  ytdCount: number;
  payableBalance: number;
  draftCount: number;
}

export interface CreatePurchaseInput {
  farmId?: string;
  counterpartyId?: string;
  purchaseDate: string;
  invoiceNumber?: string;
  /** Tarifa de IVA en porcentaje. El monto lo deriva el servidor. */
  taxRate?: number;
  paymentTermDays?: number;
  notes?: string;
  items: Array<{
    supplyId?: string;
    description: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
  }>;
}

export function usePurchases(
  params: { farmId?: string; status?: PurchaseStatus; counterpartyId?: string } = {},
) {
  return useQuery({
    queryKey: ['purchases', params],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Purchase[]; meta: unknown } }>('/purchases', { params })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function usePurchaseSummary(farmId?: string) {
  return useQuery({
    queryKey: ['purchase-summary', farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: PurchaseSummary }>('/purchases/summary', { params: { farmId } })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

/** Confirmar una compra toca inventario, finanzas y cartera: se invalida todo eso. */
function invalidateAll(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['purchases'] });
  qc.invalidateQueries({ queryKey: ['purchase-summary'] });
  qc.invalidateQueries({ queryKey: ['supplies'] });
  qc.invalidateQueries({ queryKey: ['receivables-summary'] });
  qc.invalidateQueries({ queryKey: ['receivables-aging'] });
  qc.invalidateQueries({ queryKey: ['financial-movements'] });
  qc.invalidateQueries({ queryKey: ['cashflow'] });
}

export function useCreatePurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreatePurchaseInput) => apiClient.post('/purchases', dto),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useConfirmPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/purchases/${id}/confirm`),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCancelPurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/purchases/${id}/cancel`),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePurchase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/purchases/${id}`),
    onSuccess: () => invalidateAll(qc),
  });
}
