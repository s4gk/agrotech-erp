import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type PeritajeFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'select'
  | 'boolean'
  | 'photo';

export interface PeritajeField {
  name: string;
  label: string;
  type: PeritajeFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  helpText?: string;
}

export interface PeritajeSection {
  title: string;
  fields: PeritajeField[];
}

export interface PeritajeSchema {
  id: string;
  organizationId: string | null;
  name: string;
  peritajeType: string;
  description: string | null;
  version: number;
  sections: PeritajeSection[];
  isActive: boolean;
}

export type PeritajeStatus = 'DRAFT' | 'COMPLETED' | 'SIGNED' | 'CANCELLED';

export interface PeritajePhoto {
  dataUrl: string;
  caption?: string;
  addedAt?: string;
}

export interface Peritaje {
  id: string;
  farmId: string | null;
  animalId: string | null;
  schemaId: string;
  schema?: PeritajeSchema;
  peritajeNumber: string;
  peritoName: string;
  peritoTaxId: string | null;
  peritajeDate: string;
  responses: Record<string, unknown>;
  photos: PeritajePhoto[];
  signature: string | null;
  status: PeritajeStatus;
  notes: string | null;
  createdAt: string;
}

export interface CreatePeritajeInput {
  schemaId: string;
  farmId?: string;
  animalId?: string;
  peritajeNumber: string;
  peritoName: string;
  peritoTaxId?: string;
  peritajeDate: string;
  responses: Record<string, unknown>;
  photos?: PeritajePhoto[];
  signature?: string;
  status?: PeritajeStatus;
  notes?: string;
}

export interface UpdatePeritajeInput {
  responses?: Record<string, unknown>;
  photos?: PeritajePhoto[];
  signature?: string;
  status?: PeritajeStatus;
  notes?: string;
}

export function usePeritajeSchemas() {
  return useQuery({
    queryKey: ['peritaje-schemas'],
    queryFn: () =>
      apiClient
        .get<{ data: { data: PeritajeSchema[]; meta: unknown } }>('/peritajes/schemas')
        .then((r) => r.data.data.data),
    staleTime: 5 * 60_000,
  });
}

export function usePeritajes(params: { farmId?: string; animalId?: string } = {}) {
  return useQuery({
    queryKey: ['peritajes', params],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Peritaje[]; meta: unknown } }>('/peritajes', { params })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function usePeritaje(id: string | null) {
  return useQuery({
    queryKey: ['peritaje', id],
    queryFn: () =>
      apiClient
        .get<{ data: Peritaje }>(`/peritajes/${id}`)
        .then((r) => r.data.data),
    enabled: !!id,
  });
}

export function useNextPeritajeNumber(enabled = false) {
  return useQuery({
    queryKey: ['next-peritaje-number'],
    queryFn: () =>
      apiClient
        .get<{ data: { suggested: string } }>('/peritajes/next-number')
        .then((r) => r.data.data),
    enabled,
    staleTime: 0,
  });
}

export function useCreatePeritaje() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreatePeritajeInput) => apiClient.post('/peritajes', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['peritajes'] });
      qc.invalidateQueries({ queryKey: ['next-peritaje-number'] });
    },
  });
}

export function useUpdatePeritaje() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & UpdatePeritajeInput) =>
      apiClient.patch(`/peritajes/${id}`, dto),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['peritajes'] });
      qc.invalidateQueries({ queryKey: ['peritaje', vars.id] });
    },
  });
}

export function useDeletePeritaje() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/peritajes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['peritajes'] }),
  });
}
