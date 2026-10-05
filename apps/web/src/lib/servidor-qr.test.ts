// El QR que muestra Ajustes tiene que leerse en /servidor: se genera con uqr,
// se pinta en píxeles, se decodifica con jsQR (lo mismo que hace /servidor con
// la foto) y se interpreta. Si el formato cambia de un lado, esto falla.
import { describe, expect, it } from 'vitest';
import { encode } from 'uqr';
import jsQR from 'jsqr';
import {
  avisosDireccion,
  contenidoQrServidor,
  direccionDeEsteServidor,
  interpretarServidor,
} from './servidor';

function leerQr(texto: string): string | null {
  const { data, size } = encode(texto, { ecc: 'M', border: 4 });
  const escala = 4;
  const lado = size * escala;
  const px = new Uint8ClampedArray(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const negro = data[Math.floor(y / escala)]![Math.floor(x / escala)];
      const i = (y * lado + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = negro ? 0 : 255;
      px[i + 3] = 255;
    }
  }
  return jsQR(px, lado, lado)?.data ?? null;
}

describe('QR del servidor', () => {
  it('la web (base relativa) completa con su origen', () => {
    expect(direccionDeEsteServidor('/api/v1', 'https://finca.ejemplo.co')).toBe('https://finca.ejemplo.co/api/v1');
    expect(direccionDeEsteServidor('https://x.co/api/v1/', 'capacitor://localhost')).toBe('https://x.co/api/v1');
  });

  it('ida y vuelta: QR → jsQR → interpretarServidor da la misma base', () => {
    for (const base of ['https://finca.ejemplo.co/api/v1', 'http://190.85.10.4:4173/api/v1']) {
      const leido = leerQr(contenidoQrServidor(base));
      expect(leido).toBe(`agrotech://servidor?url=${encodeURIComponent(base)}`);
      expect(interpretarServidor(leido!)).toEqual({ ok: true, base, origen: 'qr' });
    }
  });

  it('avisa de http, localhost y red local; https público queda limpio', () => {
    expect(avisosDireccion('https://finca.ejemplo.co/api/v1')).toEqual([]);
    expect(avisosDireccion('http://190.85.10.4:4173/api/v1')).toHaveLength(1);
    expect(avisosDireccion('http://localhost:5194/api/v1').join(' ')).toMatch(/localhost/);
    expect(avisosDireccion('https://192.168.1.20/api/v1').join(' ')).toMatch(/red local/);
  });
});
