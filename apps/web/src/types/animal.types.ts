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

export const STATUS_COLORS: Record<string, string> = {
  TERNERA: 'bg-gray-100 text-gray-700',
  TERNERO: 'bg-gray-100 text-gray-700',
  NOVILLA_LEVANTE: 'bg-blue-100 text-blue-700',
  NOVILLA_VIENTRE: 'bg-indigo-100 text-indigo-700',
  MAUTE: 'bg-blue-100 text-blue-700',
  NOVILLO_CEBA: 'bg-sky-100 text-sky-700',
  TORO_REPRODUCTOR: 'bg-purple-100 text-purple-700',
  VACIA: 'bg-yellow-100 text-yellow-700',
  SERVIDA: 'bg-orange-100 text-orange-700',
  PRENADA_CONFIRMADA: 'bg-green-100 text-green-700',
  GESTANTE_AVANZADA: 'bg-emerald-100 text-emerald-700',
  RECIEN_PARIDA: 'bg-teal-100 text-teal-700',
  LACTANTE: 'bg-cyan-100 text-cyan-700',
  HORRA_SECA: 'bg-slate-100 text-slate-700',
  REPETIDORA: 'bg-red-100 text-red-700',
  DESCARTE: 'bg-red-100 text-red-700',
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
