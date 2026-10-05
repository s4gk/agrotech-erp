import {
  fitWoodCurve,
  woodYield,
  peakFromWood,
  persistency,
  woodPersistencyIndex,
  project305,
  predictRange,
  fpcm,
  DailyPoint,
} from './lactation-curve';

/** Genera una serie a partir de parámetros de Wood conocidos (sin ruido). */
function syntheticSeries(a: number, b: number, c: number, maxDim = 300, step = 10): DailyPoint[] {
  const pts: DailyPoint[] = [];
  for (let dim = step; dim <= maxDim; dim += step) {
    pts.push({ dim, liters: a * Math.pow(dim, b) * Math.exp(-c * dim) });
  }
  return pts;
}

describe('lactation-curve · curva de Wood', () => {
  it('recupera los parámetros a, b, c de una serie sintética sin ruido', () => {
    const series = syntheticSeries(18, 0.2, 0.003);
    const fit = fitWoodCurve(series)!;
    expect(fit).not.toBeNull();
    expect(fit.a).toBeCloseTo(18, 1);
    expect(fit.b).toBeCloseTo(0.2, 2);
    expect(fit.c).toBeCloseTo(0.003, 4);
    expect(fit.r2).toBeGreaterThan(0.999);
  });

  it('devuelve null con menos de 4 puntos válidos', () => {
    expect(fitWoodCurve([{ dim: 10, liters: 20 }])).toBeNull();
    expect(fitWoodCurve([])).toBeNull();
  });

  it('devuelve null cuando unos pocos días seguidos dan un ajuste sin sentido', () => {
    // Los primeros cuatro ordeños de una vaca a mitad de lactancia: el sistema
    // es casi singular y antes salía a≈0 con un índice de persistencia enorme.
    const series = [
      { dim: 74, liters: 20.1 },
      { dim: 75, liters: 17.9 },
      { dim: 76, liters: 20.4 },
      { dim: 77, liters: 18.2 },
    ];
    expect(fitWoodCurve(series)).toBeNull();
  });

  it('ignora puntos con dim < 1 o litros <= 0', () => {
    const series = [
      ...syntheticSeries(18, 0.2, 0.003, 100, 10),
      { dim: 0, liters: 5 },
      { dim: 50, liters: 0 },
    ];
    const fit = fitWoodCurve(series)!;
    expect(fit.n).toBe(10); // 10 puntos válidos de 10..100
  });

  it('el pico analítico t=b/c coincide con el máximo numérico', () => {
    const fit = fitWoodCurve(syntheticSeries(18, 0.2, 0.003))!;
    const peak = peakFromWood(fit)!;
    expect(peak.peakDim).toBeCloseTo(0.2 / 0.003, 0); // ≈ 67 DIM
    // Comprobar que es realmente el máximo
    const yAtPeak = woodYield(fit, peak.peakDim);
    expect(woodYield(fit, peak.peakDim - 20)).toBeLessThan(yAtPeak);
    expect(woodYield(fit, peak.peakDim + 20)).toBeLessThan(yAtPeak);
  });

  it('peakFromWood devuelve null si b o c no son positivos', () => {
    expect(peakFromWood({ a: 10, b: -0.1, c: 0.003, r2: 0.9, n: 10 })).toBeNull();
    expect(peakFromWood({ a: 10, b: 0.2, c: 0, r2: 0.9, n: 10 })).toBeNull();
  });

  it('persistencia post-pico entre 0 y 100 con datos decrecientes', () => {
    const pts = syntheticSeries(18, 0.2, 0.003, 305, 5);
    const peak = peakFromWood(fitWoodCurve(pts)!)!;
    const p = persistency(pts, peak.peakLiters)!;
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThanOrEqual(100);
  });

  it('woodPersistencyIndex es mayor cuanto menor es c (curva más plana)', () => {
    const flat = fitWoodCurve(syntheticSeries(18, 0.2, 0.001))!;
    const steep = fitWoodCurve(syntheticSeries(18, 0.2, 0.006))!;
    expect(woodPersistencyIndex(flat)!).toBeGreaterThan(woodPersistencyIndex(steep)!);
  });

  it('project305 es positivo y del orden de magnitud esperado', () => {
    const fit = fitWoodCurve(syntheticSeries(18, 0.2, 0.003))!;
    const total = project305(fit);
    expect(total).toBeGreaterThan(3000);
    expect(total).toBeLessThan(12000);
  });

  it('predictRange devuelve la cantidad de días pedida en orden', () => {
    const fit = fitWoodCurve(syntheticSeries(18, 0.2, 0.003))!;
    const range = predictRange(fit, 100, 30);
    expect(range).toHaveLength(30);
    expect(range[0].dim).toBe(100);
    expect(range[29].dim).toBe(129);
  });
});

describe('lactation-curve · FPCM', () => {
  it('calcula leche corregida grasa-proteína', () => {
    // 30 L, 3.5% grasa, 3.2% proteína
    expect(fpcm(30, 3.5, 3.2)).toBeCloseTo(30 * (0.337 + 0.116 * 3.5 + 0.06 * 3.2), 2);
  });

  it('FPCM crece con mayor grasa', () => {
    expect(fpcm(30, 4.0, 3.2)).toBeGreaterThan(fpcm(30, 3.0, 3.2));
  });
});
