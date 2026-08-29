/**
 * Reduce una foto de la cámara antes de mandarla al servidor.
 *
 * Un celular de gama media saca 4 MB por foto. Subir eso desde el corral, con
 * dos rayas de señal, es tardar un minuto para ver la cara de una vaca en un
 * cuadro de 128 px; y multiplicado por el hato, llenar el disco de la finca.
 * Se reduce aquí, en el navegador, y viaja una décima parte.
 */

const MAX_LADO = 1280;
const CALIDAD = 0.82;

/** Lee el archivo tal cual, sin tocarlo. Respaldo para navegadores viejos. */
function leerCrudo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('No se pudo leer el archivo'));
    fr.readAsDataURL(file);
  });
}

/**
 * Devuelve la imagen como data URL JPEG, reducida a `maxLado` px por el lado
 * más largo. Si el navegador no sabe hacerlo, devuelve el archivo tal cual: es
 * preferible una foto grande a ninguna foto.
 */
export async function fotoADataUrl(
  file: File,
  maxLado = MAX_LADO,
  calidad = CALIDAD,
): Promise<string> {
  if (typeof createImageBitmap !== 'function') return leerCrudo(file);
  try {
    const bitmap = await createImageBitmap(file);
    const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
    const ancho = Math.round(bitmap.width * escala);
    const alto = Math.round(bitmap.height * escala);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) return leerCrudo(file);
    ctx.drawImage(bitmap, 0, 0, ancho, alto);
    bitmap.close?.();
    return canvas.toDataURL('image/jpeg', calidad);
  } catch {
    return leerCrudo(file);
  }
}
