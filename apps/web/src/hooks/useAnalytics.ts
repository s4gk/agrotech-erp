import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface FarmKpis {
  farmId: string;
  totalAnimals: number;
  females: number;
  males: number;
  pregnant: number;
  lactating: number;
  calvesYtd: number;
  birthsLast12m: number;
  avgDailyGainKg: number | null;
  totalWeightKg: number | null;
  avgCalvingInterval: number | null;
  incomeYtd: number;
  expenseYtd: number;
  netYtd: number;
  milkSalesYtd: number;
}

export interface ExecutiveDashboard {
  totals: Omit<FarmKpis, 'farmId'> & { pregnancyRate: number };
  farms: Array<{ id: string; name: string; kpis: FarmKpis }>;
}

export interface MonthPoint {
  month: string;
  avgDays?: number;
  count?: number;
}

export interface ReproductiveSeries {
  calvingInterval: MonthPoint[];
  openDays: MonthPoint[];
  birthsSeries: Array<{ month: string; count: number }>;
}

export interface ProductiveSeries {
  gmdSeries: Array<{ month: string; avgGmd: number; samples: number }>;
  gmdProjection: Array<{ index: number; value: number }>;
  milkSeries: Array<{ month: string; liters: number; amount: number }>;
  lactationCurve: Array<{ day: number; liters: number }>;
  lactationParams: { a: number; b: number; c: number; peakDay: number; peakLiters: number; total305: number };
}

export interface FarmComparisonRow {
  farmId: string;
  name: string;
  farmType: string;
  hectares: number | null;
  totalAnimals: number;
  stockingRate: number | null;
  pregnancyRate: number;
  avgDailyGainKg: number | null;
  avgCalvingInterval: number | null;
  netYtd: number;
  milkSalesYtd: number;
}

const get = <T>(path: string, params?: Record<string, unknown>) =>
  apiClient.get<{ data: T }>(path, { params }).then((r) => r.data.data);

export function useExecutiveDashboard(farmId?: string) {
  return useQuery({
    queryKey: ['analytics-dashboard', farmId ?? 'all'],
    queryFn: () => get<ExecutiveDashboard>('/analytics/dashboard', { farmId }),
    staleTime: 30_000,
  });
}

export function useKpiTrend(params: { farmId?: string; days?: number } = {}) {
  return useQuery({
    queryKey: ['analytics-trend', params],
    queryFn: () =>
      get<Array<{ date: string; totalAnimals: number; netYtd: number; milkSalesYtd: number; calvesYtd: number }>>(
        '/analytics/trend',
        params,
      ),
    staleTime: 30_000,
  });
}

export function useReproductiveSeries(farmId?: string) {
  return useQuery({
    queryKey: ['analytics-reproductive', farmId ?? 'all'],
    queryFn: () => get<ReproductiveSeries>('/analytics/reproductive', { farmId }),
    staleTime: 30_000,
  });
}

export function useProductiveSeries(farmId?: string) {
  return useQuery({
    queryKey: ['analytics-productive', farmId ?? 'all'],
    queryFn: () => get<ProductiveSeries>('/analytics/productive', { farmId }),
    staleTime: 30_000,
  });
}

export function useFarmComparison() {
  return useQuery({
    queryKey: ['analytics-comparison'],
    queryFn: () => get<FarmComparisonRow[]>('/analytics/comparison'),
    staleTime: 30_000,
  });
}

export function useRecomputeKpis() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.post('/analytics/recompute'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['analytics-trend'] });
      qc.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    },
  });
}
