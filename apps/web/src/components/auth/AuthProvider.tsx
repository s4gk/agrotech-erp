import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/auth.store';
import type { UserRole } from '@agrotech/shared';
import { API_BASE } from '@/lib/api-client';
import { necesitaElegirServidor } from '@/lib/servidor';
import { renovarAccessToken } from '@/lib/sesion';
import { ocultarBienvenida } from '@/lib/nativo';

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
 * Rehidrata la sesión al cargar la app. La fuente de verdad es el refresh
 * token: en la web la cookie httpOnly `refresh_token` (no visible para JS), en
 * la app nativa el almacén seguro del teléfono (lib/sesion). SIEMPRE se intenta
 * renovar: si el token es válido quedamos autenticados; si no, limpiamos.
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
      // Sin servidor elegido (app recién instalada) no hay a quién pedirle la
      // sesión: se pasa directo a la pantalla de elegir servidor.
      if (necesitaElegirServidor()) {
        if (!cancelled) setReady(true);
        ocultarBienvenida();
        return;
      }
      try {
        // Web: cookie httpOnly. App nativa: token del Keychain/Keystore.
        const accessToken = await renovarAccessToken(API_BASE);
        if (cancelled) return;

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
      } catch (err) {
        if (cancelled) return;
        // Abrir la app SIN SEÑAL no es lo mismo que tener la sesión vencida.
        // Si el servidor ni contestó y en el teléfono hay una sesión anterior,
        // se entra en modo sin conexión: se consulta lo descargado y se apunta
        // a la cola. El primer pedido con señal renueva el token (interceptor
        // de api-client) y, si la sesión sí venció, ahí se pide entrar de nuevo
        // sin perder la cola. Antes esto mandaba a la pantalla de entrar, que
        // sin señal es un callejón sin salida en el potrero.
        const sinRespuesta = !(err as { response?: unknown })?.response;
        const previa = useAuthStore.getState();
        if (sinRespuesta && previa.user && previa.currentOrganizationId) {
          useAuthStore.setState({ isAuthenticated: true });
        } else {
          clearAuth();
        }
      } finally {
        if (!cancelled) setReady(true);
        // Con la sesión resuelta ya hay pantalla que mostrar (app nativa).
        ocultarBienvenida();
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
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col items-center gap-3">
          <span
            aria-hidden="true"
            className="w-10 h-10 rounded-full border-2 border-primary-600 border-t-transparent animate-spin"
          />
          <p className="text-sm text-gray-400 font-medium">Cargando…</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
