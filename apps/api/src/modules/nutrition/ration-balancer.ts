import solver from 'javascript-lp-solver';
import type { NutrientRequirement } from './requirements';

export interface BalancerIngredient {
  id: string;
  name: string;
  dryMatterPct: number; // % MS (base tal cual -> materia seca)
  tdnPct: number; // % NDT, base MS
  crudeProteinPct: number; // % PC, base MS
  calciumPct?: number | null; // base MS (informativo)
  phosphorusPct?: number | null; // base MS (informativo)
  costPerKg: number; // costo por kg tal cual (as-fed)
  maxInclusionPct?: number | null; // tope de inclusión como % de la MS total
}

export interface RationItem {
  ingredientId: string;
  name: string;
  kgAsFed: number;
  kgDryMatter: number;
  pctOfDm: number;
  costPerDay: number;
}

export interface BalanceResult {
  feasible: boolean;
  message?: string;
  items: RationItem[];
  totalCostPerDay: number;
  analysis: {
    dmKg: number;
    tdnPct: number;
    cpPct: number;
    caPct: number | null;
    pPct: number | null;
    required: NutrientRequirement;
    meetsTdn: boolean;
    meetsCp: boolean;
  };
}

function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function emptyResult(req: NutrientRequirement, message: string): BalanceResult {
  return {
    feasible: false,
    message,
    items: [],
    totalCostPerDay: 0,
    analysis: { dmKg: 0, tdnPct: 0, cpPct: 0, caPct: null, pPct: null, required: req, meetsTdn: false, meetsCp: false },
  };
}

// Programación lineal de mínimo costo (least-cost feed formulation).
// Variable x_i = kg tal cual del ingrediente i.
//   MS aportada por i      = x_i * dm_i            (dm_i = dryMatterPct/100)
//   NDT (kg) aportado      = x_i * dm_i * ndt_i
//   PC  (kg) aportado      = x_i * dm_i * cp_i
// Restricciones: MS total = DMI ; NDT >= minTdn% * DMI ; PC >= minCp% * DMI ;
//   tope de inclusión opcional: x_i * dm_i <= maxInclusion% * DMI.
// Objetivo: minimizar sum(x_i * costo_i).
export function balanceRation(req: NutrientRequirement, ingredients: BalancerIngredient[]): BalanceResult {
  if (!ingredients.length) {
    return emptyResult(req, 'No hay ingredientes disponibles para formular la ración.');
  }

  const dmi = req.dmiKg;
  const constraints: Record<string, { equal?: number; min?: number; max?: number }> = {
    dm: { equal: dmi },
    tdn: { min: (req.minTdnPct / 100) * dmi },
    cp: { min: (req.minCpPct / 100) * dmi },
  };
  const variables: Record<string, Record<string, number>> = {};

  for (const ing of ingredients) {
    const dm = ing.dryMatterPct / 100;
    const v: Record<string, number> = {
      cost: ing.costPerKg,
      dm,
      tdn: dm * (ing.tdnPct / 100),
      cp: dm * (ing.crudeProteinPct / 100),
    };
    if (ing.maxInclusionPct != null) {
      const capKey = `cap_${ing.id}`;
      constraints[capKey] = { max: (ing.maxInclusionPct / 100) * dmi };
      v[capKey] = dm;
    }
    variables[ing.id] = v;
  }

  const result = solver.Solve({ optimize: 'cost', opType: 'min', constraints, variables }) as Record<
    string,
    number
  > & { feasible?: boolean };

  if (!result || !result.feasible) {
    return emptyResult(
      req,
      'No existe una mezcla factible con los ingredientes y topes dados. Agrega un ingrediente con más energía (NDT) o proteína (PC), o relaja los topes de inclusión.',
    );
  }

  let dmKg = 0;
  let tdnKg = 0;
  let cpKg = 0;
  let caKg = 0;
  let pKg = 0;
  let totalCost = 0;
  let hasCa = false;
  let hasP = false;
  const items: RationItem[] = [];

  for (const ing of ingredients) {
    const kg = Number(result[ing.id] ?? 0);
    if (kg <= 1e-6) continue;
    const dm = ing.dryMatterPct / 100;
    const kgDm = kg * dm;
    dmKg += kgDm;
    tdnKg += kgDm * (ing.tdnPct / 100);
    cpKg += kgDm * (ing.crudeProteinPct / 100);
    if (ing.calciumPct != null) {
      caKg += kgDm * (ing.calciumPct / 100);
      hasCa = true;
    }
    if (ing.phosphorusPct != null) {
      pKg += kgDm * (ing.phosphorusPct / 100);
      hasP = true;
    }
    const costPerDay = kg * ing.costPerKg;
    totalCost += costPerDay;
    items.push({
      ingredientId: ing.id,
      name: ing.name,
      kgAsFed: round(kg, 3),
      kgDryMatter: round(kgDm, 3),
      pctOfDm: 0,
      costPerDay: round(costPerDay, 2),
    });
  }

  for (const it of items) {
    it.pctOfDm = dmKg > 0 ? round((it.kgDryMatter / dmKg) * 100, 1) : 0;
  }

  const tdnPct = dmKg > 0 ? round((tdnKg / dmKg) * 100, 2) : 0;
  const cpPct = dmKg > 0 ? round((cpKg / dmKg) * 100, 2) : 0;

  return {
    feasible: true,
    items,
    totalCostPerDay: round(totalCost, 2),
    analysis: {
      dmKg: round(dmKg, 3),
      tdnPct,
      cpPct,
      caPct: hasCa && dmKg > 0 ? round((caKg / dmKg) * 100, 3) : null,
      pPct: hasP && dmKg > 0 ? round((pKg / dmKg) * 100, 3) : null,
      required: req,
      meetsTdn: tdnPct >= req.minTdnPct - 0.05,
      meetsCp: cpPct >= req.minCpPct - 0.05,
    },
  };
}
