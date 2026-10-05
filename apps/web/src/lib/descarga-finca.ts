import type { FetchQueryOptions, QueryClient } from '@tanstack/react-query';
import { herdQuery } from '@/hooks/useAnimals';
import { rfidTagIndexQuery } from '@/hooks/useRfid';
import { paddocksQuery } from '@/hooks/usePaddocks';
import { tasksQuery } from '@/hooks/useWorkforce';
import { farmProductionQuery, lactationStatusQuery, sessionsQuery } from '@/hooks/useMilk';
import { counterpartiesQuery } from '@/hooks/useCounterparties';
import { notificationsQuery } from '@/hooks/useNotifications';
import { debePersistirse } from './query-persister';

/**
 * «Descargar finca para trabajar sin señal».
 *
 * Antes lo que había en el teléfono era lo que el ganadero hubiera abierto por
 * casualidad con señal: entraba al potrero, abría el hato y la mitad de las
 * pantallas estaban vacías. Ahora, antes de salir, un botón baja de una vez lo
 * del trabajo de campo y deja la fecha a la vista, para saber de cuándo es lo
 * que se está mirando.
 *
 * Se baja con las MISMAS opciones de consulta que usan las pantallas (los
 * `xxxQuery` exportados por cada hook): misma clave, misma forma de los
 * datos. Una descarga con claves propias llenaría una caché que nadie lee.
 */

const CLAVE_FECHA = 'agrotech.descarga.';

export interface ParteDescarga {
  nombre: string;
  ok: boolean;
}

export interface ResultadoDescarga {
  partes: ParteDescarga[];
  /** Cuántas consultas ya abiertas antes (panel, cartera…) se refrescaron. */
  refrescadas: number;
  fecha: string;
}

export function ultimaDescarga(farmId: string): Date | null {
  try {
    const v = localStorage.getItem(CLAVE_FECHA + farmId);
    return v ? new Date(v) : null;
  } catch {
    return null;
  }
}

export async function descargarFinca(qc: QueryClient, farmId: string): Promise<ResultadoDescarga> {
  // `staleTime: 0` obliga a pedirlo aunque haya algo en caché: se pulsa el
  // botón justamente para tener lo último antes de quedarse sin señal.
  const pedir = (nombre: string, opts: object): Promise<ParteDescarga> =>
    qc.fetchQuery({ ...(opts as FetchQueryOptions), staleTime: 0 }).then(
      () => ({ nombre, ok: true }),
      () => ({ nombre, ok: false }),
    );

  const partes = await Promise.all([
    pedir('Hato y chapetas', herdQuery(farmId)),
    pedir('Chapetas electrónicas', rfidTagIndexQuery(farmId)),
    pedir('Potreros', paddocksQuery(farmId)),
    pedir('Tareas', tasksQuery(farmId)),
    pedir('Turnos de ordeño', sessionsQuery(farmId)),
    pedir('Lactancias', lactationStatusQuery(farmId)),
    pedir('Producción de leche', farmProductionQuery(farmId, 'daily')),
    pedir('Clientes', counterpartiesQuery({})),
    // Mismos parámetros que el Panel: alertas y retiros sin leer.
    pedir('Alertas y retiros', notificationsQuery({ limit: 300, unreadOnly: true })),
  ]);

  // Lo de consulta que ya se había abierto (panel, cartera, ventas…) se
  // refresca también, con los mismos filtros con que se abrió.
  const yaAbiertas = qc
    .getQueryCache()
    .findAll({ predicate: (q) => debePersistirse(q.queryKey) && q.state.status === 'success' });
  const refresco = await Promise.allSettled(yaAbiertas.map((q) => q.fetch()));
  const refrescadas = refresco.filter((r) => r.status === 'fulfilled').length;

  const fecha = new Date().toISOString();
  if (partes.some((p) => p.ok)) {
    try {
      localStorage.setItem(CLAVE_FECHA + farmId, fecha);
    } catch {
      /* sin almacenamiento: se pierde la fecha, no los datos */
    }
  }
  return { partes, refrescadas, fecha };
}
