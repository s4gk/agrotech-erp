import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';

export interface Perfil {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  mfaEnabled: boolean;
}

export function usePerfil() {
  return useQuery({
    queryKey: ['perfil'],
    queryFn: () => apiClient.get<{ data: Perfil }>('/auth/me').then((r) => r.data.data),
  });
}

export function useActualizarPerfil() {
  const qc = useQueryClient();
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: (dto: { firstName?: string; lastName?: string; phone?: string | null }) =>
      apiClient.patch<{ data: Perfil }>('/auth/profile', dto).then((r) => r.data.data),
    onSuccess: (perfil) => {
      qc.setQueryData(['perfil'], perfil);
      // El nombre se pinta en la barra superior desde el store, no desde esta
      // consulta: si no se actualiza aquí, el usuario cambia su nombre y sigue
      // viendo el viejo arriba hasta el próximo login.
      setUser({
        id: perfil.id,
        email: perfil.email,
        firstName: perfil.firstName,
        lastName: perfil.lastName,
      });
    },
  });
}

export function useCambiarContrasena() {
  return useMutation({
    mutationFn: (dto: { currentPassword: string; newPassword: string }) =>
      apiClient.post('/auth/password/change', dto).then((r) => r.data),
  });
}
