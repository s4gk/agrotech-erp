import { get, set, del } from 'idb-keyval';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';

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
