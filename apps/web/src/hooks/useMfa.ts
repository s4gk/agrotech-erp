import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export function useMfaStatus() {
  return useQuery({
    queryKey: ['mfa-status'],
    queryFn: () =>
      apiClient.get<{ data: { enabled: boolean } }>('/auth/mfa/status').then((r) => r.data.data),
  });
}

export function useMfaSetup() {
  return useMutation({
    mutationFn: () =>
      apiClient
        .post<{ data: { otpauthUri: string; qrDataUrl: string; secret: string } }>('/auth/mfa/setup')
        .then((r) => r.data.data),
  });
}

export function useMfaEnable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => apiClient.post('/auth/mfa/enable', { code }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mfa-status'] }),
  });
}

export function useMfaDisable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => apiClient.post('/auth/mfa/disable', { code }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mfa-status'] }),
  });
}
