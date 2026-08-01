/**
 * Motor de liquidación de calidad de leche: a partir del precio base por litro y
 * de la calidad del acopio (tanque), calcula bonificaciones y penalizaciones para
 * obtener el precio final y el valor a pagar.
 *
 * Reglas configurables por organización para reflejar el esquema del comprador
 * (cooperativa / industria). Funciones puras, testeables.
 */

export interface QualityInput {
  fatPct?: number | null;
  proteinPct?: number | null;
  sccThousands?: number | null; // RCS ×1000 cél/mL
  cbtThousands?: number | null; // recuento bacteriano ×1000 UFC/mL
  temperatureC?: number | null;
  freezingPoint?: number | null; // °C (detección de aguado)
}

export interface Tier {
  maxThousands: number; // umbral superior (inclusive)
  adjustPerLiter: number; // ajuste $/L (negativo = penaliza, positivo = bonifica)
}

export interface QualityRuleSet {
  basePricePerLiter: number;
  fat: { referencePct: number; bonusPerTenth: number; penaltyPerTenth: number };
  protein: { referencePct: number; bonusPerTenth: number; penaltyPerTenth: number };
  scc: { tiers: Tier[] }; // ordenados por maxThousands asc
  cbt: { tiers: Tier[] };
  temperature: { maxC: number; penaltyPerLiter: number };
  freezingPoint: { thresholdC: number; penaltyPerLiter: number }; // por encima del umbral = aguado
}

export interface Adjustment {
  factor: string;
  perLiter: number;
}

export interface QualitySettlement {
  basePrice: number;
  adjustments: Adjustment[];
  finalPricePerLiter: number;
  totalAmount: number;
  penalized: boolean;
}

/** Conjunto de reglas por defecto (referencia Colombia, ajustable por organización). */
export const DEFAULT_RULES: QualityRuleSet = {
  basePricePerLiter: 1700, // COP/L (referencia)
  fat: { referencePct: 3.6, bonusPerTenth: 8, penaltyPerTenth: 10 },
  protein: { referencePct: 3.1, bonusPerTenth: 10, penaltyPerTenth: 12 },
  scc: {
    tiers: [
      { maxThousands: 200, adjustPerLiter: 30 }, // bonifica
      { maxThousands: 400, adjustPerLiter: 0 }, // neutro
      { maxThousands: 750, adjustPerLiter: -40 }, // penaliza
      { maxThousands: Infinity, adjustPerLiter: -120 }, // grave / riesgo de rechazo
    ],
  },
  cbt: {
    tiers: [
      { maxThousands: 100, adjustPerLiter: 20 },
      { maxThousands: 300, adjustPerLiter: 0 },
      { maxThousands: Infinity, adjustPerLiter: -50 },
    ],
  },
  temperature: { maxC: 4, penaltyPerLiter: 60 },
  freezingPoint: { thresholdC: -0.52, penaltyPerLiter: 200 },
};

function tierAdjust(tiers: Tier[], value: number): number {
  for (const t of tiers) {
    if (value <= t.maxThousands) return t.adjustPerLiter;
  }
  return tiers.length ? tiers[tiers.length - 1].adjustPerLiter : 0;
}

/** Redondea por décimas: nº de décimas de diferencia (puede ser negativo). */
function tenthsDiff(value: number, reference: number): number {
  return Math.round((value - reference) * 10);
}

export function settleQuality(
  volumeLiters: number,
  q: QualityInput,
  rules: QualityRuleSet = DEFAULT_RULES,
): QualitySettlement {
  const adjustments: Adjustment[] = [];

  // Grasa
  if (q.fatPct != null) {
    const tenths = tenthsDiff(q.fatPct, rules.fat.referencePct);
    if (tenths !== 0) {
      const per = tenths > 0 ? tenths * rules.fat.bonusPerTenth : tenths * rules.fat.penaltyPerTenth;
      adjustments.push({ factor: `Grasa ${q.fatPct}%`, perLiter: per });
    }
  }

  // Proteína
  if (q.proteinPct != null) {
    const tenths = tenthsDiff(q.proteinPct, rules.protein.referencePct);
    if (tenths !== 0) {
      const per =
        tenths > 0 ? tenths * rules.protein.bonusPerTenth : tenths * rules.protein.penaltyPerTenth;
      adjustments.push({ factor: `Proteína ${q.proteinPct}%`, perLiter: per });
    }
  }

  // RCS / SCC
  if (q.sccThousands != null) {
    const per = tierAdjust(rules.scc.tiers, q.sccThousands);
    if (per !== 0) adjustments.push({ factor: `RCS ${q.sccThousands}k`, perLiter: per });
  }

  // Recuento bacteriano
  if (q.cbtThousands != null) {
    const per = tierAdjust(rules.cbt.tiers, q.cbtThousands);
    if (per !== 0) adjustments.push({ factor: `CBT ${q.cbtThousands}k`, perLiter: per });
  }

  // Temperatura (cadena de frío)
  if (q.temperatureC != null && q.temperatureC > rules.temperature.maxC) {
    adjustments.push({
      factor: `Temperatura ${q.temperatureC}°C`,
      perLiter: -rules.temperature.penaltyPerLiter,
    });
  }

  // Punto crioscópico (aguado): por encima del umbral indica adición de agua
  if (q.freezingPoint != null && q.freezingPoint > rules.freezingPoint.thresholdC) {
    adjustments.push({
      factor: `Punto crioscópico ${q.freezingPoint}°C (aguado)`,
      perLiter: -rules.freezingPoint.penaltyPerLiter,
    });
  }

  const totalAdjust = adjustments.reduce((s, a) => s + a.perLiter, 0);
  const finalPricePerLiter = Math.max(0, rules.basePricePerLiter + totalAdjust);
  const totalAmount = +(finalPricePerLiter * volumeLiters).toFixed(2);
  const penalized = adjustments.some((a) => a.perLiter < 0);

  return {
    basePrice: rules.basePricePerLiter,
    adjustments,
    finalPricePerLiter: +finalPricePerLiter.toFixed(2),
    totalAmount,
    penalized,
  };
}

/** Umbral sanitario (independiente del de pago) para alertar mastitis subclínica. */
export const SCC_HEALTH_ALERT_THOUSANDS = 400;
