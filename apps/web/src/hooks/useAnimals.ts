import { queryOptions, useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { isQueued, nuevoId, offlineCapablePatch, offlineCapablePost } from '@/lib/offline-queue';
import type { Animal, AnimalDetail, AnimalFormData } from '@/types/animal.types';

interface AnimalsResponse {
  data: Animal[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

interface AnimalsFilters {
  page?: number;
  limit?: number;
  search?: string;
  sex?: string;
  status?: string;
  /** UUID del potrero, o 'SIN_POTRERO' para los que no están en ninguno. */
  paddockId?: string;
}

/** Motivos por los que un animal sale del hato. Las etiquetas viven en animal.types. */
export type ExitReason = NonNullable<Animal['exitReason']>;

export interface TransferResult {
  moved: number;
  alreadyThere: number;
  toPaddockId: string | null;
}

export interface AnimalMovement {
  id: string;
  movedAt: string;
  reason: string | null;
  notes: string | null;
  fromPaddock: { id: string; name: string } | null;
  toPaddock: { id: string; name: string } | null;
}

export interface ImportRowSummary {
  linea: number;
  estado: 'NUEVO' | 'DUPLICADO_EN_FINCA' | 'DUPLICADO_EN_ARCHIVO' | 'ERROR';
  errores: string[];
  avisos: string[];
  animal: Partial<Animal> & { paddockName?: string };
}

export interface ImportSummary {
  confirmado: boolean;
  creados: number;
  total: number;
  nuevos: number;
  duplicadosEnFinca: number;
  duplicadosEnArchivo: number;
  conErrores: number;
  columnasIgnoradas: string[];
  filas: ImportRowSummary[];
}

export function useAnimals(farmId: string, filters: AnimalsFilters = {}) {
  return useQuery({
    queryKey: ['animals', farmId, filters],
    queryFn: () =>
      apiClient
        .get<{ data: AnimalsResponse }>(`/farms/${farmId}/animals`, { params: filters })
        .then((r) => r.data.data),
    enabled: !!farmId,
    staleTime: 30_000,
  });
}

// Hato completo de la finca para inventario offline + búsqueda client-side.
// La API limita limit<=200, así que recorre páginas y acumula. gcTime largo
// para que el snapshot persistido en IndexedDB sobreviva entre sesiones offline.
export function useHerd(farmId: string) {
  return useQuery(herdQuery(farmId));
}

/** Opciones de la consulta del hato (las usa también «Descargar finca»). */
export function herdQuery(farmId: string) {
  return queryOptions({
    queryKey: ['animals', farmId, { all: true }],
    queryFn: async () => {
      const all: Animal[] = [];
      let page = 1;
      const MAX_PAGES = 50; // tope 50 * 200 = 10.000 animales
      while (page <= MAX_PAGES) {
        const res = await apiClient
          .get<{ data: AnimalsResponse }>(`/farms/${farmId}/animals`, {
            params: { page, limit: 200 },
          })
          .then((r) => r.data.data);
        all.push(...res.data);
        if (!res.meta.hasNextPage) break;
        page++;
      }
      return all;
    },
    enabled: !!farmId,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 60 * 24 * 7,
  });
}

export function useAnimal(farmId: string, animalId: string) {
  return useQuery({
    queryKey: ['animal', farmId, animalId],
    queryFn: () =>
      apiClient
        .get<{ data: AnimalDetail }>(`/farms/${farmId}/animals/${animalId}`)
        .then((r) => r.data.data),
    enabled: !!farmId && !!animalId,
    gcTime: 1000 * 60 * 60 * 24 * 7,
  });
}

/**
 * Ficha armada con lo que trae el hato descargado, para cuando no hay señal y
 * esa ficha nunca se abrió: el lector la abre en la manga y «Animal no
 * encontrado» no sirve de nada. Lleva lo esencial (chapeta, estado, potrero,
 * peso, retiros) y sin eventos, fotos ni traslados.
 */
export function animalDesdeHato(qc: QueryClient, farmId: string, animalId: string): AnimalDetail | undefined {
  const a = qc.getQueryData<Animal[]>(herdQuery(farmId).queryKey)?.find((x) => x.id === animalId);
  if (!a) return undefined;
  return {
    ...a,
    sire: a.sire ? { ...a.sire, breed: null } : null,
    dam: a.dam ? { ...a.dam, breed: null } : null,
    events: [],
    photos: [],
    movements: [],
  };
}

// ─── Altas y cambios sin señal ───────────────────────────────────────────────
//
// Lo que se apunta sin señal tiene que VERSE en el teléfono enseguida: si el
// ternero recién apuntado no aparece en el buscador, no hay forma de pesarlo,
// y el ganadero lo apunta otra vez. Por eso, al encolar, se toca a mano la
// caché del hato; cuando la cola sube, se invalida y manda el servidor.

const herdKey = (farmId: string) => ['animals', farmId, { all: true }] as const;

/** Mete (o reemplaza) un animal en la caché del hato completo. */
export function ponerEnHato(qc: QueryClient, farmId: string, animal: Animal) {
  qc.setQueryData<Animal[]>(herdKey(farmId), (prev) =>
    prev ? [...prev.filter((a) => a.id !== animal.id), animal] : [animal],
  );
}

function cambiarEnHato(
  qc: QueryClient,
  farmId: string,
  animalId: string,
  cambios: Partial<Omit<Animal, 'sire' | 'dam'>>,
) {
  qc.setQueryData<Animal[]>(herdKey(farmId), (prev) =>
    prev?.map((a) => (a.id === animalId ? { ...a, ...cambios } : a)),
  );
  qc.setQueryData<AnimalDetail>(['animal', farmId, animalId], (prev) => (prev ? { ...prev, ...cambios } : prev));
}

/** Animal provisional con lo mínimo para que el buscador y las listas lo pinten. */
export function animalProvisional(farmId: string, id: string, dto: AnimalFormData): Animal {
  return {
    id,
    officialTag: dto.officialTag ?? null,
    privateTag: dto.privateTag ?? null,
    name: dto.name ?? null,
    breed: dto.breed ?? null,
    sex: dto.sex,
    birthDate: dto.birthDate ?? null,
    color: dto.color ?? null,
    marks: dto.marks ?? null,
    brandMark: dto.brandMark ?? null,
    femaleStatus: dto.femaleStatus ?? null,
    maleStatus: dto.maleStatus ?? null,
    isActive: true,
    currentWeightKg: null,
    dailyWeightGainKg: null,
    milkWithholdUntil: null,
    meatWithholdUntil: null,
    farmId,
    organizationId: '',
    createdAt: new Date().toISOString(),
    sire: null,
    dam: null,
    paddock: null,
    exitReason: null,
    exitDate: null,
    exitNotes: null,
    _count: { events: 0 },
  };
}

/**
 * Alta de animal, también sin señal. El id lo genera el teléfono: así su
 * pesaje o su vacuna se encolan detrás, colgados de ese id, y la cola no los
 * manda antes que el alta (ver offline-queue).
 */
export async function crearAnimal(qc: QueryClient, farmId: string, dto: AnimalFormData) {
  const id = nuevoId();
  const res = await offlineCapablePost<{ data: Animal }>(`/farms/${farmId}/animals`, { ...dto, id }, {
    label: `Alta de ${dto.officialTag || dto.name || 'animal'}`,
    invalidate: ['animals', 'animal'],
    provisionalId: id,
  });
  if (isQueued(res)) {
    const animal = animalProvisional(farmId, id, dto);
    ponerEnHato(qc, farmId, animal);
    return { animal, queued: true as const };
  }
  return { animal: res.data, queued: false as const };
}

export function useCreateAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: AnimalFormData) => crearAnimal(qc, farmId, dto),
    onSuccess: (r) => {
      if (!r.queued) qc.invalidateQueries({ queryKey: ['animals', farmId] });
    },
  });
}

/**
 * Editar el animal (incluido el cambio de estado: preñada, seca, horra…).
 * Sin señal se encola; dos ediciones seguidas del mismo animal se fusionan
 * en una sola (coalesceKey), sin perder ningún campo.
 */
export function useUpdateAnimal(farmId: string, animalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dto: Partial<AnimalFormData>) => {
      const res = await offlineCapablePatch<{ data: Animal }>(`/farms/${farmId}/animals/${animalId}`, dto, {
        label: dto.femaleStatus || dto.maleStatus ? 'Cambio de estado' : 'Edición de animal',
        invalidate: ['animals', 'animal'],
        coalesceKey: `animal:${animalId}`,
      });
      if (isQueued(res)) {
        cambiarEnHato(qc, farmId, animalId, dto as Partial<Omit<Animal, 'sire' | 'dam'>>);
        return { queued: true as const };
      }
      return res.data;
    },
    onSuccess: (r) => {
      if ('queued' in r) return;
      qc.invalidateQueries({ queryKey: ['animals', farmId] });
      qc.invalidateQueries({ queryKey: ['animal', farmId, animalId] });
    },
  });
}

/**
 * Traslada animales de potrero. Sirve para uno y para ochenta: la pantalla de
 * animales manda la selección entera y el traslado es todo o nada.
 *
 * Va por la cola offline porque trasladar es lo que se hace EN el potrero, que
 * es justo donde no hay señal.
 */
export function useTransferAnimals(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: {
      animalIds: string[];
      toPaddockId: string | null;
      reason?: string;
      movedAt?: string;
    }) =>
      offlineCapablePost<{ data: TransferResult }>(`/farms/${farmId}/animals/transfer`, dto, {
        label: `Traslado de ${dto.animalIds.length} ${dto.animalIds.length === 1 ? 'animal' : 'animales'}`,
        invalidate: ['animals', 'paddocks'],
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animals', farmId] });
      qc.invalidateQueries({ queryKey: ['paddocks'] });
    },
  });
}

export function useAnimalMovements(farmId: string, animalId?: string) {
  return useQuery({
    queryKey: ['animal', farmId, animalId, 'movements'],
    queryFn: () =>
      apiClient
        .get<{ data: AnimalMovement[] }>(`/farms/${farmId}/animals/${animalId}/movements`)
        .then((r) => r.data.data),
    enabled: !!farmId && !!animalId,
  });
}

/**
 * Da de baja al animal DEJANDO EL MOTIVO. Sustituye a useDeleteAnimal.
 * Encolable: la muerte de un animal se apunta en el potrero, sin señal.
 */
export function useExitAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      animalId,
      ...dto
    }: {
      animalId: string;
      reason: ExitReason;
      exitDate?: string;
      notes?: string;
    }) => {
      const res = await offlineCapablePost<{ data: Animal }>(`/farms/${farmId}/animals/${animalId}/exit`, dto, {
        label: 'Baja de animal',
        invalidate: ['animals', 'animal', 'paddocks'],
      });
      if (isQueued(res)) {
        cambiarEnHato(qc, farmId, animalId, { isActive: false, exitReason: dto.reason });
        return { queued: true as const };
      }
      return res.data;
    },
    onSuccess: (r) => {
      if ('queued' in r) return;
      qc.invalidateQueries({ queryKey: ['animals', farmId] });
      qc.invalidateQueries({ queryKey: ['paddocks'] });
    },
  });
}

/**
 * Importa un archivo de hato. Con `confirm: false` (lo normal la primera vez)
 * NO escribe nada: devuelve el resumen para que el ganadero vea qué va a entrar
 * antes de decir que sí.
 */
export function useImportAnimals(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: {
      content: string;
      filename?: string;
      format?: 'CSV' | 'XLSX';
      confirm?: boolean;
    }) =>
      apiClient
        .post<{ data: ImportSummary }>(`/farms/${farmId}/animals/import`, dto)
        .then((r) => r.data.data),
    onSuccess: (res) => {
      if (res.confirmado) qc.invalidateQueries({ queryKey: ['animals', farmId] });
    },
  });
}

export interface AnimalPhoto {
  id: string;
  url: string;
  isPrimary: boolean;
  createdAt: string;
}

/**
 * Sube la foto del animal. La imagen ya viene reducida del navegador
 * (`lib/image.ts`); aquí solo viaja como data URL, igual que las de peritajes.
 *
 * NO va por la cola sin señal a propósito: una foto de 300 KB por entrada
 * llenaría IndexedDB en una tarde de trabajo sin cobertura, y perder la foto
 * duele mucho menos que perder un pesaje.
 */
export function useAddAnimalPhoto(farmId: string, animalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { dataUrl: string; isPrimary?: boolean }) =>
      apiClient
        .post<{ data: AnimalPhoto }>(`/farms/${farmId}/animals/${animalId}/photos`, dto)
        .then((r) => r.data.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['animal', farmId, animalId] });
    },
  });
}

/** @deprecated Usa `useExitAnimal`: da de baja sin dejar constancia del motivo. */
export function useDeleteAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (animalId: string) =>
      apiClient.delete(`/farms/${farmId}/animals/${animalId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['animals', farmId] }),
  });
}
