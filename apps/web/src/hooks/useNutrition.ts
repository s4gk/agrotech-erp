import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface RequirementPreset {
  key: string;
  label: string;
  dmiKg: number;
  minTdnPct: number;
  minCpPct: number;
}

export interface FeedIngredient {
  id: string;
  name: string;
  dryMatterPct: number;
  tdnPct: number;
  crudeProteinPct: number;
  calciumPct: number | null;
  phosphorusPct: number | null;
  costPerKg: number;
  maxInclusionPct: number | null;
  notes: string | null;
}

export interface IngredientInput {
  name: string;
  dryMatterPct: number;
  tdnPct: number;
  crudeProteinPct: number;
  calciumPct?: number;
  phosphorusPct?: number;
  costPerKg: number;
  maxInclusionPct?: number;
  notes?: string;
}

export interface BalanceResult {
  feasible: boolean;
  message?: string;
  items: Array<{
    ingredientId: string;
    name: string;
    kgAsFed: number;
    kgDryMatter: number;
    pctOfDm: number;
    costPerDay: number;
  }>;
  totalCostPerDay: number;
  analysis: {
    dmKg: number;
    tdnPct: number;
    cpPct: number;
    caPct: number | null;
    pPct: number | null;
    required: { dmiKg: number; minTdnPct: number; minCpPct: number };
    meetsTdn: boolean;
    meetsCp: boolean;
  };
}

export interface BalanceInput {
  category?: string;
  dmiKg?: number;
  minTdnPct?: number;
  minCpPct?: number;
  ingredientIds?: string[];
}

const num = (v: unknown): number => (typeof v === 'string' ? parseFloat(v) : (v as number));
const numOrNull = (v: unknown): number | null => (v == null ? null : num(v));

export function useRequirements() {
  return useQuery({
    queryKey: ['nutrition-requirements'],
    queryFn: () =>
      apiClient.get<{ data: RequirementPreset[] }>('/nutrition/requirements').then((r) => r.data.data),
    staleTime: Infinity,
  });
}

export function useFeedIngredients() {
  return useQuery({
    queryKey: ['feed-ingredients'],
    queryFn: () =>
      apiClient.get<{ data: { data: FeedIngredient[]; meta: unknown } }>('/nutrition/ingredients').then((r) =>
        r.data.data.data.map((i) => ({
          ...i,
          dryMatterPct: num(i.dryMatterPct),
          tdnPct: num(i.tdnPct),
          crudeProteinPct: num(i.crudeProteinPct),
          calciumPct: numOrNull(i.calciumPct),
          phosphorusPct: numOrNull(i.phosphorusPct),
          costPerKg: num(i.costPerKg),
          maxInclusionPct: numOrNull(i.maxInclusionPct),
        })),
      ),
  });
}

export function useCreateIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: IngredientInput) =>
      apiClient.post('/nutrition/ingredients', dto).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed-ingredients'] }),
  });
}

export function useDeleteIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/nutrition/ingredients/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed-ingredients'] }),
  });
}

export function useBalanceRation() {
  return useMutation({
    mutationFn: (dto: BalanceInput) =>
      apiClient.post<{ data: BalanceResult }>('/nutrition/balance', dto).then((r) => r.data.data),
  });
}
