// ─────────────────────────────────────────────────────────────────────────────
// Lectura de un archivo de hato (CSV o XLSX) a filas normalizadas.
//
// Por qué vive aparte del servicio: el 90% de lo que puede salir mal en una
// importación es de parseo (separador, fecha al revés, sexo escrito de seis
// maneras), y eso se prueba sin base de datos. El servicio solo se ocupa de
// cruzar contra lo que ya hay en la finca.
//
// El ganadero exporta desde Excel en español: el separador suele ser ';' y las
// fechas vienen 'dd/mm/aaaa'. Un parser que solo entienda ',' e ISO obliga a
// arreglar el archivo a mano, que es justo lo que la importación venía a evitar.
// ─────────────────────────────────────────────────────────────────────────────
import { AnimalSex } from '@agrotech/shared';

export interface FilaImportada {
  /** Número de línea en el archivo, contando la cabecera (para que cuadre con Excel). */
  linea: number;
  officialTag?: string;
  privateTag?: string;
  name?: string;
  breed?: string;
  sex?: AnimalSex;
  birthDate?: Date;
  color?: string;
  marks?: string;
  brandMark?: string;
  currentWeightKg?: number;
  /** Nombre del potrero tal como venía escrito; el servicio lo resuelve a un id. */
  paddockName?: string;
  errores: string[];
}

/** Cabeceras aceptadas por columna. Se comparan sin tildes, sin espacios y en minúscula. */
const COLUMNAS: Record<string, string[]> = {
  officialTag: ['chapeta', 'chapetaoficial', 'chapetasinigan', 'sinigan', 'numerooficial', 'officialtag'],
  privateTag: ['chapetaparticular', 'chapetainterna', 'chapetafinca', 'numerointerno', 'privatetag'],
  name: ['nombre', 'name'],
  breed: ['raza', 'breed'],
  sex: ['sexo', 'sex'],
  birthDate: ['nacimiento', 'fechanacimiento', 'fechadenacimiento', 'birthdate'],
  color: ['color', 'pelaje'],
  marks: ['senas', 'senales', 'marcas', 'marks'],
  brandMark: ['hierro', 'marcahierro', 'brandmark'],
  currentWeightKg: ['peso', 'pesokg', 'pesoactual', 'kilos', 'weight'],
  paddockName: ['potrero', 'paddock', 'lote'],
};

function normalizarClave(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita tildes
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Mapea cada índice de columna del archivo al campo del animal, o null si no se reconoce. */
export function mapearCabecera(celdas: string[]): Array<keyof FilaImportada | null> {
  return celdas.map((celda) => {
    const clave = normalizarClave(celda);
    for (const [campo, alias] of Object.entries(COLUMNAS)) {
      if (alias.includes(clave)) return campo as keyof FilaImportada;
    }
    return null;
  });
}

/**
 * Parte una línea de CSV respetando comillas dobles ("" es una comilla escapada).
 * Escrito a mano a propósito: meter una dependencia de CSV por 40 líneas de
 * lógica no compensa, y ninguna adivina el separador del Excel español.
 */
export function partirLineaCsv(linea: string, sep: string): string[] {
  const celdas: string[] = [];
  let actual = '';
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (entreComillas) {
      if (c === '"') {
        if (linea[i + 1] === '"') { actual += '"'; i++; }
        else entreComillas = false;
      } else actual += c;
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === sep) {
      celdas.push(actual); actual = '';
    } else actual += c;
  }
  celdas.push(actual);
  return celdas.map((c) => c.trim());
}

/** El separador se deduce de la cabecera: gana el que más columnas produzca. */
export function detectarSeparador(cabecera: string): string {
  const candidatos = [';', ',', '\t', '|'];
  let mejor = ',';
  let max = 0;
  for (const sep of candidatos) {
    const n = partirLineaCsv(cabecera, sep).length;
    if (n > max) { max = n; mejor = sep; }
  }
  return mejor;
}

const SEXO_HEMBRA = ['h', 'hembra', 'f', 'female', 'vaca', 'novilla', 'ternera', 'hembras'];
const SEXO_MACHO = ['m', 'macho', 'male', 'toro', 'novillo', 'ternero', 'machos'];

export function parsearSexo(valor: string): AnimalSex | undefined {
  const v = normalizarClave(valor);
  if (SEXO_HEMBRA.includes(v)) return AnimalSex.FEMALE;
  if (SEXO_MACHO.includes(v)) return AnimalSex.MALE;
  return undefined;
}

/**
 * Acepta 'aaaa-mm-dd', 'dd/mm/aaaa' y 'dd-mm-aaaa'. Con barras SIEMPRE se lee
 * día primero: es lo que escribe un ganadero colombiano, y adivinar por el valor
 * ("¿03/04 es 3 de abril o 4 de marzo?") mete errores silenciosos de un mes.
 */
export function parsearFecha(valor: string): Date | undefined {
  const v = valor.trim();
  if (!v) return undefined;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (m) return armarFecha(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  if (m) return armarFecha(+m[3], +m[2], +m[1]);
  return undefined;
}

function armarFecha(anio: number, mes: number, dia: number): Date | undefined {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return undefined;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  if (d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return undefined;
  return d;
}

/** '1.234,5' (formato colombiano) y '1234.5' valen los dos. */
export function parsearNumero(valor: string): number | undefined {
  const v = valor.trim();
  if (!v) return undefined;
  const limpio = v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : undefined;
}

const HOY_MARGEN_MS = 24 * 60 * 60 * 1000;

/** Construye una fila validada a partir de las celdas ya mapeadas a campos. */
export function construirFila(
  linea: number,
  celdas: string[],
  mapa: Array<keyof FilaImportada | null>,
): FilaImportada {
  const fila: FilaImportada = { linea, errores: [] };
  for (let i = 0; i < mapa.length; i++) {
    const campo = mapa[i];
    if (!campo) continue;
    const bruto = (celdas[i] ?? '').trim();
    if (!bruto) continue;

    switch (campo) {
      case 'sex': {
        const sexo = parsearSexo(bruto);
        if (!sexo) fila.errores.push(`Sexo no reconocido: "${bruto}" (use Hembra o Macho)`);
        else fila.sex = sexo;
        break;
      }
      case 'birthDate': {
        const fecha = parsearFecha(bruto);
        if (!fecha) fila.errores.push(`Fecha de nacimiento no válida: "${bruto}" (use dd/mm/aaaa)`);
        else if (fecha.getTime() > Date.now() + HOY_MARGEN_MS)
          fila.errores.push(`La fecha de nacimiento "${bruto}" está en el futuro`);
        else fila.birthDate = fecha;
        break;
      }
      case 'currentWeightKg': {
        const peso = parsearNumero(bruto);
        if (peso === undefined) fila.errores.push(`Peso no numérico: "${bruto}"`);
        else if (peso <= 0 || peso > 2000) fila.errores.push(`Peso fuera de rango: ${peso} kg`);
        else fila.currentWeightKg = peso;
        break;
      }
      default:
        (fila as unknown as Record<string, unknown>)[campo] = bruto.slice(0, 100);
    }
  }

  if (!fila.officialTag && !fila.privateTag && !fila.name) {
    fila.errores.push('La fila no trae chapeta ni nombre: no hay forma de identificar al animal');
  }
  if (!fila.sex) {
    fila.errores.push('Falta el sexo (columna "Sexo")');
  }
  return fila;
}

export interface ResultadoParseo {
  filas: FilaImportada[];
  /** Cabeceras del archivo que no se supieron mapear; se avisan sin bloquear. */
  columnasIgnoradas: string[];
}

/** Lee un CSV completo (texto ya decodificado). */
export function parsearCsv(texto: string): ResultadoParseo {
  const lineas = texto
    .replace(/^\ufeff/, '') // BOM que mete Excel al guardar como CSV UTF-8
    .split(/\r?\n/);
  const iCabecera = lineas.findIndex((l) => l.trim() !== '');
  if (iCabecera === -1) return { filas: [], columnasIgnoradas: [] };

  const sep = detectarSeparador(lineas[iCabecera]);
  const cabecera = partirLineaCsv(lineas[iCabecera], sep);
  const mapa = mapearCabecera(cabecera);
  const columnasIgnoradas = cabecera.filter((c, i) => c !== '' && mapa[i] === null);

  const filas: FilaImportada[] = [];
  for (let i = iCabecera + 1; i < lineas.length; i++) {
    if (lineas[i].trim() === '') continue;
    filas.push(construirFila(i + 1, partirLineaCsv(lineas[i], sep), mapa));
  }
  return { filas, columnasIgnoradas };
}

/** Lee filas ya extraídas de una hoja de cálculo (matriz de celdas en texto). */
export function parsearMatriz(matriz: string[][]): ResultadoParseo {
  const iCabecera = matriz.findIndex((f) => f.some((c) => (c ?? '').trim() !== ''));
  if (iCabecera === -1) return { filas: [], columnasIgnoradas: [] };

  const cabecera = matriz[iCabecera].map((c) => (c ?? '').trim());
  const mapa = mapearCabecera(cabecera);
  const columnasIgnoradas = cabecera.filter((c, i) => c !== '' && mapa[i] === null);

  const filas: FilaImportada[] = [];
  for (let i = iCabecera + 1; i < matriz.length; i++) {
    const celdas = matriz[i].map((c) => (c ?? '').trim());
    if (celdas.every((c) => c === '')) continue;
    filas.push(construirFila(i + 1, celdas, mapa));
  }
  return { filas, columnasIgnoradas };
}

/** Chapeta con la que se compara: sin espacios, sin guiones y en mayúscula. */
export function claveChapeta(tag: string): string {
  return tag.replace(/[\s-]/g, '').toUpperCase();
}
