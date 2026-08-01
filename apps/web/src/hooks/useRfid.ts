import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface ResolveResult {
  outcome: 'RESOLVED' | 'UNKNOWN_TAG' | 'UNASSIGNED' | 'DUPLICATE' | 'INVALID';
  readEventId: string | null;
  animalId: string | null;
  tagId: string | null;
  deduplicated: boolean;
  sideEffects: string[];
}

export interface RfidSummary {
  activeTags: number;
  readers: number;
  readersOnline: number;
  openAlerts: number;
  reads24h: number;
}

export interface RfidReader {
  id: string;
  name: string;
  vendor: string;
  captureMethod: string;
  mountType: string;
  status: string;
  lastHeartbeatAt: string | null;
  location?: { name: string; purpose: string } | null;
}

const get = <T,>(url: string) => apiClient.get<{ data: T }>(url).then((r) => r.data.data);

// Listas con sobre { data, meta }: desempaqueta a array (mismo contrato que `get` para el consumidor).
const getList = <T,>(url: string) => apiClient.get<{ data: { data: T[]; meta: unknown } }>(url).then((r) => r.data.data.data);

export function useRfidResolve() {
  return useMutation({
    mutationFn: (epc: string) =>
      apiClient.post<{ data: ResolveResult }>('/rfid/resolve', { epc }).then((r) => r.data.data),
  });
}

export function useRfidSummary() {
  return useQuery({ queryKey: ['rfid', 'summary'], queryFn: () => get<RfidSummary>('/rfid/analytics/summary') });
}

export function useRfidReaders() {
  return useQuery({ queryKey: ['rfid', 'readers'], queryFn: () => getList<RfidReader>('/rfid/readers') });
}

export function useRfidReadsPerDay(days = 30) {
  return useQuery({
    queryKey: ['rfid', 'reads-per-day', days],
    queryFn: () => get<{ day: string; count: number }[]>(`/rfid/analytics/reads-per-day?days=${days}`),
  });
}

export function useRfidMostDetected(days = 30) {
  return useQuery({
    queryKey: ['rfid', 'most-detected', days],
    queryFn: () => get<{ animalId: string; label: string; reads: number }[]>(`/rfid/analytics/most-detected?days=${days}`),
  });
}

export interface RfidAlert {
  id: string;
  type: string;
  message: string;
}

export function useRfidAlerts() {
  return useQuery({ queryKey: ['rfid', 'alerts'], queryFn: () => getList<RfidAlert>('/rfid/alerts') });
}

export function useAssignTag() {
  return useMutation({
    mutationFn: (dto: { epc: string; animalId: string; tagType: string }) =>
      apiClient.post('/rfid/tags/assign', dto).then((r) => r.data.data),
  });
}
