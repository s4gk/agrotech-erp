import { parseLocalDate } from './dates';

/**
 * Lo que la ficha del celular calcula de los eventos del animal para las
 * pestañas «Salud» y «Reproducción».
 *
 * Funciona con cualquier lista de eventos (historial sanitario, historial
 * reproductivo o los últimos 50 eventos que trae la ficha): sin señal se usa
 * lo que haya en el teléfono, y la pantalla dice si es parcial.
 */

export interface EventoCampo {
  id: string;
  eventType: string;
  eventDate: string;
  data: Record<string, unknown> | null;
  notes?: string | null;
}

/** Gestación media bovina; el mismo número usa el API para «Parto próximo». */
export const DIAS_GESTACION = 283;
/** Antes de esto, palpación o ecografía no confirman la preñez con seguridad. */
export const DIAS_PARA_CONFIRMAR = 35;

const DIA_MS = 86_400_000;

// Por calendario y no sumando milisegundos: con cambio de horario un día no
// mide 24 h y la fecha de parto saldría corrida.
const sumarDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Fecha de un evento. Los eventos se guardan como día (medianoche UTC), y
 * leídos tal cual en Colombia caen la noche anterior: el servicio del 1 de
 * mayo salía el 30 de abril. Medianoche UTC se toma como el día escrito.
 */
export function fechaEvento(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : parseLocalDate(s);
}
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0;
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

function ordenarDesc(eventos: EventoCampo[]): EventoCampo[] {
  return [...eventos].sort(
    (a, b) => fechaEvento(b.eventDate).getTime() - fechaEvento(a.eventDate).getTime(),
  );
}

/** Junta varias fuentes sin repetir eventos (el mismo puede venir en dos). */
export function unirEventos(...fuentes: (EventoCampo[] | undefined | null)[]): EventoCampo[] {
  const vistos = new Map<string, EventoCampo>();
  for (const f of fuentes) for (const e of f ?? []) if (!vistos.has(e.id)) vistos.set(e.id, e);
  return ordenarDesc([...vistos.values()]);
}

// ─── Salud ──────────────────────────────────────────────────────────────────

export interface Vacuna {
  id: string;
  fecha: Date;
  vacuna: string;
  dosisMl: number | null;
}

export interface Tratamiento {
  id: string;
  inicio: Date;
  /** Último día del tratamiento (inicio + duración). */
  fin: Date;
  medicamento: string;
  diagnostico: string | null;
  /** El API cuenta el retiro desde el FIN del tratamiento. */
  retiroLecheHasta: Date | null;
  retiroCarneHasta: Date | null;
  activo: boolean;
}

export function vacunas(eventos: EventoCampo[]): Vacuna[] {
  return ordenarDesc(eventos)
    .filter((e) => e.eventType === 'VACCINATION')
    .map((e) => ({
      id: e.id,
      fecha: fechaEvento(e.eventDate),
      vacuna: txt(e.data?.vaccine) ?? 'Vacuna',
      dosisMl: e.data?.doseMl == null ? null : num(e.data.doseMl),
    }));
}

export function tratamientos(eventos: EventoCampo[], hoy = new Date()): Tratamiento[] {
  const dia = soloDia(hoy);
  return ordenarDesc(eventos)
    .filter((e) => e.eventType === 'TREATMENT')
    .map((e) => {
      const inicio = fechaEvento(e.eventDate);
      const fin = sumarDias(inicio, num(e.data?.durationDays));
      const leche = num(e.data?.milkWithholdDays);
      const carne = num(e.data?.meatWithholdDays);
      return {
        id: e.id,
        inicio,
        fin,
        medicamento: txt(e.data?.medication) ?? 'Tratamiento',
        diagnostico: txt(e.data?.diagnosis),
        retiroLecheHasta: leche > 0 ? sumarDias(fin, leche) : null,
        retiroCarneHasta: carne > 0 ? sumarDias(fin, carne) : null,
        activo: soloDia(fin) >= dia,
      };
    });
}

// ─── Reproducción ───────────────────────────────────────────────────────────

const SERVICIOS = new Set(['INSEMINATION', 'NATURAL_MATING']);
const REPRODUCTIVOS = new Set([
  'HEAT',
  'INSEMINATION',
  'NATURAL_MATING',
  'PREGNANCY_DIAGNOSIS',
  'BIRTH',
  'DRYING',
]);

export type SituacionReproductiva =
  /** Diagnóstico positivo después del último servicio. */
  | { tipo: 'prenada'; servicio: Date; partoEsperado: Date; diasParaParto: number }
  /** Servida y sin diagnóstico todavía. */
  | {
      tipo: 'por-confirmar';
      servicio: Date;
      diasDesdeServicio: number;
      confirmarDesde: Date;
      yaSePuede: boolean;
    }
  /** Diagnóstico negativo tras el último servicio. */
  | { tipo: 'vacia'; diagnostico: Date }
  /** Parió después del último servicio, o nunca se ha servido. */
  | { tipo: 'sin-servicio'; ultimoParto: Date | null };

export interface ResumenReproductivo {
  situacion: SituacionReproductiva;
  /** Celos y servicios, del más reciente al más viejo. */
  recientes: EventoCampo[];
}

const diasEntre = (a: Date, b: Date) =>
  Math.round((soloDia(b).getTime() - soloDia(a).getTime()) / DIA_MS);

/**
 * Situación de la hembra según sus eventos. `femaleStatus` se usa de respaldo:
 * si la ficha dice «Preñada confirmada» pero el diagnóstico no está entre los
 * eventos que hay en el teléfono, se calcula el parto desde el último servicio.
 */
export function resumenReproductivo(
  eventos: EventoCampo[],
  femaleStatus: string | null,
  hoy = new Date(),
): ResumenReproductivo {
  const repro = ordenarDesc(eventos).filter((e) => REPRODUCTIVOS.has(e.eventType));
  const recientes = repro
    .filter((e) => e.eventType === 'HEAT' || SERVICIOS.has(e.eventType))
    .slice(0, 5);
  const servicio = repro.find((e) => SERVICIOS.has(e.eventType));
  const parto = repro.find((e) => e.eventType === 'BIRTH');
  const fechaServicio = servicio ? fechaEvento(servicio.eventDate) : null;
  const fechaParto = parto ? fechaEvento(parto.eventDate) : null;

  if (!fechaServicio || (fechaParto && fechaParto >= fechaServicio)) {
    return { situacion: { tipo: 'sin-servicio', ultimoParto: fechaParto }, recientes };
  }

  const diagnostico = repro.find(
    (e) => e.eventType === 'PREGNANCY_DIAGNOSIS' && fechaEvento(e.eventDate) >= fechaServicio,
  );
  const prenadaPorEstado =
    femaleStatus === 'PRENADA_CONFIRMADA' || femaleStatus === 'GESTANTE_AVANZADA';
  const positivo = diagnostico ? diagnostico.data?.pregnancyConfirmed === true : prenadaPorEstado;

  if (diagnostico && !positivo) {
    return {
      situacion: { tipo: 'vacia', diagnostico: fechaEvento(diagnostico.eventDate) },
      recientes,
    };
  }
  if (positivo) {
    const partoEsperado = sumarDias(fechaServicio, DIAS_GESTACION);
    return {
      situacion: {
        tipo: 'prenada',
        servicio: fechaServicio,
        partoEsperado,
        diasParaParto: diasEntre(hoy, partoEsperado),
      },
      recientes,
    };
  }
  const diasDesdeServicio = diasEntre(fechaServicio, hoy);
  return {
    situacion: {
      tipo: 'por-confirmar',
      servicio: fechaServicio,
      diasDesdeServicio,
      confirmarDesde: sumarDias(fechaServicio, DIAS_PARA_CONFIRMAR),
      yaSePuede: diasDesdeServicio >= DIAS_PARA_CONFIRMAR,
    },
    recientes,
  };
}
