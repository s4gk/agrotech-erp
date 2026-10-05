import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { isQueued, nuevoId, offlineCapablePost, offlineCapablePatch } from '@/lib/offline-queue';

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

/** Un renglón guardado de la sesión: la vaca y sus litros. */
export interface MilkYieldRecordRow {
  id: string;
  animalId: string;
  liters: number | string;
  dim: number | null;
  animal?: { name: string | null; officialTag: string | null; privateTag: string | null };
}

export interface MilkingSessionDetail extends MilkingSession {
  farmId: string;
  records: MilkYieldRecordRow[];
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
  return useQuery(lactationStatusQuery(farmId));
}

export function lactationStatusQuery(farmId?: string) {
  return queryOptions({
    queryKey: ['milk', 'lactation-status', farmId],
    queryFn: () => get<LactationStatus>(`/milk/farms/${farmId}/lactation-status`),
    enabled: !!farmId,
  });
}

export function useFarmProduction(farmId?: string, period: 'daily' | 'monthly' | 'annual' = 'daily') {
  return useQuery(farmProductionQuery(farmId, period));
}

export function farmProductionQuery(farmId?: string, period: 'daily' | 'monthly' | 'annual' = 'daily') {
  return queryOptions({
    queryKey: ['milk', 'production', farmId, period],
    queryFn: () => get<FarmProductionRow[]>(`/milk/farms/${farmId}/production?period=${period}`),
    enabled: !!farmId,
  });
}

export function useSessions(farmId?: string) {
  return useQuery(sessionsQuery(farmId));
}

export function sessionsQuery(farmId?: string) {
  return queryOptions({
    queryKey: ['milk', 'sessions', farmId],
    queryFn: () => getList<MilkingSession>(`/milk/farms/${farmId}/sessions`),
    enabled: !!farmId,
  });
}

/**
 * Detalle de la sesión con sus renglones. Es lo que permite retomar un ordeño
 * a medias: al recargar la página los litros ya apuntados vuelven a la rejilla
 * en vez de quedarse solo en el servidor.
 */
export function useSession(sessionId: string | null) {
  return useQuery({
    queryKey: ['milk', 'session', sessionId],
    queryFn: () => get<MilkingSessionDetail>(`/milk/sessions/${sessionId}`),
    enabled: !!sessionId,
    staleTime: 10_000,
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

/**
 * Abre un turno de ordeño, también SIN señal.
 *
 * Antes abrir el turno exigía servidor porque los litros se cuelgan del id de
 * la sesión. Ahora el id lo genera el teléfono: la apertura se encola y los
 * litros se encolan detrás, colgados de ese id; la cola no los manda antes
 * que la apertura. Si al subir resulta que otro ordeñador ya había abierto ese
 * turno, el API devuelve el suyo y la cola reescribe los litros hacia él.
 *
 * Mientras no suba, el turno vive en la caché (lista y detalle) para que la
 * pantalla de Ordeño y el registro rápido lo encuentren abierto.
 */
export async function abrirTurno(
  qc: QueryClient,
  farmId: string,
  dto: { sessionDate: string; shift: string; milkerId?: string },
): Promise<{ id: string; queued: boolean }> {
  const id = nuevoId();
  const res = await offlineCapablePost<{ data: MilkingSession }>('/milk/sessions', { id, farmId, ...dto }, {
    label: `Apertura del turno ${dto.shift} del ${dto.sessionDate}`,
    invalidate: ['milk'],
    provisionalId: id,
  });
  if (!isQueued(res)) return { id: res.data.id, queued: false };

  const sesion: MilkingSession = {
    id,
    sessionDate: dto.sessionDate,
    shift: dto.shift as MilkingSession['shift'],
    status: 'OPEN',
    totalLiters: null,
    cowsMilked: null,
  };
  qc.setQueryData<MilkingSession[]>(['milk', 'sessions', farmId], (prev) => [sesion, ...(prev ?? [])]);
  qc.setQueryData<MilkingSessionDetail>(['milk', 'session', id], { ...sesion, farmId, records: [] });
  return { id, queued: true };
}

export function useOpenSession(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { sessionDate: string; shift: string; milkerId?: string }) =>
      abrirTurno(qc, farmId!, dto),
    onSuccess: (r) => {
      if (!r.queued) qc.invalidateQueries({ queryKey: ['milk'] });
    },
  });
}

export function useAddRecords() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, records }: { sessionId: string; records: { animalId: string; liters: number }[] }) =>
      offlineCapablePost(`/milk/sessions/${sessionId}/records`, { records }, {
        label: `Ordeño de ${records.length} ${records.length === 1 ? 'vaca' : 'vacas'}`,
        invalidate: ['milk'],
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['milk'] }),
  });
}

/**
 * Guarda el renglón de UNA vaca sin cerrar nada: crea si no existía, corrige si
 * ya estaba. Es lo que permite que el ordeño sobreviva a una recarga a la mitad.
 *
 * Sin señal se encola con `coalesceKey` por sesión+animal, así que corregir seis
 * veces los litros de la misma vaca deja UNA entrada, no seis.
 *
 * A propósito NO invalida nada al terminar: es la escritura más repetida de la
 * app (una por vaca, con el turno abierto) y recargar el tablero de leche
 * entero en cada renglón se traduce en treinta viajes de red donde hay dos
 * rayas de señal. El estado del renglón lo pinta la pantalla, y las cifras se
 * recalculan al cerrar el turno. Lo que se encoló sin señal sí invalida al
 * salir de la cola.
 */
export function usePatchRecord() {
  return useMutation({
    mutationFn: ({
      sessionId,
      animalId,
      liters,
    }: {
      sessionId: string;
      animalId: string;
      liters: number;
    }) =>
      offlineCapablePatch(
        `/milk/sessions/${sessionId}/records`,
        { records: [{ animalId, liters }] },
        {
          label: `${liters} L de una vaca`,
          invalidate: ['milk'],
          coalesceKey: `milk:${sessionId}:${animalId}`,
        },
      ),
  });
}

/**
 * Cerrar el turno, también sin señal: se encola DETRÁS de los litros (FIFO),
 * así el servidor cierra con todo apuntado. Sin señal no hay totales del
 * servidor; la pantalla muestra los suyos.
 */
export function useCloseSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const res = await offlineCapablePost<{ data: { totalLiters: number; cowsMilked: number } }>(
        `/milk/sessions/${sessionId}/close`,
        {},
        { label: 'Cierre del turno de ordeño', invalidate: ['milk'] },
      );
      if (isQueued(res)) {
        qc.setQueriesData<MilkingSession[]>({ queryKey: ['milk', 'sessions'] }, (prev) =>
          prev?.map((s) => (s.id === sessionId ? { ...s, status: 'CLOSED' } : s)),
        );
        return { queued: true as const };
      }
      return res.data;
    },
    onSuccess: (r) => {
      if (!('queued' in r)) qc.invalidateQueries({ queryKey: ['milk'] });
    },
  });
}

export function useOpenLactation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { animalId: string; calvingDate: string }) =>
      offlineCapablePost('/milk/lactations', dto, {
        label: 'Parto (apertura de lactancia)',
        invalidate: ['milk', 'animals'],
      }),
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
