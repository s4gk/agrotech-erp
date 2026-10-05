/**
 * Títulos de alerta en palabras. Las alertas RFID se guardaban con el código
 * del enum («RFID: MISSING_ANIMAL»); el backend ya las titula bien, pero las
 * que están en la base conservan el título viejo hasta que se vuelvan a
 * disparar. Esto las traduce al mostrarlas.
 */
const RFID_TITLES: Record<string, string> = {
  READER_OFFLINE: 'Lector RFID sin conexión',
  UNKNOWN_TAG: 'Chapeta RFID desconocida',
  DUPLICATE: 'Lectura RFID duplicada',
  CLONE_SUSPECTED: 'Posible chapeta clonada',
  LOW_BATTERY: 'Lector RFID con batería baja',
  MISSING_ANIMAL: 'Animal sin lecturas RFID',
  ANOMALOUS_MOVEMENT: 'Movimiento anómalo de un animal',
};

export function alertTitle(title: string): string {
  const match = /^RFID: ([A-Z_]+)$/.exec(title);
  if (!match) return title;
  return RFID_TITLES[match[1]!] ?? title;
}
