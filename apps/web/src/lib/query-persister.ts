import { get, set, del } from 'idb-keyval';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { QueryClient } from '@tanstack/react-query';

// AsyncStorage sobre IndexedDB (idb-keyval). El inventario puede ser de miles de
// registros, por eso IndexedDB y no localStorage (síncrono y ~5MB).
const idbStorage = {
  getItem: (key: string) => get<string>(key).then((v) => v ?? null),
  setItem: (key: string, value: string) => set(key, value),
  removeItem: (key: string) => del(key),
};

// Clave del cache de react-query persistido en IndexedDB. Exportada para poder
// borrarla al cerrar sesión (evita fuga de datos entre usuarios del dispositivo).
export const PERSIST_CACHE_KEY = 'agrotech-rq-cache';

export const queryPersister = createAsyncStoragePersister({
  storage: idbStorage,
  key: PERSIST_CACHE_KEY,
  throttleTime: 1000,
});

// Subir este valor invalida todo el cache persistido tras un deploy con cambios
// de forma en los datos (p.ej. cambia el shape de Animal).
export const PERSIST_BUSTER = 'agrotech-v1';
export const PERSIST_MAX_AGE = 1000 * 60 * 60 * 24 * 7; // 7 días

/**
 * Qué consultas se guardan en el teléfono para consultarlas sin señal.
 *
 * Nivel 1 (campo): hato y fichas, pesos, potreros, tareas, ordeño, índice de
 * chapetas RFID, clientes (para registrar una venta), fincas, historial
 * sanitario y reproductivo de las fichas abiertas, retiros, lotes.
 * Nivel 2 (consulta del dueño): alertas y retiros (notificaciones), cartera,
 * ventas, panel e indicadores. Se ve el último dato descargado, con su fecha.
 *
 * Fuera a propósito: reportes, auditoría, nómina, peritajes, configuración —
 * lo de escritorio (nivel 3) necesita señal, y guardarlo en el teléfono solo
 * agranda lo que queda expuesto si el aparato se pierde.
 */
export const PREFIJOS_PERSISTIDOS = [
  'animals',
  'animal',
  'weights',
  'paddocks',
  'paddock-summary',
  'tasks',
  'milk',
  'counterparties',
  'farms',
  'farm',
  'notifications',
  'receivables-summary',
  'receivables-aging',
  'sales',
  'profitability',
  'analytics-dashboard',
  'analytics-trend',
  'repro-kpis',
  'repro-history',
  // Ficha en el celular (pestañas Salud y Reproducción) y retiros activos.
  'health-history',
  'withhold-alerts',
  // Lotes con sus animales: el inventario por lote se hace en el potrero.
  'batches',
  'batch',
];

export function debePersistirse(queryKey: readonly unknown[]): boolean {
  const raiz = String(queryKey[0]);
  // De RFID solo el índice de chapetas: lo demás son analíticas de escritorio.
  if (raiz === 'rfid') return queryKey[1] === 'tag-index';
  return PREFIJOS_PERSISTIDOS.includes(raiz);
}

/**
 * Sin esto lo persistido dura cinco minutos: React Query borra de memoria las
 * consultas que nadie mira (gcTime) y el persistidor guarda solo lo que hay
 * en memoria. Lo descargado para el potrero desaparecía antes de llegar a él.
 */
export function conservarLoPersistido(qc: QueryClient) {
  for (const p of PREFIJOS_PERSISTIDOS) qc.setQueryDefaults([p], { gcTime: PERSIST_MAX_AGE });
  qc.setQueryDefaults(['rfid', 'tag-index'], { gcTime: PERSIST_MAX_AGE });
}
