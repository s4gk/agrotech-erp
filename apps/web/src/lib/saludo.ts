/**
 * Saludo según la hora del aparato. El ordeño de las 4 a. m. no es «buenas
 * tardes», y el Panel se abre a cualquier hora.
 */
export function saludo(date: Date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}
