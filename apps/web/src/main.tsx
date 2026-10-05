import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { AuthProvider } from './components/auth/AuthProvider';
import { ThemeProvider } from './components/theme/ThemeProvider';
import { ToastProvider } from './components/ui/toast';
import { ConfirmProvider } from './components/ui/confirm-dialog';
import { SyncManager } from './components/pwa/SyncManager';
import {
  queryPersister,
  PERSIST_BUSTER,
  PERSIST_MAX_AGE,
  conservarLoPersistido,
  debePersistirse,
} from './lib/query-persister';
import { router } from './routes';
import { iniciarNativo } from './lib/nativo';
import '@fontsource-variable/onest';
import './index.css';

// Las React Query Devtools solo se cargan en desarrollo: el import diferido tras
// el guard import.meta.env.DEV permite a Vite eliminarlas del bundle de producción.
const ReactQueryDevtools = import.meta.env.DEV
  ? lazy(() =>
      import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })),
    )
  : () => null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,    // 2 min
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      // Sin esto, la cola offline no existe.
      //
      // React Query, por defecto, NO ejecuta una mutación cuando el navegador
      // se declara sin conexión: la deja "pausada" a la espera de que vuelva la
      // señal. Como toda escritura de la app pasa por una mutación, y es dentro
      // de la mutación donde `offlineCapablePost` decide si manda o encola, el
      // efecto real era que en el corral el botón se quedaba en "Guardando…"
      // para siempre y el dato no se guardaba ni se encolaba. Verificado en el
      // navegador antes de este cambio.
      //
      // Con 'always' la mutación siempre corre y la decisión vuelve a ser
      // nuestra: lo que sabe encolarse se encola, y lo que no, falla rápido con
      // un aviso — que es infinitamente mejor que un botón girando sin fin.
      networkMode: 'always',
    },
  },
});

conservarLoPersistido(queryClient);

// Solo en la app nativa: botón atrás, barra de estado, primer plano y red.
void iniciarNativo(router);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister: queryPersister,
          maxAge: PERSIST_MAX_AGE,
          buster: PERSIST_BUSTER,
          // Solo las consultas de campo y de consulta del dueño (ver
          // debePersistirse) y solo las exitosas. Nunca auth.
          dehydrateOptions: {
            shouldDehydrateQuery: (q) => q.state.status === 'success' && debePersistirse(q.queryKey),
          },
        }}
      >
        <AuthProvider>
          {/* Avisos y confirmaciones envuelven al router: un aviso con
              "Deshacer" tiene que sobrevivir a un cambio de pantalla. */}
          <ToastProvider>
            <ConfirmProvider>
              <RouterProvider router={router} />
            </ConfirmProvider>
          </ToastProvider>
          <SyncManager />
        </AuthProvider>
        {import.meta.env.DEV && (
          <Suspense fallback={null}>
            <ReactQueryDevtools initialIsOpen={false} />
          </Suspense>
        )}
      </PersistQueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
