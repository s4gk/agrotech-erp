export type EventCategory = 'CICLO_VIDA' | 'SANITARIO' | 'REPRODUCTIVO' | 'PRODUCTIVO' | 'MANEJO';

interface Presentation {
  category: EventCategory;
  icon: string;
  title: string;
  summary: (data: any) => string;
}

const num = (v: unknown, suffix = '') => (v == null ? '' : `${v}${suffix}`);

/** Mapa de presentación legible por tipo de evento (para la historia clínica). */
const MAP: Record<string, Presentation> = {
  BIRTH: {
    category: 'CICLO_VIDA',
    icon: 'baby',
    title: 'Nacimiento / Parto',
    summary: (d) => [d.sex && `Sexo ${d.sex}`, d.breed, num(d.weightKg, ' kg')].filter(Boolean).join(' · ') || 'Nacimiento registrado',
  },
  ACQUISITION: {
    category: 'CICLO_VIDA',
    icon: 'shopping-cart',
    title: 'Compra / Ingreso',
    summary: (d) => [d.from && `Origen: ${d.from}`, num(d.weightKg, ' kg'), d.priceCop && `$${d.priceCop}`].filter(Boolean).join(' · ') || 'Animal adquirido',
  },
  SALE: {
    category: 'CICLO_VIDA',
    icon: 'dollar-sign',
    title: 'Venta',
    summary: (d) => [num(d.weightKg, ' kg'), d.priceCop && `$${d.priceCop}`].filter(Boolean).join(' · ') || 'Animal vendido',
  },
  DEATH: {
    category: 'CICLO_VIDA',
    icon: 'skull',
    title: 'Muerte',
    summary: (d) => [d.cause && `Causa: ${d.cause}`, d.necropsy && 'con necropsia'].filter(Boolean).join(' · ') || 'Muerte registrada',
  },
  WEIGHT: {
    category: 'PRODUCTIVO',
    icon: 'scale',
    title: 'Pesaje',
    summary: (d) => [num(d.weightKg, ' kg'), (d.gmdKgDay ?? d.gmd) != null && `GMD ${d.gmdKgDay ?? d.gmd} kg/d`].filter(Boolean).join(' · '),
  },
  MILK_YIELD: {
    category: 'PRODUCTIVO',
    icon: 'milk',
    title: 'Producción de leche',
    summary: (d) => [num(d.liters, ' L'), d.shift, d.dim != null && `DIM ${d.dim}`].filter(Boolean).join(' · '),
  },
  CALVING_LACTATION: {
    category: 'PRODUCTIVO',
    icon: 'milk',
    title: 'Inicio de lactancia',
    summary: (d) => (d.lactationNumber ? `Lactancia #${d.lactationNumber}` : 'Lactancia iniciada'),
  },
  DRYING: { category: 'PRODUCTIVO', icon: 'moon', title: 'Secado', summary: () => 'Vaca secada' },
  VACCINATION: {
    category: 'SANITARIO',
    icon: 'syringe',
    title: 'Vacunación',
    summary: (d) => [d.vaccine, num(d.doseMl, ' mL'), d.route, d.meatWithholdDays && `retiro carne ${d.meatWithholdDays}d`].filter(Boolean).join(' · '),
  },
  TREATMENT: {
    category: 'SANITARIO',
    icon: 'pill',
    title: 'Tratamiento',
    summary: (d) => [d.drug, num(d.doseMl, ' mL'), d.milkWithholdDays && `retiro leche ${d.milkWithholdDays}d`].filter(Boolean).join(' · '),
  },
  DISEASE: {
    category: 'SANITARIO',
    icon: 'thermometer',
    title: 'Enfermedad / Diagnóstico',
    summary: (d) => [d.diagnosis, d.severity].filter(Boolean).join(' · ') || 'Diagnóstico registrado',
  },
  HEAT: { category: 'REPRODUCTIVO', icon: 'heart', title: 'Celo', summary: () => 'Celo detectado' },
  INSEMINATION: {
    category: 'REPRODUCTIVO',
    icon: 'heart',
    title: 'Inseminación',
    summary: (d) => [d.strawId && `Pajilla ${d.strawId}`, d.technician].filter(Boolean).join(' · ') || 'IA registrada',
  },
  NATURAL_MATING: {
    category: 'REPRODUCTIVO',
    icon: 'heart',
    title: 'Monta natural',
    summary: (d) => (d.sireId ? `Toro ${d.sireId}` : 'Monta registrada'),
  },
  PREGNANCY_DIAGNOSIS: {
    category: 'REPRODUCTIVO',
    icon: 'stethoscope',
    title: 'Diagnóstico de gestación',
    summary: (d) => [d.result, d.method, d.gestationDays && `${d.gestationDays}d`].filter(Boolean).join(' · '),
  },
  BATCH_CHANGE: {
    category: 'MANEJO',
    icon: 'layers',
    title: 'Cambio de lote',
    summary: (d) => [d.reason].filter(Boolean).join(' · ') || 'Cambio de lote',
  },
  TRANSFER: {
    category: 'MANEJO',
    icon: 'truck',
    title: 'Traslado',
    summary: () => 'Traslado de finca/potrero',
  },
  EVENT_CORRECTED: {
    category: 'MANEJO',
    icon: 'edit',
    title: 'Corrección',
    summary: (d) => d.reason || 'Evento corregido',
  },
  NOTE: {
    category: 'MANEJO',
    icon: 'file-text',
    title: 'Nota',
    summary: (d) => {
      if (d.kind === 'RFID_TAG_ASSIGNED') return `Tag RFID asignado: ${d.epc}`;
      if (d.kind === 'RFID_TAG_REMOVED') return `Tag RFID removido: ${d.epc} (${d.reason ?? ''})`;
      if (d.kind === 'RFID_TAG_REPLACED') return `Tag RFID reemplazado: ${d.oldEpc} → ${d.newEpc}`;
      return d.text || '';
    },
  },
};

const FALLBACK: Presentation = { category: 'MANEJO', icon: 'circle', title: 'Evento', summary: () => '' };

export interface TimelineEntry {
  id: string;
  sequence: number | null;
  eventType: string;
  category: EventCategory;
  icon: string;
  title: string;
  summary: string;
  occurredAt: Date;
  recordedAt: Date;
  source: string;
  actorId: string | null;
  notes: string | null;
  corrected: boolean;
  data: any;
}

export function presentEvent(row: {
  id: string;
  sequence: number | null;
  eventType: string;
  eventDate: Date;
  createdAt: Date;
  source: string;
  createdById: string | null;
  notes: string | null;
  data: any;
}): TimelineEntry {
  const p = MAP[row.eventType] ?? FALLBACK;
  return {
    id: row.id,
    sequence: row.sequence,
    eventType: row.eventType,
    category: p.category,
    icon: p.icon,
    title: p.title,
    summary: (() => {
      try {
        return p.summary(row.data ?? {});
      } catch {
        return '';
      }
    })(),
    occurredAt: row.eventDate,
    recordedAt: row.createdAt,
    source: row.source,
    actorId: row.createdById,
    notes: row.notes,
    corrected: false,
    data: row.data,
  };
}

export function categoryOf(eventType: string): EventCategory {
  return (MAP[eventType] ?? FALLBACK).category;
}
