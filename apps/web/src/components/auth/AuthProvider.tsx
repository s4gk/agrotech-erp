import { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuthStore } from '@/store/auth.store';
import type { UserRole } from '@agrotech/shared';
import { API_BASE } from '@/lib/api-client';

/** Decodifica el payload de un JWT sin verificar firma (solo lectura en cliente). */
function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(escape(json)));
  } catch {
    return null;
  }
}

/**
 * Rehidrata la sesión al cargar la app. La fuente de verdad es la cookie
 * httpOnly `refresh_token` (no visible para JS), así que SIEMPRE intentamos
 * renovar: si la cookie es válida quedamos autenticados; si no, limpiamos.
 * Del access token recién emitido restauramos organizationId y role (van en el
 * JWT), de modo que la sesión sobrevive aunque localStorage esté incompleto.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const { user, setAccessToken, setUser, setOrganization, setRole, setCountry, clearAuth } =
    useAuthStore();

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const { data } = await axios.post<{ data: { accessToken: string } }>(
          `${API_BASE}/auth/refresh`,
          {},
          { withCredentials: true },
        );
        if (cancelled) return;

        const accessToken = data.data.accessToken;
        setAccessToken(accessToken);

        // Restaurar org/role/email desde el JWT (sobreviven a localStorage incompleto)
        const claims = decodeJwt(accessToken);
        if (claims) {
          if (typeof claims.organizationId === 'string' && claims.organizationId) {
            setOrganization(claims.organizationId);
          }
          if (typeof claims.role === 'string') {
            setRole(claims.role as UserRole);
          }
          if (typeof claims.country === 'string' && claims.country) {
            setCountry(claims.country);
          }
          // Si no había user persistido, dejamos uno mínimo para que la UI funcione
          if (!user && typeof claims.sub === 'string' && typeof claims.email === 'string') {
            setUser({ id: claims.sub, email: claims.email, firstName: '', lastName: '' });
          }
        }
      } catch {
        if (!cancelled) clearAuth();
      } finally {
        if (!cancelled) setReady(true);
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
    // Solo en el montaje inicial
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/60">
        <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col items-center gap-3">
          <span
            aria-hidden="true"
            className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin"
          />
          <p className="text-sm text-muted-foreground font-medium">Cargando…</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
