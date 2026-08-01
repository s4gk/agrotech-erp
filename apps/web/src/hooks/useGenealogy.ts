import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface PedigreeNode {
  id: string | null;
  name: string | null;
  officialTag: string | null;
  privateTag: string | null;
  sex: string | null;
  breed: string | null;
  birthDate: string | null;
  sire: PedigreeNode | null;
  dam: PedigreeNode | null;
}

export interface Pedigree {
  tree: PedigreeNode;
  inbreeding: { coefficient: number; percent: number; ancestorsLoaded: number; complete: boolean };
}

export function usePedigree(animalId?: string, generations = 4) {
  return useQuery({
    queryKey: ['pedigree', animalId, generations],
    queryFn: () =>
      apiClient
        .get<{ data: Pedigree }>(`/genealogy/animals/${animalId}/pedigree`, { params: { generations } })
        .then((r) => r.data.data),
    enabled: !!animalId,
  });
}
