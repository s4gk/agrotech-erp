/**
 * Modelo de la curva de lactancia de Wood:  y(t) = a · t^b · e^(−c·t)
 *  - a: nivel de producción inicial
 *  - b: tasa de ascenso hasta el pico
 *  - c: tasa de descenso post-pico
 *
 * Ajuste por linealización:  ln(y) = ln(a) + b·ln(t) − c·t
 * → regresión lineal múltiple (OLS) con dos regresores: ln(t) y t.
 *
 * Funciones puras y testeables (sin dependencias de Nest/Prisma).
 */

export interface DailyPoint {
  dim: number; // días en leche (≥ 1)
  liters: number; // producción del día (> 0)
}

export interface WoodFit {
  a: number;
  b: number;
  c: number;
  r2: number; // bondad de ajuste sobre ln(y)
  n: number; // nº de puntos usados
}

/** Resuelve un sistema lineal 3×3 (A·x = y) por eliminación gaussiana con pivoteo parcial. */
function solve3x3(A: number[][], y: number[]): number[] | null {
  // Matriz aumentada
  const m = A.map((row, i) => [...row, y[i]]);
  for (let col = 0; col < 3; col++) {
    // Pivoteo parcial
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    if (Math.abs(m[pivot][col]) < 1e-12) return null; // singular
    [m[col], m[pivot]] = [m[pivot], m[col]];
    // Eliminación
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      for (let k = col; k < 4; k++) m[r][k] -= factor * m[col][k];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

/**
 * Rangos holgados para una vaca real: a es litros (nivel inicial), b el ascenso
 * y c el descenso diario. Fuera de aquí el ajuste es ruido numérico.
 */
function isPlausibleWood(a: number, b: number, c: number): boolean {
  return a >= 0.1 && a <= 200 && b >= -1 && b <= 3 && c >= -0.05 && c <= 0.1;
}

/**
 * Ajusta la curva de Wood a una serie de puntos (dim, litros).
 * Requiere ≥ 4 puntos válidos (dim ≥ 1, litros > 0). Devuelve null si no se puede ajustar.
 */
export function fitWoodCurve(points: DailyPoint[]): WoodFit | null {
  const pts = points.filter((p) => p.dim >= 1 && p.liters > 0);
  if (pts.length < 4) return null;

  // Regresores: x1 = ln(t), x2 = t ; respuesta: Y = ln(liters)
  // Normal equations para [intercept, b, -c]:  (X'X) β = X'Y
  let n = 0;
  let sX1 = 0,
    sX2 = 0,
    sY = 0;
  let sX1X1 = 0,
    sX2X2 = 0,
    sX1X2 = 0;
  let sX1Y = 0,
    sX2Y = 0;
  for (const p of pts) {
    const x1 = Math.log(p.dim);
    const x2 = p.dim;
    const Y = Math.log(p.liters);
    n++;
    sX1 += x1;
    sX2 += x2;
    sY += Y;
    sX1X1 += x1 * x1;
    sX2X2 += x2 * x2;
    sX1X2 += x1 * x2;
    sX1Y += x1 * Y;
    sX2Y += x2 * Y;
  }

  const A = [
    [n, sX1, sX2],
    [sX1, sX1X1, sX1X2],
    [sX2, sX1X2, sX2X2],
  ];
  const rhs = [sY, sX1Y, sX2Y];
  const sol = solve3x3(A, rhs);
  if (!sol) return null;

  const [lnA, b, negC] = sol;
  const a = Math.exp(lnA);
  const c = -negC;
  if (!isFinite(a) || !isFinite(b) || !isFinite(c)) return null;
  // Con pocos días seguidos (los primeros ordeños de una finca nueva) ln(t) y t
  // son casi colineales y el sistema devuelve cualquier cosa: a≈0, c≈1e-40.
  // Eso no es una curva de lactancia, y el índice de persistencia que sale de
  // ahí desbordaba el Decimal(8,4) y tumbaba el cierre del ordeño con un 500.
  if (!isPlausibleWood(a, b, c)) return null;

  // R² sobre la escala log
  const meanY = sY / n;
  let ssRes = 0;
  let ssTot = 0;
  for (const p of pts) {
    const Y = Math.log(p.liters);
    const pred = lnA + b * Math.log(p.dim) + negC * p.dim;
    ssRes += (Y - pred) ** 2;
    ssTot += (Y - meanY) ** 2;
  }
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;

  return { a, b, c, r2, n };
}

/** Producción estimada por la curva de Wood en el día t. */
export function woodYield(fit: WoodFit, dim: number): number {
  if (dim < 1) return 0;
  const y = fit.a * Math.pow(dim, fit.b) * Math.exp(-fit.c * dim);
  return isFinite(y) && y > 0 ? y : 0;
}

/** Pico de la curva: t_pico = b/c, y_pico = a·(b/c)^b·e^(−b). */
export function peakFromWood(fit: WoodFit): { peakDim: number; peakLiters: number } | null {
  if (fit.b <= 0 || fit.c <= 0) return null;
  const peakDim = fit.b / fit.c;
  const peakLiters = woodYield(fit, peakDim);
  return { peakDim: Math.round(peakDim), peakLiters: +peakLiters.toFixed(2) };
}

/**
 * Persistencia observada: % de la producción del pico que se mantiene en promedio
 * después del pico. 100% = sin caída.
 */
export function persistency(points: DailyPoint[], peakLiters: number): number | null {
  if (peakLiters <= 0) return null;
  const post = points.filter((p) => p.liters > 0);
  if (post.length === 0) return null;
  const avg = post.reduce((s, p) => s + p.liters, 0) / post.length;
  return +((avg / peakLiters) * 100).toFixed(2);
}

/** Índice de persistencia de Wood: S = −(b+1)·ln(c). Mayor = más persistente. */
export function woodPersistencyIndex(fit: WoodFit): number | null {
  if (fit.c <= 0) return null;
  return +(-(fit.b + 1) * Math.log(fit.c)).toFixed(3);
}

/** Proyección de producción acumulada a 305 días (suma diaria de la curva). */
export function project305(fit: WoodFit): number {
  let total = 0;
  for (let t = 1; t <= 305; t++) total += woodYield(fit, t);
  return +total.toFixed(2);
}

/** Predicción de los próximos `days` días a partir de `fromDim`. */
export function predictRange(fit: WoodFit, fromDim: number, days: number): DailyPoint[] {
  const out: DailyPoint[] = [];
  for (let i = 0; i < days; i++) {
    const dim = fromDim + i;
    out.push({ dim, liters: +woodYield(fit, dim).toFixed(2) });
  }
  return out;
}

/**
 * Leche corregida por grasa y proteína (FPCM, kg/día). Permite comparar vacas
 * en igualdad energética independientemente de la concentración de sólidos.
 */
export function fpcm(liters: number, fatPct: number, proteinPct: number): number {
  return +(liters * (0.337 + 0.116 * fatPct + 0.06 * proteinPct)).toFixed(2);
}
