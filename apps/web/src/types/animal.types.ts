export interface Animal {
  id: string;
  officialTag: string | null;
  privateTag: string | null;
  name: string | null;
  breed: string | null;
  sex: 'MALE' | 'FEMALE';
  birthDate: string | null;
  color: string | null;
  marks: string | null;
  brandMark: string | null;
  femaleStatus: string | null;
  maleStatus: string | null;
  isActive: boolean;
  /** Último peso registrado. Prisma serializa los Decimal como string. */
  currentWeightKg: number | string | null;
  /** Ganancia media diaria, kg/día. Mismo detalle del Decimal. */
  dailyWeightGainKg: number | string | null;
  /** Fin del retiro de leche. Con fecha futura, esa vaca NO se ordeña al tanque. */
  milkWithholdUntil: string | null;
  /** Fin del retiro de carne. Con fecha futura, ese animal NO se manda a sacrificio. */
  meatWithholdUntil: string | null;
  farmId: string;
  organizationId: string;
  createdAt: string;
  sire: { id: string; name: string | null; officialTag: string | null } | null;
  dam: { id: string; name: string | null; officialTag: string | null } | null;
  /** Potrero donde está hoy. null = todavía sin asignar. */
  paddock: { id: string; name: string } | null;
  /** Solo viene relleno en animales dados de baja. */
  exitReason: 'SALE' | 'DEATH' | 'THEFT' | 'CULL' | null;
  exitDate: string | null;
  exitNotes: string | null;
  _count: { events: number };
}

export interface AnimalEvent {
  id: string;
  eventType: string;
  eventDate: string;
  data: Record<string, unknown>;
  notes: string | null;
  createdAt: string;
}

export interface AnimalDetail extends Animal {
  sire: { id: string; name: string | null; officialTag: string | null; breed: string | null } | null;
  dam: { id: string; name: string | null; officialTag: string | null; breed: string | null } | null;
  events: AnimalEvent[];
  photos: { id: string; url: string; isPrimary?: boolean; createdAt: string }[];
  movements: Array<{
    id: string;
    movedAt: string;
    reason: string | null;
    notes: string | null;
    fromPaddock: { id: string; name: string } | null;
    toPaddock: { id: string; name: string } | null;
  }>;
}

export interface AnimalFormData {
  officialTag?: string;
  privateTag?: string;
  name?: string;
  breed?: string;
  sex: 'MALE' | 'FEMALE';
  birthDate?: string;
  color?: string;
  marks?: string;
  brandMark?: string;
  femaleStatus?: string;
  maleStatus?: string;
}

export const FEMALE_STATUS_LABELS: Record<string, string> = {
  TERNERA: 'Ternera',
  NOVILLA_LEVANTE: 'Novilla levante',
  NOVILLA_VIENTRE: 'Novilla vientre',
  VACIA: 'Vacía',
  SERVIDA: 'Servida',
  PRENADA_CONFIRMADA: 'Preñada confirmada',
  GESTANTE_AVANZADA: 'Gestante avanzada',
  RECIEN_PARIDA: 'Recién parida',
  LACTANTE: 'Lactante',
  HORRA_SECA: 'Horra/Seca',
  REPETIDORA: 'Repetidora',
  DESCARTE: 'Descarte',
};

export const MALE_STATUS_LABELS: Record<string, string> = {
  TERNERO: 'Ternero',
  MAUTE: 'Maute',
  NOVILLO_CEBA: 'Novillo ceba',
  TORO_REPRODUCTOR: 'Toro reproductor',
  DESCARTE: 'Descarte',
};

/**
 * Color del estado productivo. Agrupado por lo que significa para el ganadero,
 * no uno distinto por estado: doce colores no se aprenden, cinco sí.
 *   gris    — crías
 *   cielo   — levante y ceba (creciendo)
 *   pasto   — preñadas, paridas y en ordeño (produciendo)
 *   bosque  — reproductor
 *   trigo   — vacías y servidas (pendiente de confirmar)
 *   arcilla — repetidoras y descarte (decisión)
 */
const CRIA = 'bg-muted text-muted-foreground ring-1 ring-inset ring-border';
const CRECE = 'bg-info/12 text-info-foreground ring-1 ring-inset ring-info/25';
const PRODUCE = 'bg-success/12 text-success-foreground ring-1 ring-inset ring-success/25';
const PENDIENTE = 'bg-warning/15 text-warning-foreground ring-1 ring-inset ring-warning/30';
const DECISION = 'bg-danger/12 text-danger-foreground ring-1 ring-inset ring-danger/25';

export const STATUS_COLORS: Record<string, string> = {
  TERNERA: CRIA,
  TERNERO: CRIA,
  NOVILLA_LEVANTE: CRECE,
  NOVILLA_VIENTRE: CRECE,
  MAUTE: CRECE,
  NOVILLO_CEBA: CRECE,
  TORO_REPRODUCTOR: 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/20',
  VACIA: PENDIENTE,
  SERVIDA: PENDIENTE,
  PRENADA_CONFIRMADA: PRODUCE,
  GESTANTE_AVANZADA: PRODUCE,
  RECIEN_PARIDA: PRODUCE,
  LACTANTE: PRODUCE,
  HORRA_SECA: CRIA,
  REPETIDORA: DECISION,
  DESCARTE: DECISION,
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  WEIGHT: 'Pesaje',
  VACCINATION: 'Vacunación',
  TREATMENT: 'Tratamiento',
  HEAT: 'Celo',
  INSEMINATION: 'Inseminación',
  NATURAL_MATING: 'Monta natural',
  PREGNANCY_DIAGNOSIS: 'Diagnóstico gestación',
  BIRTH: 'Parto',
  DRYING: 'Secado',
  TRANSFER: 'Traslado',
  SALE: 'Venta',
  DEATH: 'Muerte',
  NOTE: 'Nota',
  ACQUISITION: 'Ingreso al hato',
};

/** Por qué salió del hato, en palabras de finca. */
export const EXIT_REASON_LABELS: Record<string, string> = {
  SALE: 'Vendido',
  DEATH: 'Muerto',
  THEFT: 'Robado',
  CULL: 'Descartado',
};
