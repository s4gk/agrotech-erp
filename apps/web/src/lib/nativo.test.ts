// Botón atrás de Android: la decisión es pura y se prueba sin teléfono.
import { describe, expect, it, vi } from 'vitest';

// Los plugins nativos no se cargan en Node: basta con que existan.
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' } }));
vi.mock('@capacitor/app', () => ({ App: {} }));
vi.mock('@capacitor/network', () => ({ Network: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: {}, Style: {} }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen: { hide: vi.fn() } }));

const { decidirAtras } = await import('./nativo');

describe('decidirAtras', () => {
  it('un diálogo abierto se cierra antes que nada', () => {
    expect(decidirAtras({ ruta: '/dashboard', idx: 3, dialogoAbierto: true })).toBe('cerrar-dialogo');
  });

  it('en el Panel o en Entrar, atrás sale de la app', () => {
    for (const ruta of ['/dashboard', '/dashboard/', '/login', '/servidor', '/']) {
      expect(decidirAtras({ ruta, idx: 5, dialogoAbierto: false })).toBe('salir');
    }
  });

  it('con historial dentro de la app, retrocede', () => {
    expect(decidirAtras({ ruta: '/farms/f1/animals/a1', idx: 2, dialogoAbierto: false })).toBe('atras');
  });

  it('entrando directo a una pantalla interna, atrás lleva al Panel', () => {
    expect(decidirAtras({ ruta: '/pendientes', idx: 0, dialogoAbierto: false })).toBe('inicio');
  });
});
