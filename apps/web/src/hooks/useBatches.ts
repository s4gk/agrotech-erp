import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type BatchType = 'FATTENING' | 'REPRODUCTIVE' | 'MILKING' | 'SANITARY' | 'QUARANTINE';

export interface Batch {
  id: string;
  code: string;
  name: string | null;
  batchType: BatchType;
  status: string;
  headCount: number;
  avgWeightKg: number | null;
  targetWeightKg: number | null;
  paddock?: { name: string } | null;
}

export interface BatchMember {
  id: string;
  animal: {
    id: string;
    name: string | null;
    officialTag: string | null;
    privateTag: string | null;
    sex: string;
    currentWeightKg: number | null;
  };
}

export interface BatchDetail extends Batch {
  memberships: BatchMember[];
}

export interface BatchMetrics {
  batch: { id: string; code: string; batchType: BatchType };
  common: {
    headCount: number;
    avgWeightKg: number | null;
    uniformityCv: number | null;
    avgGmd: number | null;
    withholdActive: number;
    batchAgeDays: number;
  };
  fattening?: any;
  reproductive?: any;
  milking?: any;
  sanitary?: any;
  quarantine?: any;
}

const get = <T,>(url: string) => apiClient.get<{ data: T }>(url).then((r) => r.data.data);

// Listas con sobre { data, meta }: desempaqueta a array (mismo contrato que `get` para el consumidor).
const getList = <T,>(url: string) => apiClient.get<{ data: { data: T[]; meta: unknown } }>(url).then((r) => r.data.data.data);

export function useBatches(farmId?: string, type?: string) {
  return useQuery(batchesQuery(farmId, type));
}

/** Opciones exportadas para que «Descargar finca» llene la misma caché. */
export function batchesQuery(farmId?: string, type?: string) {
  return queryOptions({
    queryKey: ['batches', farmId, type],
    queryFn: () =>
      getList<Batch>(`/batches?${farmId ? `farmId=${farmId}` : ''}${type ? `&type=${type}` : ''}`),
    enabled: !!farmId,
  });
}

export function useBatch(batchId: string | null) {
  return useQuery(batchQuery(batchId));
}

/** Lote con sus animales (lo que espera el inventario por lote). */
export function batchQuery(batchId: string | null) {
  return queryOptions({
    queryKey: ['batch', batchId],
    queryFn: () => get<BatchDetail>(`/batches/${batchId}`),
    enabled: !!batchId,
  });
}

export function useBatchMetrics(batchId: string | null) {
  return useQuery({
    queryKey: ['batch-metrics', batchId],
    queryFn: () => get<BatchMetrics>(`/batches/${batchId}/metrics`),
    enabled: !!batchId,
  });
}

export function useBatchHistory(batchId: string | null) {
  return useQuery({
    queryKey: ['batch-history', batchId],
    queryFn: () => getList<any>(`/batches/${batchId}/history`),
    enabled: !!batchId,
  });
}

export function useCreateBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: Record<string, unknown>) =>
      apiClient.post('/batches', dto).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['batches'] }),
  });
}

export function useBatchIntake() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, animalIds }: { batchId: string; animalIds: string[] }) =>
      apiClient.post(`/batches/${batchId}/intake`, { animalIds }).then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batches'] });
      qc.invalidateQueries({ queryKey: ['batch'] });
    },
  });
}

export function useBatchTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, animalIds, toBatchId }: { batchId: string; animalIds: string[]; toBatchId: string }) =>
      apiClient.post(`/batches/${batchId}/transfer`, { animalIds, toBatchId }).then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batches'] });
      qc.invalidateQueries({ queryKey: ['batch'] });
    },
  });
}

export function useBatchWeighing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, ...body }: { batchId: string } & Record<string, unknown>) =>
      apiClient.post(`/batches/${batchId}/weighing`, body).then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['batch'] });
      qc.invalidateQueries({ queryKey: ['batch-metrics'] });
    },
  });
}

export function useBatchVaccination() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, ...body }: { batchId: string } & Record<string, unknown>) =>
      apiClient.post(`/batches/${batchId}/vaccination`, body).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['batch'] }),
  });
}
