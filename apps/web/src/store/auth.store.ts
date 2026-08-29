import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { UserRole } from '@agrotech/shared';

interface AuthState {
  accessToken: string | null;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  } | null;
  currentOrganizationId: string | null;
  currentFarmId: string | null;
  currentCountry: string | null;
  role: UserRole | null;
  isAuthenticated: boolean;

  setAccessToken: (token: string) => void;
  setUser: (user: AuthState['user']) => void;
  setOrganization: (orgId: string) => void;
  setFarm: (farmId: string | null) => void;
  setCountry: (country: string | null) => void;
  setRole: (role: UserRole) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      currentOrganizationId: null,
      currentFarmId: null,
      currentCountry: null,
      role: null,
      isAuthenticated: false,

      setAccessToken: (token) => set({ accessToken: token, isAuthenticated: true }),
      setUser: (user) => set({ user }),
      setOrganization: (orgId) => set({ currentOrganizationId: orgId }),
      setFarm: (farmId) => set({ currentFarmId: farmId }),
      setCountry: (country) => set({ currentCountry: country }),
      setRole: (role) => set({ role }),
      clearAuth: () =>
        set({
          accessToken: null,
          user: null,
          currentOrganizationId: null,
          currentFarmId: null,
          currentCountry: null,
          role: null,
          isAuthenticated: false,
        }),
    }),
    {
      name: 'agrotech-auth',
      // Solo persistir datos no sensibles — el accessToken se refresca automáticamente.
      //
      // `currentFarmId` se persiste porque es la finca en la que se está
      // trabajando: sin esto, cada vez que se abre la aplicación había que
      // pasar por Fincas y "entrar" a una para que apareciera el menú del hato.
      // Quien lo lee y lo mantiene al día es `useActiveFarm()`.
      partialize: (state) => ({
        user: state.user,
        currentOrganizationId: state.currentOrganizationId,
        currentFarmId: state.currentFarmId,
        currentCountry: state.currentCountry,
        role: state.role,
      }),
    },
  ),
);
