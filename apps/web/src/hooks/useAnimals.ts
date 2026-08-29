import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { offlineCapablePost } from '@/lib/offline-queue';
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
  return useQuery({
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

export function useCreateAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: AnimalFormData) =>
      apiClient.post<{ data: Animal }>(`/farms/${farmId}/animals`, dto).then((r) => r.data.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['animals', farmId] }),
  });
}

export function useUpdateAnimal(farmId: string, animalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: Partial<AnimalFormData>) =>
      apiClient
        .patch<{ data: Animal }>(`/farms/${farmId}/animals/${animalId}`, dto)
        .then((r) => r.data.data),
    onSuccess: () => {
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

/** Da de baja al animal DEJANDO EL MOTIVO. Sustituye a useDeleteAnimal. */
export function useExitAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      animalId,
      ...dto
    }: {
      animalId: string;
      reason: ExitReason;
      exitDate?: string;
      notes?: string;
    }) =>
      apiClient
        .post<{ data: Animal }>(`/farms/${farmId}/animals/${animalId}/exit`, dto)
        .then((r) => r.data.data),
    onSuccess: () => {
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
