import { describe, expect, it } from 'vitest';
import { necesitaDescarga } from './archivos';

describe('necesitaDescarga', () => {
  const foto = '/api/v1/farms/f1/animals/a1/photos/x.jpg';

  it('en la web servida por el propio servidor, el <img> va directo', () => {
    expect(necesitaDescarga(foto, false, false)).toBe(false);
  });

  it('en la app nativa o con servidor elegido, se baja con la sesión', () => {
    expect(necesitaDescarga(foto, true, false)).toBe(true);
    expect(necesitaDescarga(foto, false, true)).toBe(true);
  });

  it('data URLs, fotos del diseño y vacío no se tocan', () => {
    expect(necesitaDescarga('data:image/png;base64,AAA', true, true)).toBe(false);
    expect(necesitaDescarga('/movil/vacas.jpg', true, true)).toBe(false);
    expect(necesitaDescarga(undefined, true, true)).toBe(false);
  });
});
