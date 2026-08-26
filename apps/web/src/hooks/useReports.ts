import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { PaymentDirection } from '@/hooks/useReceivables';

export interface Period {
  from: string;
  to: string;
}

export interface IncomeStatementLine {
  category: string;
  amount: number;
  count: number;
  priorAmount: number;
  variation: number;
  variationPercent: number | null;
  sharePercent: number;
}

export interface IncomeStatementGroup {
  lines: IncomeStatementLine[];
  total: number;
  priorTotal: number;
}

export interface IncomeStatement {
  period: Period;
  comparedTo: Period;
  income: IncomeStatementGroup;
  expense: IncomeStatementGroup;
  profit: number;
  priorProfit: number;
  profitVariation: number;
  marginPercent: number | null;
  priorMarginPercent: number | null;
}

export interface KardexRow {
  id: string;
  txDate: string;
  type: 'IN' | 'OUT';
  reason: string | null;
  reference: string | null;
  quantityIn: number;
  quantityOut: number;
  unitPrice: number | null;
  value: number | null;
  balance: number;
}

export interface Kardex {
  supply: { id: string; name: string; unit: string; currentStock: number; minStock: number };
  period: Period;
  openingBalance: number;
  closingBalance: number;
  totalIn: number;
  totalOut: number;
  rows: KardexRow[];
}

export function useIncomeStatement(params: { from?: string; to?: string; farmId?: string }) {
  return useQuery({
    queryKey: ['income-statement', params],
    queryFn: () =>
      apiClient
        .get<{ data: IncomeStatement }>('/reports/income-statement', { params })
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}

export interface TaxLine {
  taxRate: number;
  documentCount: number;
  base: number;
  tax: number;
  total: number;
}

export interface TaxGroup {
  lines: TaxLine[];
  base: number;
  tax: number;
  total: number;
  documentCount: number;
}

export interface TaxSummary {
  period: Period;
  generated: TaxGroup;
  deductible: TaxGroup;
  balance: number;
  balanceLabel: string;
}

export function useTaxSummary(params: { from?: string; to?: string; farmId?: string }) {
  return useQuery({
    queryKey: ['tax-summary', params],
    queryFn: () =>
      apiClient
        .get<{ data: TaxSummary }>('/reports/tax-summary', { params })
        .then((r) => r.data.data),
    staleTime: 60_000,
  });
}

export function useKardex(supplyId: string | null, params: { from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: ['kardex', supplyId, params],
    queryFn: () =>
      apiClient
        .get<{ data: Kardex }>(`/reports/kardex/${supplyId}`, { params })
        .then((r) => r.data.data),
    enabled: !!supplyId,
    staleTime: 30_000,
  });
}

/**
 * Descarga un reporte.
 *
 * No se puede usar un <a href> normal: la API va con Bearer token y el
 * navegador no lo adjunta en una navegación. Se pide como blob por el mismo
 * cliente autenticado y se dispara la descarga con un enlace efímero.
 */
export async function downloadReport(
  path: string,
  params: Record<string, string | undefined>,
  fallbackName: string,
) {
  const res = await apiClient.get(path, { params, responseType: 'blob' });

  // El backend manda el nombre real en Content-Disposition; si un proxy lo
  // borra, se cae al nombre sugerido por quien llama.
  const disposition = String(res.headers['content-disposition'] ?? '');
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? fallbackName;

  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
