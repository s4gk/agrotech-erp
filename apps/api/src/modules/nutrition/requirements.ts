export interface NutrientRequirement {
  dmiKg: number; // consumo de materia seca objetivo (kg MS/día)
  minTdnPct: number; // % NDT mínimo (base materia seca)
  minCpPct: number; // % PC (proteína cruda) mínimo (base materia seca)
}

// Requerimientos orientativos para ganadería tropical/doble propósito (aprox. NRC).
// Son valores de referencia ajustables; el endpoint permite sobreescribirlos.
export const CATEGORY_REQUIREMENTS: Record<string, { label: string; req: NutrientRequirement }> = {
  VACA_LACTANCIA: { label: 'Vaca en lactancia', req: { dmiKg: 12, minTdnPct: 65, minCpPct: 16 } },
  VACA_SECA: { label: 'Vaca seca / gestante', req: { dmiKg: 9, minTdnPct: 55, minCpPct: 9 } },
  LEVANTE: { label: 'Levante (hembra/macho)', req: { dmiKg: 6, minTdnPct: 65, minCpPct: 14 } },
  CEBA: { label: 'Ceba / engorde', req: { dmiKg: 9, minTdnPct: 70, minCpPct: 12 } },
  TERNERO: { label: 'Ternero (destete)', req: { dmiKg: 3, minTdnPct: 70, minCpPct: 18 } },
  TORO: { label: 'Toro (mantenimiento)', req: { dmiKg: 10, minTdnPct: 55, minCpPct: 9 } },
};

export type AnimalCategory = keyof typeof CATEGORY_REQUIREMENTS;

export function requirementCatalog() {
  return Object.entries(CATEGORY_REQUIREMENTS).map(([key, v]) => ({
    key,
    label: v.label,
    ...v.req,
  }));
}
