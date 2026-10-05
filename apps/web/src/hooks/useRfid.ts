import { useCallback } from 'react';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { isOnline } from '@/lib/connectivity';
import { enqueueWrite, nuevoId, offlineCapablePost } from '@/lib/offline-queue';
import type { ConteoPayload } from '@/lib/rfid-modos';
import { normalizarEpc, resolverEpcLocal, type TagIndexEntry } from '@/lib/rfid-local';
import { useHerd } from '@/hooks/useAnimals';
import type { Animal } from '@/types/animal.types';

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

/**
 * Índice EPC → animal de las chapetas activas de la finca. Se persiste en el
 * teléfono (main.tsx) para que el lector funcione sin señal en la manga.
 */
export function useRfidTagIndex(farmId: string | undefined) {
  return useQuery(rfidTagIndexQuery(farmId));
}

export function rfidTagIndexQuery(farmId: string | undefined) {
  return queryOptions({
    queryKey: ['rfid', 'tag-index', farmId],
    queryFn: () => get<TagIndexEntry[]>(`/rfid/tags/index?farmId=${farmId}`),
    enabled: !!farmId,
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 60 * 24 * 7,
  });
}

export interface RfidResolution {
  animal: Animal | null;
  outcome: ResolveResult['outcome'];
  /** Se resolvió con lo descargado, sin preguntar al servidor. */
  local: boolean;
  /** La lectura quedó en la cola para auditarla al volver la señal. */
  queued: boolean;
}

/**
 * Lectura RFID encolada: el servidor la registra al subir (rastro de quién
 * pasó por la manga y cuándo) y, si la chapeta no la conoce, levanta la
 * alerta de chapeta desconocida igual que si se hubiera leído con señal.
 */
export function encolarLecturaRfid(epc: string, animalId: string | null) {
  const clientReadId = nuevoId();
  return enqueueWrite({
    endpoint: '/rfid/reads',
    payload: {
      epc: normalizarEpc(epc),
      rawValue: epc,
      source: 'USB_HID',
      operation: 'LOOKUP',
      occurredAt: new Date().toISOString(),
      clientReadId,
    },
    id: clientReadId,
    label: animalId ? `Lectura RFID ${normalizarEpc(epc)}` : `Chapeta desconocida ${normalizarEpc(epc)}`,
    invalidate: ['rfid'],
  });
}

/**
 * Resuelve una lectura del lector: primero en el teléfono (índice de chapetas
 * + hato descargados), y solo si ahí no está y hay señal, en el servidor.
 * Sin señal y sin encontrarla: la lectura se encola y la pantalla ofrece el
 * alta del animal con esa chapeta.
 */
export function useRfidResolver(farmId: string) {
  const { data: herd } = useHerd(farmId);
  const { data: index } = useRfidTagIndex(farmId);
  const resolve = useRfidResolve();

  return useCallback(
    async (epc: string): Promise<RfidResolution> => {
      const pool = herd ?? [];
      const local = resolverEpcLocal(epc, pool, index ?? []);
      if (local) {
        if (!isOnline()) await encolarLecturaRfid(epc, local.id);
        return { animal: local, outcome: 'RESOLVED', local: true, queued: !isOnline() };
      }
      if (isOnline()) {
        try {
          const res = await resolve.mutateAsync(epc);
          const animal = res.animalId ? (pool.find((a) => a.id === res.animalId) ?? null) : null;
          return { animal, outcome: res.outcome, local: false, queued: false };
        } catch (e) {
          // Con respuesta del servidor el error es real; sin respuesta, la
          // señal se cayó a mitad y se sigue como si no hubiera.
          if ((e as { response?: unknown })?.response) throw e;
        }
      }
      await encolarLecturaRfid(epc, null);
      return { animal: null, outcome: 'UNKNOWN_TAG', local: true, queued: true };
    },
    [herd, index, resolve],
  );
}

/**
 * Guarda el conteo del modo «Inventario». Se hace en el potrero, casi siempre
 * sin señal: va por la cola, y el `id` del conteo (generado en el teléfono)
 * hace que un reintento no lo duplique en el servidor.
 */
export function useGuardarConteo() {
  return useMutation({
    mutationFn: ({ payload, nombre }: { payload: ConteoPayload; nombre: string }) =>
      offlineCapablePost('/rfid/inventory-counts', payload, {
        label: `Conteo de ${nombre} (${payload.presentAnimalIds.length}/${payload.expectedCount})`,
        invalidate: ['rfid'],
      }),
  });
}
