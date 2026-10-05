// Sesión en la app nativa: el refresh vive en el almacén seguro y viaja en el
// cuerpo; en la web sigue en la cookie y JS nunca lo ve.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const almacen = new Map<string, string>();
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  KeychainAccess: { afterFirstUnlockThisDeviceOnly: 3 },
  SecureStorage: {
    getItem: vi.fn(async (k: string) => almacen.get(k) ?? null),
    set: vi.fn(async (k: string, v: string) => void almacen.set(k, v)),
    remove: vi.fn(async (k: string) => almacen.delete(k)),
  },
}));

const post = vi.fn();
vi.mock('axios', () => ({ default: { post: (...a: unknown[]) => post(...a) } }));

const BASE = 'https://finca.ejemplo.co/api/v1';

function nativa(si: boolean) {
  if (si) (globalThis as Record<string, unknown>).Capacitor = { isNativePlatform: () => true };
  else delete (globalThis as Record<string, unknown>).Capacitor;
}

async function cargar() {
  vi.resetModules();
  return import('./sesion');
}

beforeEach(() => {
  almacen.clear();
  post.mockReset();
});
afterEach(() => nativa(false));

describe('web (cookie)', () => {
  it('el login no pide el token y la renovación va por cookie con cuerpo vacío', async () => {
    nativa(false);
    const s = await cargar();
    expect(s.extraLogin()).toEqual({});
    post.mockResolvedValue({ data: { data: { accessToken: 'AT2' } } });

    await expect(s.renovarAccessToken(BASE)).resolves.toBe('AT2');
    expect(post).toHaveBeenCalledWith(`${BASE}/auth/refresh`, {}, { withCredentials: true });
    expect(almacen.size).toBe(0);
  });

  it('guardarRefresh no escribe nada fuera de la app nativa', async () => {
    nativa(false);
    const s = await cargar();
    await s.guardarRefresh(BASE, 'RT');
    expect(almacen.size).toBe(0);
  });
});

describe('app nativa (almacén seguro)', () => {
  it('el login hace opt-in explícito', async () => {
    nativa(true);
    const s = await cargar();
    expect(s.extraLogin()).toEqual({ client: 'native' });
  });

  it('renueva con el token guardado y guarda el rotado', async () => {
    nativa(true);
    const s = await cargar();
    await s.guardarRefresh(BASE, 'RT1');
    post.mockResolvedValue({ data: { data: { accessToken: 'AT2', refreshToken: 'RT2' } } });

    await expect(s.renovarAccessToken(BASE)).resolves.toBe('AT2');
    expect(post).toHaveBeenCalledWith(`${BASE}/auth/refresh`, { refreshToken: 'RT1' });
    await expect(s.leerRefresh(BASE)).resolves.toBe('RT2');
  });

  it('dos renovaciones a la vez usan UNA petición (la rotación no se pisa)', async () => {
    nativa(true);
    const s = await cargar();
    await s.guardarRefresh(BASE, 'RT1');
    post.mockResolvedValue({ data: { data: { accessToken: 'AT2', refreshToken: 'RT2' } } });

    const [a, b] = await Promise.all([s.renovarAccessToken(BASE), s.renovarAccessToken(BASE)]);
    expect([a, b]).toEqual(['AT2', 'AT2']);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('sin token guardado: error CON respuesta 401 (sesión, no falta de señal)', async () => {
    nativa(true);
    const s = await cargar();
    await expect(s.renovarAccessToken(BASE)).rejects.toMatchObject({ response: { status: 401 } });
    expect(post).not.toHaveBeenCalled();
  });

  it('un token de otro servidor no se usa', async () => {
    nativa(true);
    const s = await cargar();
    await s.guardarRefresh('https://otra.finca/api/v1', 'RT-OTRA');
    await expect(s.leerRefresh(BASE)).resolves.toBeNull();
  });

  it('401 del servidor borra el token; sin señal lo conserva', async () => {
    nativa(true);
    const s = await cargar();
    await s.guardarRefresh(BASE, 'RT1');

    post.mockRejectedValueOnce(new Error('Network Error'));
    await expect(s.renovarAccessToken(BASE)).rejects.toThrow('Network Error');
    await expect(s.leerRefresh(BASE)).resolves.toBe('RT1');

    post.mockRejectedValueOnce(Object.assign(new Error('401'), { response: { status: 401 } }));
    await expect(s.renovarAccessToken(BASE)).rejects.toThrow('401');
    await expect(s.leerRefresh(BASE)).resolves.toBeNull();
  });

  it('cerrar sesión manda el token al servidor y lo borra aunque no haya señal', async () => {
    nativa(true);
    const s = await cargar();
    await s.guardarRefresh(BASE, 'RT1');
    const enviar = vi.fn().mockRejectedValue(new Error('Network Error'));

    await expect(s.cerrarSesionRemota(enviar, BASE)).rejects.toThrow();
    expect(enviar).toHaveBeenCalledWith('/auth/logout', { refreshToken: 'RT1' });
    await expect(s.leerRefresh(BASE)).resolves.toBeNull();
  });

  it('en la web el logout va sin cuerpo (lo resuelve la cookie)', async () => {
    nativa(false);
    const s = await cargar();
    const enviar = vi.fn().mockResolvedValue({});
    await s.cerrarSesionRemota(enviar, BASE);
    expect(enviar).toHaveBeenCalledWith('/auth/logout', {});
  });

  it('login contra un API viejo (400 «client should not exist») reintenta sin el campo', async () => {
    nativa(true);
    const s = await cargar();
    const enviar = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 400, data: { message: ['property client should not exist'] } } })
      .mockResolvedValueOnce({ ok: 1 });

    await expect(s.loginNativoTolerante(enviar, { email: 'a', password: 'b' })).resolves.toEqual({ ok: 1 });
    expect(enviar).toHaveBeenNthCalledWith(1, '/auth/login', { email: 'a', password: 'b', client: 'native' });
    expect(enviar).toHaveBeenNthCalledWith(2, '/auth/login', { email: 'a', password: 'b' });
  });

  it('otros 400 (contraseña corta) no se reintentan', async () => {
    nativa(true);
    const s = await cargar();
    const err = { response: { status: 400, data: { message: ['password must be longer'] } } };
    const enviar = vi.fn().mockRejectedValue(err);
    await expect(s.loginNativoTolerante(enviar, {})).rejects.toBe(err);
    expect(enviar).toHaveBeenCalledTimes(1);
  });
});
