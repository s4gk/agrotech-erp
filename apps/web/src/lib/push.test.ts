// Push en la app nativa: el permiso solo se pide al tocar «Activar», el token
// sube al servidor y al salir se borra; en Android sin Firebase va apagado.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let plataforma = 'ios';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => plataforma } }));

type Oyente = (arg: unknown) => unknown;
const oyentes: Record<string, Oyente> = {};
const push = {
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  register: vi.fn(),
  addListener: vi.fn(async (ev: string, fn: Oyente) => {
    oyentes[ev] = fn;
    return { remove: vi.fn() };
  }),
};
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }));
vi.mock('./api-client', () => ({ apiClient: {} }));

const mem = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

async function cargar(opts: { nativa: boolean; plat?: string; env?: Record<string, string> }) {
  plataforma = opts.plat ?? 'ios';
  if (opts.nativa) (globalThis as Record<string, unknown>).Capacitor = { isNativePlatform: () => true };
  else delete (globalThis as Record<string, unknown>).Capacitor;
  vi.unstubAllEnvs();
  for (const [k, v] of Object.entries(opts.env ?? {})) vi.stubEnv(k, v);
  vi.resetModules();
  return import('./push');
}

beforeEach(() => {
  mem.clear();
  vi.clearAllMocks();
  for (const k of Object.keys(oyentes)) delete oyentes[k];
});

describe('disponibilidad', () => {
  it('web: nunca', async () => {
    const p = await cargar({ nativa: false });
    expect(p.pushDisponible()).toBe(false);
    await expect(p.estadoAvisos()).resolves.toBe('no-disponible');
  });

  it('Android sin Firebase (VITE_PUSH_ANDROID) va apagado: register() tumbaría la app', async () => {
    expect((await cargar({ nativa: true, plat: 'android' })).pushDisponible()).toBe(false);
    expect((await cargar({ nativa: true, plat: 'android', env: { VITE_PUSH_ANDROID: '1' } })).pushDisponible()).toBe(true);
    expect((await cargar({ nativa: true, plat: 'ios' })).pushDisponible()).toBe(true);
  });
});

describe('permiso y registro', () => {
  it('al arrancar sin permiso dado NO pregunta ni registra', async () => {
    const p = await cargar({ nativa: true });
    push.checkPermissions.mockResolvedValue({ receive: 'prompt' });
    await p.registrarSiYaPermitido(vi.fn(), vi.fn());
    expect(push.requestPermissions).not.toHaveBeenCalled();
    expect(push.register).not.toHaveBeenCalled();
  });

  it('«Activar» rechazado: bloqueados y sin registro', async () => {
    const p = await cargar({ nativa: true });
    push.requestPermissions.mockResolvedValue({ receive: 'denied' });
    await expect(p.activarAvisos(vi.fn(), vi.fn())).resolves.toBe('bloqueados');
    expect(push.register).not.toHaveBeenCalled();
  });

  it('«Activar» aceptado: registra, sube el token y al salir lo borra', async () => {
    const p = await cargar({ nativa: true });
    push.requestPermissions.mockResolvedValue({ receive: 'granted' });
    const enviar = vi.fn().mockResolvedValue({});

    await expect(p.activarAvisos(vi.fn(), enviar)).resolves.toBe('activos');
    expect(push.register).toHaveBeenCalled();

    await oyentes.registration!({ value: 'apns-hex-token' });
    expect(enviar).toHaveBeenCalledWith('post', '/devices', { token: 'apns-hex-token', platform: 'ios' });

    await p.olvidarDispositivo(enviar);
    expect(enviar).toHaveBeenCalledWith('delete', '/devices/apns-hex-token');
    expect(mem.has('agrotech.push-token')).toBe(false);
  });

  it('tocar un aviso abre solo rutas internas', async () => {
    const p = await cargar({ nativa: true });
    push.requestPermissions.mockResolvedValue({ receive: 'granted' });
    const abrir = vi.fn();
    await p.activarAvisos(abrir, vi.fn());

    const tocar = oyentes.pushNotificationActionPerformed!;
    tocar({ notification: { data: { ruta: '/farms/f1/health' } } });
    tocar({ notification: { data: { ruta: 'https://otro.sitio' } } });
    tocar({ notification: { data: { ruta: '//otro.sitio' } } });
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledWith('/farms/f1/health');
  });
});
