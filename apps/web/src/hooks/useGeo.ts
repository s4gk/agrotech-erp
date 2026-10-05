import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface PaddockGeo {
  id: string;
  name: string;
  status: string;
  mainForage: string | null;
  hectares: number | null;
  areaHa: number | null;
  geometry: { type: 'Polygon'; coordinates: number[][][] } | null;
  centroidLat: number | null;
  centroidLng: number | null;
}

export interface FarmMap {
  farm: {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
    hectares: number | null;
    /** Lindero de la finca (GeoJSON, anillo [lng, lat] cerrado). */
    boundary: { type: 'Polygon'; coordinates: number[][][] } | null;
    boundaryAreaHa: number | null;
  };
  center: { lat: number; lng: number };
  paddocks: PaddockGeo[];
}

export interface FarmWeather {
  farmId: string;
  farmName: string;
  latitude: number;
  longitude: number;
  current: {
    temperature_2m: number;
    relative_humidity_2m: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  } | null;
  currentUnits: Record<string, string> | null;
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    weather_code: number[];
  } | null;
  dailyUnits: Record<string, string> | null;
}

export function useFarmMap(farmId?: string) {
  return useQuery({
    queryKey: ['farm-map', farmId],
    queryFn: () => apiClient.get<{ data: FarmMap }>(`/geo/farms/${farmId}/map`).then((r) => r.data.data),
    enabled: !!farmId,
  });
}

export function useFarmWeather(farmId?: string, hasLocation = true) {
  return useQuery({
    queryKey: ['farm-weather', farmId],
    queryFn: () => apiClient.get<{ data: FarmWeather }>(`/geo/farms/${farmId}/weather`).then((r) => r.data.data),
    enabled: !!farmId && hasLocation,
    staleTime: 15 * 60_000,
    retry: false,
  });
}

export function useSetPaddockGeometry(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ paddockId, geometry }: { paddockId: string; geometry: unknown }) =>
      apiClient.put(`/geo/paddocks/${paddockId}/geometry`, { geometry }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['farm-map', farmId] }),
  });
}

export function useSetFarmBoundary(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (geometry: unknown) => apiClient.put(`/geo/farms/${farmId}/boundary`, { geometry }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['farm-map', farmId] }),
  });
}

export function useClearFarmBoundary(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.delete(`/geo/farms/${farmId}/boundary`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['farm-map', farmId] }),
  });
}

export function useClearPaddockGeometry(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paddockId: string) => apiClient.delete(`/geo/paddocks/${paddockId}/geometry`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['farm-map', farmId] }),
  });
}

export function useSetFarmLocation(farmId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ latitude, longitude }: { latitude: number; longitude: number }) =>
      apiClient.put(`/geo/farms/${farmId}/location`, { latitude, longitude }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['farm-map', farmId] });
      qc.invalidateQueries({ queryKey: ['farm-weather', farmId] });
    },
  });
}
