import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { isQueued, offlineCapablePost } from '@/lib/offline-queue';
import { formatCurrency } from '@/lib/utils';
import { toast } from '@/components/ui/toast';

export type SaleType = 'MILK' | 'LIVE_CATTLE' | 'BREEDING_ANIMAL' | 'CARCASS' | 'OTHER';

export interface SaleItem {
  id?: string;
  animalId?: string;
  description: string;
  weightKg?: number;
  unitPrice: number;
  totalAmount: number;
}

export interface Sale {
  id: string;
  farmId: string;
  counterpartyId: string | null;
  saleType: SaleType;
  saleDate: string;
  quantity: number | string;
  unit: string;
  unitPrice: number | string;
  subtotal: number | string;
  taxRate: number | string;
  taxAmount: number | string;
  paidAmount: number | string;
  paymentStatus: 'PENDING' | 'PARTIAL' | 'PAID' | 'VOID';
  dueDate: string | null;
  totalAmount: number | string;
  paymentMethod: string | null;
  invoiceNumber: string | null;
  notes: string | null;
  counterparty?: { id: string; legalName: string } | null;
  items?: Array<{
    id: string;
    animalId: string | null;
    description: string;
    weightKg: number | string | null;
    unitPrice: number | string;
    totalAmount: number | string;
  }>;
}

export interface ProfitabilityKpis {
  ytdRevenue: number;
  ytdExpense: number;
  ytdProfit: number;
  profitMarginPercent: number | null;
  revenueByType: Record<string, number>;
  salesCount: number;
  animalsSold: number;
}

export interface CreateSaleInput {
  farmId: string;
  counterpartyId?: string;
  saleType: SaleType;
  saleDate: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  /** El servidor recalcula el total; se envía por compatibilidad del formulario. */
  totalAmount: number;
  /** Tarifa de IVA en porcentaje. El monto lo deriva el servidor. */
  taxRate?: number;
  paymentTermDays?: number;
  paymentMethod?: string;
  invoiceNumber?: string;
  notes?: string;
  items?: SaleItem[];
}

export function useSales(params: {
  farmId?: string;
  saleType?: SaleType;
  from?: string;
  to?: string;
} = {}) {
  return useQuery({
    queryKey: ['sales', params],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Sale[]; meta: unknown } }>('/sales', { params })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function useProfitability(farmId?: string) {
  return useQuery({
    queryKey: ['profitability', farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: ProfitabilityKpis }>('/sales/profitability', { params: { farmId } })
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}

/**
 * Registrar venta, también sin señal: la leche se le vende al carro que pasa
 * por la finca, no en la oficina. Se encola entera y sube con su id, así un
 * reintento no la cobra dos veces (idempotencia del API).
 */
export function useCreateSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateSaleInput) =>
      offlineCapablePost('/sales', dto, {
        label: `Venta ${formatCurrency(dto.totalAmount ?? 0)}`,
        invalidate: ['sales', 'profitability', 'animals', 'animal', 'financial-movements', 'cashflow'],
      }),
    onSuccess: (res) => {
      if (isQueued(res)) toast.ok('Venta guardada sin señal. Se manda sola al reconectar.');
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['profitability'] });
      qc.invalidateQueries({ queryKey: ['animals'] });
      qc.invalidateQueries({ queryKey: ['financial-movements'] });
      qc.invalidateQueries({ queryKey: ['cashflow'] });
    },
  });
}

export function useDeleteSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/sales/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['profitability'] });
    },
  });
}
