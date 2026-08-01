import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type EventCategory = 'CICLO_VIDA' | 'SANITARIO' | 'REPRODUCTIVO' | 'PRODUCTIVO' | 'MANEJO';

export interface TimelineEntry {
  id: string;
  sequence: number | null;
  eventType: string;
  category: EventCategory;
  icon: string;
  title: string;
  summary: string;
  occurredAt: string;
  recordedAt: string;
  source: string;
  actorId: string | null;
  notes: string | null;
  corrected: boolean;
  data: Record<string, unknown>;
}

export interface ClinicalHistory {
  animal: {
    id: string;
    name: string | null;
    officialTag: string | null;
    privateTag: string | null;
    breed: string | null;
    sex: string;
    birthDate: string | null;
    farmId: string;
  };
  derivedState: Record<string, unknown>;
  totalEvents: number;
  eventsByCategory: Record<string, number>;
  timeline: TimelineEntry[];
  nextCursor: number | null;
}

export interface ChainVerification {
  animalId: string;
  events: number;
  intact: boolean;
  broken: { sequence: number; reason: string }[];
}

const get = <T,>(url: string) => apiClient.get<{ data: T }>(url).then((r) => r.data.data);

export function useClinicalHistory(animalId?: string) {
  return useQuery({
    queryKey: ['traceability', 'clinical-history', animalId],
    queryFn: () => get<ClinicalHistory>(`/traceability/animals/${animalId}/clinical-history`),
    enabled: !!animalId,
  });
}

export function useVerifyChain(animalId?: string) {
  return useQuery({
    queryKey: ['traceability', 'verify-chain', animalId],
    queryFn: () => get<ChainVerification>(`/traceability/animals/${animalId}/verify-chain`),
    enabled: !!animalId,
  });
}
