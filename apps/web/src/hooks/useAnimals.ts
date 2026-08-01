import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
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

export function useDeleteAnimal(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (animalId: string) =>
      apiClient.delete(`/farms/${farmId}/animals/${animalId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['animals', farmId] }),
  });
}
