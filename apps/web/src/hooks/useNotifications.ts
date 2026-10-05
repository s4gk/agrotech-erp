import { useQuery, useMutation, useQueryClient, queryOptions } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type NotificationType =
  | 'VACCINE_DUE'
  | 'WITHHOLD_ENDING'
  | 'WITHHOLD_ACTIVE'
  | 'PREGNANCY_DIAGNOSIS_DUE'
  | 'BIRTH_EXPECTED'
  | 'HEAT_EXPECTED'
  | 'DRYING_DUE'
  | 'TREATMENT_FOLLOW_UP'
  | 'SYSTEM';

export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface Notification {
  id: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  link: string | null;
  animalId: string | null;
  farmId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  data: Notification[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    unreadCount: number;
  };
}

export function useNotifications(params: { unreadOnly?: boolean; limit?: number } = {}) {
  return useQuery(notificationsQuery(params));
}

export function notificationsQuery(params: { unreadOnly?: boolean; limit?: number } = {}) {
  return queryOptions({
    queryKey: ['notifications', params],
    queryFn: () =>
      apiClient
        .get<{ data: NotificationsResponse }>('/notifications', {
          params: {
            unreadOnly: params.unreadOnly ? 'true' : undefined,
            limit: params.limit,
          },
        })
        .then((r) => r.data.data),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.patch(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.patch('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useRecomputeAlerts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.post('/notifications/recompute'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
