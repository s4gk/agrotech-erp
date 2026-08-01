/**
 * Reductor puro del agregado Animal: deriva el estado a partir de la secuencia de
 * eventos. Es la única fuente de verdad de la lógica de derivación (peso actual,
 * GMD, estado reproductivo, retiros, lote/finca actuales, ciclo de vida, lactancias).
 *
 * `state(n) = events.slice(0, n).reduce(applyAnimalEvent, initialAnimalState())`
 *
 * Sin dependencias de Nest/Prisma → testeable al 100%.
 */

export const REDUCER_VERSION = 1;

export type LifecycleStatus = 'ALIVE' | 'SOLD' | 'DEAD';

export interface AnimalState {
  exists: boolean;
  lifecycle: LifecycleStatus;
  bornOnFarm: boolean;
  birthDate: string | null;
  sex: 'MALE' | 'FEMALE' | null;
  breed: string | null;
  damId: string | null;
  sireId: string | null;
  // Productivo
  currentWeightKg: number | null;
  lastWeightDate: string | null;
  gmdKgDay: number | null;
  weighingsCount: number;
  // Reproductivo
  reproStatus:
    | 'VACIA'
    | 'SERVIDA'
    | 'PRENADA_CONFIRMADA'
    | 'LACTANTE'
    | 'HORRA_SECA'
    | null;
  lastServiceDate: string | null;
  lastServiceType: 'INSEMINATION' | 'NATURAL_MATING' | null;
  calvings: number;
  lactationNumber: number;
  // Sanitario
  vaccinationsCount: number;
  treatmentsCount: number;
  activeDiseases: string[];
  milkWithholdUntil: string | null;
  meatWithholdUntil: string | null;
  // Manejo / ubicación
  currentFarmId: string | null;
  currentPaddockId: string | null;
  currentBatchId: string | null;
  // Cierre
  exitReason: 'SALE' | 'DEATH' | null;
  exitDate: string | null;
  // Meta
  eventsApplied: number;
  lastEventAt: string | null;
}

export function initialAnimalState(): AnimalState {
  return {
    exists: false,
    lifecycle: 'ALIVE',
    bornOnFarm: false,
    birthDate: null,
    sex: null,
    breed: null,
    damId: null,
    sireId: null,
    currentWeightKg: null,
    lastWeightDate: null,
    gmdKgDay: null,
    weighingsCount: 0,
    reproStatus: null,
    lastServiceDate: null,
    lastServiceType: null,
    calvings: 0,
    lactationNumber: 0,
    vaccinationsCount: 0,
    treatmentsCount: 0,
    activeDiseases: [],
    milkWithholdUntil: null,
    meatWithholdUntil: null,
    currentFarmId: null,
    currentPaddockId: null,
    currentBatchId: null,
    exitReason: null,
    exitDate: null,
    eventsApplied: 0,
    lastEventAt: null,
  };
}

export interface MinimalEvent {
  eventType: string;
  eventDate: Date | string;
  data: any;
}

const iso = (d: Date | string) => new Date(d).toISOString();
function addDays(base: string, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}
function maxDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a) >= new Date(b) ? a : b;
}

/** Aplica un evento al estado y devuelve el NUEVO estado (inmutable). */
export function applyAnimalEvent(prev: AnimalState, event: MinimalEvent): AnimalState {
  const s: AnimalState = {
    ...prev,
    activeDiseases: [...prev.activeDiseases],
    eventsApplied: prev.eventsApplied + 1,
    lastEventAt: iso(event.eventDate),
  };
  const d = event.data ?? {};
  const when = iso(event.eventDate);

  switch (event.eventType) {
    case 'BIRTH':
      // Si es el nacimiento del propio animal (no de su cría), inicializa el agregado.
      // Heurística: si aún no existe, este BIRTH lo crea.
      if (!prev.exists) {
        s.exists = true;
        s.bornOnFarm = true;
        s.birthDate = d.birthDate ?? when;
        s.sex = d.sex ?? prev.sex;
        s.breed = d.breed ?? prev.breed;
        s.damId = d.damId ?? prev.damId;
        s.sireId = d.sireId ?? prev.sireId;
        if (typeof d.weightKg === 'number') s.currentWeightKg = d.weightKg;
      } else {
        // BIRTH de la cría (la madre registra parto) → cuenta como parto de la madre
        s.calvings = prev.calvings + 1;
      }
      break;

    case 'ACQUISITION':
      s.exists = true;
      s.bornOnFarm = false;
      if (typeof d.weightKg === 'number') s.currentWeightKg = d.weightKg;
      if (d.toFarmId) s.currentFarmId = d.toFarmId;
      break;

    case 'WEIGHT':
      if (typeof d.weightKg === 'number') {
        s.currentWeightKg = d.weightKg;
        s.lastWeightDate = when;
        s.weighingsCount = prev.weighingsCount + 1;
        if (typeof d.gmdKgDay === 'number') s.gmdKgDay = d.gmdKgDay;
        else if (typeof d.gmd === 'number') s.gmdKgDay = d.gmd;
      }
      break;

    case 'VACCINATION':
      s.vaccinationsCount = prev.vaccinationsCount + 1;
      if (d.milkWithholdDays) s.milkWithholdUntil = maxDate(prev.milkWithholdUntil, addDays(when, d.milkWithholdDays));
      if (d.meatWithholdDays) s.meatWithholdUntil = maxDate(prev.meatWithholdUntil, addDays(when, d.meatWithholdDays));
      break;

    case 'TREATMENT':
      s.treatmentsCount = prev.treatmentsCount + 1;
      if (d.milkWithholdDays) s.milkWithholdUntil = maxDate(prev.milkWithholdUntil, addDays(when, d.milkWithholdDays));
      if (d.meatWithholdDays) s.meatWithholdUntil = maxDate(prev.meatWithholdUntil, addDays(when, d.meatWithholdDays));
      break;

    case 'DISEASE':
      if (d.diagnosis && !s.activeDiseases.includes(d.diagnosis)) s.activeDiseases.push(d.diagnosis);
      break;

    case 'HEAT':
      // informativo
      break;

    case 'INSEMINATION':
    case 'NATURAL_MATING':
      s.reproStatus = 'SERVIDA';
      s.lastServiceDate = when;
      s.lastServiceType = event.eventType === 'INSEMINATION' ? 'INSEMINATION' : 'NATURAL_MATING';
      break;

    case 'PREGNANCY_DIAGNOSIS':
      if (d.result === 'POSITIVO') s.reproStatus = 'PRENADA_CONFIRMADA';
      else if (d.result === 'NEGATIVO') s.reproStatus = 'VACIA';
      break;

    case 'CALVING_LACTATION':
      s.reproStatus = 'LACTANTE';
      s.lactationNumber = d.lactationNumber ?? prev.lactationNumber + 1;
      break;

    case 'DRYING':
      s.reproStatus = 'HORRA_SECA';
      break;

    case 'BATCH_CHANGE':
      if (d.toBatchId !== undefined) s.currentBatchId = d.toBatchId;
      break;

    case 'TRANSFER':
      if (d.toFarmId) s.currentFarmId = d.toFarmId;
      if (d.toPaddockId !== undefined) s.currentPaddockId = d.toPaddockId;
      break;

    case 'SALE':
      s.lifecycle = 'SOLD';
      s.exitReason = 'SALE';
      s.exitDate = when;
      break;

    case 'DEATH':
      s.lifecycle = 'DEAD';
      s.exitReason = 'DEATH';
      s.exitDate = when;
      break;

    case 'MILK_YIELD':
    case 'NOTE':
    default:
      break;
  }

  return s;
}

/** Reduce una secuencia completa de eventos (ordenada por sequence) al estado final. */
export function reduceAnimal(events: MinimalEvent[], from: AnimalState = initialAnimalState()): AnimalState {
  return events.reduce(applyAnimalEvent, from);
}
