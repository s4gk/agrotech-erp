import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type PaymentDirection = 'INBOUND' | 'OUTBOUND';
export type PaymentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'VOID';
export type PaymentMethodKind = 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD' | 'OTHER';

export interface AgingTotals {
  total: number;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
  overdue: number;
  overduePercent: number;
  counterpartyCount: number;
}

export interface AgingBucket extends Omit<AgingTotals, 'overdue' | 'overduePercent' | 'counterpartyCount'> {
  counterpartyId: string | null;
  legalName: string;
  docCount: number;
  oldestDueDate: string | null;
  daysOverdue: number;
}

export interface AgingReport {
  direction: PaymentDirection;
  asOf: string;
  totals: AgingTotals;
  buckets: AgingBucket[];
}

export interface ReceivablesSummary {
  receivable: AgingTotals;
  payable: AgingTotals;
  workingCapital: number;
  topDebtors: AgingBucket[];
}

export interface StatementDocument {
  id: string;
  dueDate: string | null;
  invoiceNumber: string | null;
  totalAmount: number | string;
  paidAmount: number | string;
  balance: number;
  paymentStatus: PaymentStatus;
  saleDate?: string;
  purchaseDate?: string;
  saleType?: string;
}

export interface Statement {
  counterparty: {
    id: string;
    legalName: string;
    taxId: string | null;
    kind: string;
    paymentTermDays: number;
    creditLimit: number | null;
  };
  receivable: number;
  payable: number;
  netBalance: number;
  creditAvailable: number | null;
  creditExceeded: boolean;
  openSales: StatementDocument[];
  openPurchases: StatementDocument[];
  payments: Payment[];
}

export interface Payment {
  id: string;
  counterpartyId: string;
  direction: PaymentDirection;
  amount: number | string;
  unallocated: number | string;
  paidAt: string;
  method: PaymentMethodKind;
  reference: string | null;
  notes: string | null;
  counterparty?: { id: string; legalName: string } | null;
  allocations: Array<{
    id: string;
    saleId: string | null;
    purchaseId: string | null;
    amount: number | string;
  }>;
}

export interface CreatePaymentInput {
  counterpartyId: string;
  direction: PaymentDirection;
  amount: number;
  paidAt: string;
  farmId?: string;
  method?: PaymentMethodKind;
  reference?: string;
  notes?: string;
  allocations?: Array<{ saleId?: string; purchaseId?: string; amount: number }>;
}

export function useReceivablesSummary(farmId?: string) {
  return useQuery({
    queryKey: ['receivables-summary', farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: ReceivablesSummary }>('/receivables/summary', { params: { farmId } })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

export function useAging(direction: PaymentDirection, farmId?: string) {
  return useQuery({
    queryKey: ['receivables-aging', direction, farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: AgingReport }>('/receivables/aging', { params: { direction, farmId } })
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

export function useStatement(counterpartyId: string | null) {
  return useQuery({
    queryKey: ['receivables-statement', counterpartyId],
    queryFn: () =>
      apiClient
        .get<{ data: Statement }>(`/receivables/statement/${counterpartyId}`)
        .then((r) => r.data.data),
    enabled: !!counterpartyId,
    staleTime: 15_000,
  });
}

export function useCreatePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreatePaymentInput) => apiClient.post('/receivables/payments', dto),
    onSuccess: () => {
      // Un abono mueve saldos, edades y estado de cuenta a la vez.
      qc.invalidateQueries({ queryKey: ['receivables-summary'] });
      qc.invalidateQueries({ queryKey: ['receivables-aging'] });
      qc.invalidateQueries({ queryKey: ['receivables-statement'] });
      qc.invalidateQueries({ queryKey: ['sales'] });
    },
  });
}
