import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

/** Perfil de una persona del directorio (usuario del sistema o trabajador). */
export interface PersonProfile {
  actorType: 'USER' | 'WORKER';
  actorId: string;
  name: string;
  role: string;
  phone: string | null;
  linked: boolean;
  email?: string | null;
  document?: string | null;
  farm?: string | null;
  hireDate?: string | null;
}

export interface People {
  users: PersonProfile[];
  workers: PersonProfile[];
}

export function usePeople() {
  return useQuery({
    queryKey: ['people'],
    queryFn: () => apiClient.get<{ data: People }>('/people').then((r) => r.data.data),
  });
}

export function useSetPersonPhone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { actorType: 'USER' | 'WORKER'; actorId: string; phone: string }) =>
      apiClient.patch('/people/phone', body).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['people'] }),
  });
}
