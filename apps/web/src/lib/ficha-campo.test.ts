// Pestañas Salud y Reproducción de la ficha del celular: qué tratamientos
// siguen corriendo, cuándo se acaba el retiro y si la vaca está preñada, por
// confirmar o vacía. Es lo que el vaquero mira parado al lado del animal.
import { describe, expect, it } from 'vitest';
import {
  DIAS_GESTACION,
  resumenReproductivo,
  tratamientos,
  unirEventos,
  vacunas,
  type EventoCampo,
} from './ficha-campo';

const HOY = new Date(2026, 9, 6); // 6 oct 2026
const ev = (
  id: string,
  eventType: string,
  eventDate: string,
  data: Record<string, unknown> = {},
): EventoCampo => ({
  id,
  eventType,
  eventDate,
  data,
});

describe('salud', () => {
  it('un tratamiento sigue activo hasta su último día y el retiro cuenta desde el fin', () => {
    const [t] = tratamientos(
      [
        ev('t1', 'TREATMENT', '2026-10-01', {
          medication: 'Oxitetraciclina',
          durationDays: 5,
          milkWithholdDays: 3,
        }),
      ],
      HOY,
    );
    expect(t).toMatchObject({ medicamento: 'Oxitetraciclina', activo: true });
    expect(t!.fin.getDate()).toBe(6);
    expect(t!.retiroLecheHasta!.getDate()).toBe(9);
    expect(t!.retiroCarneHasta).toBeNull();
  });

  it('un tratamiento terminado ya no es activo', () => {
    const [t] = tratamientos(
      [ev('t1', 'TREATMENT', '2026-09-01', { medication: 'X', durationDays: 3 })],
      HOY,
    );
    expect(t!.activo).toBe(false);
  });

  it('vacunas de la más reciente a la más vieja, sin mezclar otros eventos', () => {
    const v = vacunas([
      ev('v1', 'VACCINATION', '2026-03-01', { vaccine: 'Aftosa', doseMl: 2 }),
      ev('w', 'WEIGHT', '2026-09-01'),
      ev('v2', 'VACCINATION', '2026-09-15', { vaccine: 'Brucelosis' }),
    ]);
    expect(v.map((x) => x.vacuna)).toEqual(['Brucelosis', 'Aftosa']);
    expect(v[1]!.dosisMl).toBe(2);
  });

  it('une el historial con los eventos de la ficha sin repetir', () => {
    const a = ev('v1', 'VACCINATION', '2026-03-01');
    expect(unirEventos([a], [a, ev('v2', 'VACCINATION', '2026-04-01')]).map((e) => e.id)).toEqual([
      'v2',
      'v1',
    ]);
  });
});

describe('reproducción', () => {
  it('servida sin diagnóstico: preñez por confirmar, con fecha desde cuándo palpar', () => {
    const r = resumenReproductivo(
      [ev('i', 'INSEMINATION', '2026-09-20'), ev('c', 'HEAT', '2026-09-19')],
      'SERVIDA',
      HOY,
    );
    expect(r.situacion).toMatchObject({
      tipo: 'por-confirmar',
      diasDesdeServicio: 16,
      yaSePuede: false,
    });
    expect(r.recientes.map((e) => e.id)).toEqual(['i', 'c']);
  });

  it('diagnóstico positivo: parto esperado a 283 días del último servicio', () => {
    const r = resumenReproductivo(
      [
        ev('i', 'INSEMINATION', '2026-05-01'),
        ev('d', 'PREGNANCY_DIAGNOSIS', '2026-06-10', { pregnancyConfirmed: true }),
      ],
      'PRENADA_CONFIRMADA',
      HOY,
    );
    expect(r.situacion.tipo).toBe('prenada');
    if (r.situacion.tipo !== 'prenada') return;
    const esperado = new Date(2026, 4, 1 + DIAS_GESTACION);
    expect(r.situacion.partoEsperado.toDateString()).toBe(esperado.toDateString());
    expect(r.situacion.diasParaParto).toBeGreaterThan(0);
  });

  it('diagnóstico negativo después del servicio: vacía', () => {
    const r = resumenReproductivo(
      [
        ev('i', 'NATURAL_MATING', '2026-07-01'),
        ev('d', 'PREGNANCY_DIAGNOSIS', '2026-08-10', { pregnancyConfirmed: false }),
      ],
      'VACIA',
      HOY,
    );
    expect(r.situacion.tipo).toBe('vacia');
  });

  it('parto después del último servicio: sin servicio desde el parto', () => {
    const r = resumenReproductivo(
      [ev('i', 'INSEMINATION', '2025-10-01'), ev('p', 'BIRTH', '2026-07-10')],
      'LACTANTE',
      HOY,
    );
    expect(r.situacion).toMatchObject({ tipo: 'sin-servicio' });
  });

  it('sin el diagnóstico en el teléfono, el estado «preñada» de la ficha basta para el parto esperado', () => {
    const r = resumenReproductivo(
      [ev('i', 'INSEMINATION', '2026-05-01')],
      'PRENADA_CONFIRMADA',
      HOY,
    );
    expect(r.situacion.tipo).toBe('prenada');
  });
});
