import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface SiniganRow {
  chapeta_oficial: string;
  chapeta_particular: string;
  raza: string;
  sexo: string;
  fecha_nacimiento: string;
  propietario: string;
  nit: string;
  finca: string;
  municipio: string;
  departamento: string;
  color: string;
  marca: string;
}

export interface SiniganResponse {
  meta: {
    organization: string | null;
    nit: string | null;
    cutoffDate: string;
    totalAnimals: number;
    generatedAt: string;
  };
  csv: string;
  rows: SiniganRow[];
}

export interface VaccinationReportRow {
  chapeta: string;
  sexo: string;
  vacuna: string;
  lote_biologico: string;
  dosis_ml: number | string;
  via: string;
  fecha: string;
  operario: string;
  finca: string;
  municipio: string;
}

export interface VaccinationReportResponse {
  meta: {
    vaccine: string | null;
    from: string | null;
    to: string | null;
    totalRecords: number;
    generatedAt: string;
  };
  csv: string;
  rows: VaccinationReportRow[];
}

export interface MovementGuide {
  id: string;
  guideNumber: string;
  guideDate: string;
  originFarmId: string;
  destinationName: string;
  destinationCity: string | null;
  destinationTaxId: string | null;
  transporter: string | null;
  transporterPlate: string | null;
  motive: string | null;
  animalIds: string[];
  headCount: number;
  status: 'DRAFT' | 'ISSUED' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';
  notes: string | null;
  createdAt: string;
}

export interface MovementGuideDetail extends MovementGuide {
  animals: Array<{
    id: string;
    officialTag: string | null;
    privateTag: string | null;
    name: string | null;
    breed: string | null;
    sex: 'MALE' | 'FEMALE';
    birthDate: string | null;
  }>;
}

export interface CreateMovementGuideInput {
  originFarmId: string;
  guideNumber: string;
  guideDate: string;
  destinationName: string;
  destinationCity?: string;
  destinationTaxId?: string;
  transporter?: string;
  transporterPlate?: string;
  motive?: string;
  animalIds: string[];
  headCount: number;
  notes?: string;
}

export function useSinigan(params: { farmId?: string; cutoffDate?: string } = {}, enabled = false) {
  return useQuery({
    queryKey: ['sinigan', params],
    queryFn: () =>
      apiClient
        .get<{ data: SiniganResponse }>('/compliance/sinigan', { params })
        .then((r) => r.data.data),
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useVaccinationReport(
  params: { vaccine?: string; from?: string; to?: string; farmId?: string } = {},
  enabled = false,
) {
  return useQuery({
    queryKey: ['vaccination-report', params],
    queryFn: () =>
      apiClient
        .get<{ data: VaccinationReportResponse }>('/compliance/vaccination-report', { params })
        .then((r) => r.data.data),
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useMovementGuides(farmId?: string) {
  return useQuery({
    queryKey: ['movement-guides', farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: { data: MovementGuide[]; meta: unknown } }>('/compliance/movement-guides', { params: { farmId } })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function useMovementGuide(id: string | null) {
  return useQuery({
    queryKey: ['movement-guide', id],
    queryFn: () =>
      apiClient
        .get<{ data: MovementGuideDetail }>(`/compliance/movement-guides/${id}`)
        .then((r) => r.data.data),
    enabled: !!id,
  });
}

export function useNextGuideNumber(enabled = false) {
  return useQuery({
    queryKey: ['next-guide-number'],
    queryFn: () =>
      apiClient
        .get<{ data: { suggested: string } }>('/compliance/movement-guides/next-number')
        .then((r) => r.data.data),
    enabled,
    staleTime: 0,
  });
}

export function useCreateMovementGuide() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateMovementGuideInput) =>
      apiClient.post('/compliance/movement-guides', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['movement-guides'] });
      qc.invalidateQueries({ queryKey: ['next-guide-number'] });
      qc.invalidateQueries({ queryKey: ['animals'] });
    },
  });
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
