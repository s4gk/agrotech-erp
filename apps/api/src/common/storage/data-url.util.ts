/**
 * Utilidades puras para parsear data URLs (base64) de imágenes.
 * Sin dependencias de fs/Nest → unit-testeable de forma aislada.
 */

export interface ParsedDataUrl {
  mime: string;
  ext: string;
  buffer: Buffer;
}

/** MIME de imagen aceptados → extensión de archivo. */
export const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

/** Tamaño máximo del binario decodificado (8 MB). */
export const MAX_DATA_URL_BYTES = 8 * 1024 * 1024;

const DATA_URL_RE = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export class InvalidDataUrlError extends Error {}

/** ¿La cadena es un data URL base64 (vs. una URL/ruta ya almacenada)? */
export function isDataUrl(value: string): boolean {
  return /^data:[a-z]+\/[a-z0-9.+-]+;base64,/i.test(value.trim());
}

/**
 * Parsea y valida un data URL de imagen base64.
 * @throws InvalidDataUrlError si el formato, el MIME, el base64 o el tamaño no son válidos.
 */
export function parseDataUrl(value: string): ParsedDataUrl {
  const match = DATA_URL_RE.exec(value.trim());
  if (!match) throw new InvalidDataUrlError('Formato de data URL inválido');

  const mime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_MIME[mime];
  if (!ext) throw new InvalidDataUrlError(`Tipo de imagen no permitido: ${mime}`);

  const payload = match[2].replace(/\s/g, '');
  if (!BASE64_RE.test(payload)) throw new InvalidDataUrlError('base64 inválido');

  const buffer = Buffer.from(payload, 'base64');
  if (buffer.length === 0) throw new InvalidDataUrlError('Imagen vacía');
  if (buffer.length > MAX_DATA_URL_BYTES) {
    throw new InvalidDataUrlError(
      `Imagen demasiado grande (${buffer.length} bytes, máx ${MAX_DATA_URL_BYTES})`,
    );
  }

  return { mime, ext, buffer };
}
