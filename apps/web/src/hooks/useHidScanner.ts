import { useEffect, useRef } from 'react';

/**
 * Captura lecturas de un escáner RFID USB que emula teclado (HID). Distingue un
 * escaneo (ráfaga de dígitos < INTERKEY_MS entre teclas, terminada en Enter) del
 * tecleo humano, y no interfiere cuando el foco está en un campo de texto libre.
 */
const INTERKEY_MS = 35;
const MIN_LEN = 10;
const MAX_LEN = 24;

export function useHidScanner(onScan: (epc: string) => void, enabled = true) {
  const buffer = useRef('');
  const lastTime = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const handler = (e: KeyboardEvent) => {
      // No interferir con escritura manual en inputs/textareas (salvo campos marcados rfid)
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const isField = tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable;
      const isRfidField = el?.getAttribute?.('data-rfid-capture') === 'true';
      if (isField && !isRfidField) return;

      const now = Date.now();
      const delta = now - lastTime.current;
      lastTime.current = now;

      if (e.key === 'Enter') {
        const value = buffer.current;
        buffer.current = '';
        if (value.length >= MIN_LEN && value.length <= MAX_LEN && /^\d+$/.test(value)) {
          e.preventDefault();
          onScanRef.current(value);
        }
        return;
      }

      if (e.key.length === 1 && /\d/.test(e.key)) {
        // Si pasó demasiado tiempo desde la última tecla, reinicia (tecleo humano)
        if (delta > INTERKEY_MS && buffer.current.length > 0) buffer.current = '';
        buffer.current += e.key;
      } else if (e.key.length === 1) {
        // carácter no numérico en medio → no es un escaneo RFID
        buffer.current = '';
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled]);
}
