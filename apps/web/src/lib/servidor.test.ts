// Elegir servidor en la app instalada: lo que se escriba o escanee tiene que
// terminar en una base del API válida, o en un motivo entendible.
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function cargar(env: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.resetModules();
  return import('./servidor');
}

describe('interpretarServidor', () => {
  it('una dirección sin ruta recibe /api/v1 y https por defecto', async () => {
    const { interpretarServidor } = await cargar();
    expect(interpretarServidor('finca.ejemplo.co')).toEqual({
      ok: true, base: 'https://finca.ejemplo.co/api/v1', origen: 'url',
    });
    expect(interpretarServidor('http://10.0.0.5:3000/')).toMatchObject({ base: 'http://10.0.0.5:3000/api/v1' });
  });

  it('respeta la ruta si ya viene', async () => {
    const { interpretarServidor } = await cargar();
    expect(interpretarServidor('https://x.co/api/v1/')).toMatchObject({ base: 'https://x.co/api/v1' });
  });

  it('lee el formato de QR agrotech://servidor?url=…', async () => {
    const { interpretarServidor } = await cargar();
    const qr = `agrotech://servidor?url=${encodeURIComponent('https://la-esperanza.agrotech.co')}`;
    expect(interpretarServidor(qr)).toEqual({
      ok: true, base: 'https://la-esperanza.agrotech.co/api/v1', origen: 'qr',
    });
  });

  it('sin plantilla, un código explica que falta el dominio', async () => {
    const { interpretarServidor } = await cargar();
    const r = interpretarServidor('la-esperanza');
    expect(r.ok).toBe(false);
  });

  it('con plantilla, el código se convierte en dirección', async () => {
    const { interpretarServidor, codigoDisponible } = await cargar({
      VITE_SERVIDOR_PLANTILLA: 'https://{codigo}.agrotech.co/api/v1',
    });
    expect(codigoDisponible()).toBe(true);
    expect(interpretarServidor('La-Esperanza')).toEqual({
      ok: true, base: 'https://la-esperanza.agrotech.co/api/v1', origen: 'codigo',
    });
  });

  it('vacío o basura → motivo', async () => {
    const { interpretarServidor } = await cargar();
    expect(interpretarServidor('  ').ok).toBe(false);
    expect(interpretarServidor('http://').ok).toBe(false);
  });
});

describe('necesitaElegirServidor', () => {
  it('la web (no nativa) nunca pregunta', async () => {
    const { necesitaElegirServidor } = await cargar();
    expect(necesitaElegirServidor()).toBe(false);
  });

  it('la app nativa sin servidor guardado ni horneado sí pregunta', async () => {
    (globalThis as Record<string, unknown>).Capacitor = { isNativePlatform: () => true };
    try {
      const { necesitaElegirServidor } = await cargar();
      expect(necesitaElegirServidor()).toBe(true);
    } finally {
      delete (globalThis as Record<string, unknown>).Capacitor;
    }
  });
});
