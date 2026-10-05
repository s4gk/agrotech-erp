import { defineConfig } from 'vitest/config';
import path from 'path';

/**
 * Tests unitarios de la lógica sin pantalla (cola offline, resolución RFID
 * local…). Corren en Node con IndexedDB simulado (fake-indexeddb): la cola
 * vive en IndexedDB y probarla contra un mock de idb-keyval no probaría nada.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@agrotech/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
  },
});
