import { settleQuality, DEFAULT_RULES } from './quality-pricing';

describe('quality-pricing · liquidación de calidad', () => {
  it('sin desviaciones devuelve el precio base y no penaliza', () => {
    const s = settleQuality(1000, {
      fatPct: 3.6,
      proteinPct: 3.1,
      sccThousands: 300,
      cbtThousands: 200,
      temperatureC: 3.5,
    });
    expect(s.finalPricePerLiter).toBe(DEFAULT_RULES.basePricePerLiter);
    expect(s.penalized).toBe(false);
    expect(s.totalAmount).toBe(DEFAULT_RULES.basePricePerLiter * 1000);
  });

  it('bonifica grasa y proteína por encima de la referencia', () => {
    const s = settleQuality(1000, { fatPct: 4.1, proteinPct: 3.4 }); // +5 y +3 décimas
    // grasa: +5*8 = 40 ; proteína: +3*10 = 30
    expect(s.finalPricePerLiter).toBe(DEFAULT_RULES.basePricePerLiter + 40 + 30);
    expect(s.penalized).toBe(false);
  });

  it('penaliza grasa baja', () => {
    const s = settleQuality(1000, { fatPct: 3.2 }); // -4 décimas * 10
    expect(s.finalPricePerLiter).toBe(DEFAULT_RULES.basePricePerLiter - 40);
    expect(s.penalized).toBe(true);
  });

  it('aplica el tier de RCS correcto', () => {
    const bonus = settleQuality(1000, { sccThousands: 150 });
    expect(bonus.adjustments[0].perLiter).toBe(30);
    const penal = settleQuality(1000, { sccThousands: 600 });
    expect(penal.adjustments[0].perLiter).toBe(-40);
    const grave = settleQuality(1000, { sccThousands: 900 });
    expect(grave.adjustments[0].perLiter).toBe(-120);
  });

  it('penaliza temperatura fuera de cadena de frío', () => {
    const s = settleQuality(500, { temperatureC: 8 });
    expect(s.penalized).toBe(true);
    expect(s.adjustments.some((a) => a.factor.includes('Temperatura'))).toBe(true);
  });

  it('penaliza aguado por punto crioscópico alto', () => {
    const s = settleQuality(500, { freezingPoint: -0.4 });
    expect(s.penalized).toBe(true);
    expect(s.finalPricePerLiter).toBe(DEFAULT_RULES.basePricePerLiter - 200);
  });

  it('el precio final nunca es negativo', () => {
    const s = settleQuality(100, {
      fatPct: 1.0,
      proteinPct: 1.0,
      sccThousands: 2000,
      temperatureC: 20,
      freezingPoint: 0,
    });
    expect(s.finalPricePerLiter).toBeGreaterThanOrEqual(0);
  });

  it('acumula varios ajustes y calcula el total', () => {
    const s = settleQuality(2000, { fatPct: 4.0, sccThousands: 600 }); // +4*8=32, -40
    const expectedPrice = DEFAULT_RULES.basePricePerLiter + 32 - 40;
    expect(s.finalPricePerLiter).toBe(expectedPrice);
    expect(s.totalAmount).toBe(expectedPrice * 2000);
    expect(s.penalized).toBe(true);
  });
});
