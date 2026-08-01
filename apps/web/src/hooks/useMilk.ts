import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface MilkingSession {
  id: string;
  sessionDate: string;
  shift: 'AM' | 'PM' | 'THIRD';
  status: 'OPEN' | 'CLOSED' | 'VOID';
  totalLiters: number | null;
  cowsMilked: number | null;
  milker?: { fullName: string } | null;
  _count?: { records: number };
}

export interface FarmProductionRow {
  period: string;
  totalLiters: number;
  cowsMilked?: number;
  cowsDry?: number;
  avgPerCow: number;
  avgDailyLiters?: number;
  days?: number;
}

export interface LactationStatus {
  lactating: number;
  dry: number;
  avgDim: number;
}

export interface LactationCurve {
  lactation: any;
  points: { dim: number; liters: number }[];
  wood: { a: number; b: number; c: number; r2: number; n: number } | null;
  curve: { dim: number; liters: number }[];
  peak: { peakDim: number; peakLiters: number } | null;
  projected305: number | null;
  lowConfidence: boolean;
}

export interface MilkerRow {
  milkerId: string | null;
  milkerName: string;
  totalLiters: number;
  records: number;
  avgPerRecord: number;
}

export interface QualitySettlement {
  basePrice: number;
  adjustments: { factor: string; perLiter: number }[];
  finalPricePerLiter: number;
  totalAmount: number;
  penalized: boolean;
}

const get = <T,>(url: string) => apiClient.get<{ data: T }>(url).then((r) => r.data.data);

// Listas con sobre { data, meta }: desempaqueta a array (mismo contrato que `get` para el consumidor).
const getList = <T,>(url: string) => apiClient.get<{ data: { data: T[]; meta: unknown } }>(url).then((r) => r.data.data.data);

export function useLactationStatus(farmId?: string) {
  return useQuery({
    queryKey: ['milk', 'lactation-status', farmId],
    queryFn: () => get<LactationStatus>(`/milk/farms/${farmId}/lactation-status`),
    enabled: !!farmId,
  });
}

export function useFarmProduction(farmId?: string, period: 'daily' | 'monthly' | 'annual' = 'daily') {
  return useQuery({
    queryKey: ['milk', 'production', farmId, period],
    queryFn: () => get<FarmProductionRow[]>(`/milk/farms/${farmId}/production?period=${period}`),
    enabled: !!farmId,
  });
}

export function useSessions(farmId?: string) {
  return useQuery({
    queryKey: ['milk', 'sessions', farmId],
    queryFn: () => getList<MilkingSession>(`/milk/farms/${farmId}/sessions`),
    enabled: !!farmId,
  });
}

export function useByMilker(farmId?: string) {
  return useQuery({
    queryKey: ['milk', 'by-milker', farmId],
    queryFn: () => get<MilkerRow[]>(`/milk/farms/${farmId}/by-milker`),
    enabled: !!farmId,
  });
}

export function useLactationCurve(lactationId: string | null) {
  return useQuery({
    queryKey: ['milk', 'curve', lactationId],
    queryFn: () => get<LactationCurve>(`/milk/lactations/${lactationId}/curve`),
    enabled: !!lactationId,
  });
}

export interface LactationSummary {
  id: string;
  lactationNumber: number;
  status: string;
}

export function useAnimalLactations(animalId: string | null) {
  return useQuery({
    queryKey: ['milk', 'lactations', animalId],
    queryFn: () => getList<LactationSummary>(`/milk/animals/${animalId}/lactations`),
    enabled: !!animalId,
  });
}

export function useOpenSession(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { sessionDate: string; shift: string; milkerId?: string }) =>
      apiClient.post('/milk/sessions', { farmId, ...dto }).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

export function useAddRecords() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, records }: { sessionId: string; records: { animalId: string; liters: number }[] }) =>
      apiClient.post(`/milk/sessions/${sessionId}/records`, { records }).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

export function useCloseSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiClient.post(`/milk/sessions/${sessionId}/close`, {}).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

export function useOpenLactation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { animalId: string; calvingDate: string }) =>
      apiClient.post('/milk/lactations', dto).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

export function useRegisterTank(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: Record<string, unknown>) =>
      apiClient.post('/milk/quality/tank', { farmId, ...dto }).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

export function useSettleQuality() {
  return useMutation({
    mutationFn: (dto: Record<string, unknown>) =>
      apiClient.post<{ data: { settlement: QualitySettlement } }>('/milk/quality/settle', dto).then((r) => r.data.data),
  });
}
