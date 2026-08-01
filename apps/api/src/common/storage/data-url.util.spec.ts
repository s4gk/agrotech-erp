import {
  InvalidDataUrlError,
  MAX_DATA_URL_BYTES,
  isDataUrl,
  parseDataUrl,
} from './data-url.util';

// PNG 1x1 transparente
const PNG_1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('isDataUrl', () => {
  it('reconoce data URLs base64 de imagen', () => {
    expect(isDataUrl(PNG_1x1)).toBe(true);
    expect(isDataUrl('  ' + PNG_1x1)).toBe(true); // tolera espacios al inicio
  });

  it('rechaza URLs/rutas ya almacenadas', () => {
    expect(isDataUrl('/uploads/peritajes/photos/abc.png')).toBe(false);
    expect(isDataUrl('https://cdn.example.com/x.png')).toBe(false);
    expect(isDataUrl('')).toBe(false);
  });
});

describe('parseDataUrl', () => {
  it('parsea un PNG válido y devuelve mime/ext/buffer', () => {
    const { mime, ext, buffer } = parseDataUrl(PNG_1x1);
    expect(mime).toBe('image/png');
    expect(ext).toBe('png');
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(0);
  });

  it('mapea jpeg/jpg/webp a su extensión', () => {
    expect(parseDataUrl('data:image/jpeg;base64,/9j/4AAQ').ext).toBe('jpg');
    expect(parseDataUrl('data:image/webp;base64,UklGRg==').ext).toBe('webp');
  });

  it('rechaza formato no-data-url', () => {
    expect(() => parseDataUrl('https://x/y.png')).toThrow(InvalidDataUrlError);
  });

  it('rechaza MIME no permitido', () => {
    expect(() => parseDataUrl('data:application/pdf;base64,JVBERi0=')).toThrow(
      /no permitido/,
    );
  });

  it('rechaza base64 inválido', () => {
    expect(() => parseDataUrl('data:image/png;base64,@@@no-base64@@@')).toThrow(
      /base64 inválido/,
    );
  });

  it('rechaza imágenes que exceden el tamaño máximo', () => {
    const bytes = MAX_DATA_URL_BYTES + 1024;
    const huge = 'data:image/png;base64,' + Buffer.alloc(bytes).toString('base64');
    expect(() => parseDataUrl(huge)).toThrow(/demasiado grande/);
  });
});
