import { useEffect, useRef } from 'react';

/**
 * Captura lecturas de un escáner RFID USB que emula teclado (HID). Distingue un
 * escaneo (ráfaga de dígitos < INTERKEY_MS entre teclas, terminada en Enter) del
 * tecleo humano, y no interfiere cuando el foco está en un campo de texto libre.
 */
export const INTERKEY_MS = 35;
const MIN_LEN = 10;
const MAX_LEN = 24;

/**
 * La regla de la ráfaga, sin ventana ni React. La usa el hook y también el
 * campo de peso del modo «Pesaje»: ahí el foco está en el campo y el lector,
 * que es un teclado, escribe la siguiente chapeta DENTRO del peso; el campo
 * tiene que reconocerla como lectura y no como 840 toneladas.
 *
 * `tecla` devuelve el EPC cuando un Enter cierra una ráfaga válida; si no, null.
 */
export function detectorDeRafaga() {
  let buffer = '';
  let ultima = 0;
  return {
    tecla(key: string, ahora: number): string | null {
      const delta = ahora - ultima;
      ultima = ahora;
      if (key === 'Enter') {
        const value = buffer;
        buffer = '';
        return value.length >= MIN_LEN && value.length <= MAX_LEN && /^\d+$/.test(value) ? value : null;
      }
      if (key.length === 1 && /\d/.test(key)) {
        // Si pasó demasiado tiempo desde la última tecla, reinicia (tecleo humano)
        if (delta > INTERKEY_MS && buffer.length > 0) buffer = '';
        buffer += key;
      } else if (key.length === 1) {
        // carácter no numérico en medio → no es un escaneo RFID
        buffer = '';
      }
      return null;
    },
  };
}

export function useHidScanner(onScan: (epc: string) => void, enabled = true) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    const detector = detectorDeRafaga();

    const handler = (e: KeyboardEvent) => {
      // No interferir con escritura manual en inputs/textareas (salvo campos marcados rfid)
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const isField = tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable;
      const isRfidField = el?.getAttribute?.('data-rfid-capture') === 'true';
      if (isField && !isRfidField) return;

      const epc = detector.tecla(e.key, Date.now());
      if (epc) {
        e.preventDefault();
        onScanRef.current(epc);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled]);
}
