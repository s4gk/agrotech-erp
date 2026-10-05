// Modo «Inventario» del lector: quién está, quién falta y quién sobra en el
// potrero, con lo descargado. Y el peso escrito en la manga del modo «Pesaje».
import { describe, expect, it } from 'vitest';
import {
  calcularInventario,
  esperadosDePotrero,
  leerPeso,
  payloadConteo,
  type AnimalContable,
} from './rfid-modos';
import type { Animal } from '@/types/animal.types';

const animal = (id: string, potrero: string | null, extra: Partial<Animal> = {}): Animal =>
  ({
    id,
    name: null,
    officialTag: `CO-${id}`,
    privateTag: null,
    isActive: true,
    paddock: potrero ? { id: potrero, name: potrero.toUpperCase() } : null,
    ...extra,
  }) as Animal;

const HATO = [
  animal('a1', 'p1'),
  animal('a2', 'p1'),
  animal('a3', 'p1'),
  animal('a4', 'p2'),
  animal('baja', 'p1', { isActive: false }),
];

const ids = (xs: AnimalContable[]) => xs.map((a) => a.id);

describe('inventario', () => {
  it('lo esperado en un potrero son los activos que el hato ubica ahí', () => {
    expect(ids(esperadosDePotrero(HATO, 'p1'))).toEqual(['a1', 'a2', 'a3']);
  });

  it('presentes, faltantes, sobrantes y chapetas sin dueño', () => {
    const esperados = esperadosDePotrero(HATO, 'p1');
    const lecturas = new Map<string, string | null>([
      ['170000000000001', 'a1'],
      ['170000000000004', 'a4'], // está en p2 según el hato
      ['00170000000000999', null], // sin dueño, con ceros del lector delante
    ]);
    const r = calcularInventario(esperados, lecturas, new Set(), HATO);
    expect(ids(r.presentes)).toEqual(['a1']);
    expect(ids(r.faltantes)).toEqual(['a2', 'a3']);
    expect(ids(r.sobrantes)).toEqual(['a4']);
    expect(r.sobrantes[0]!.paddock?.name).toBe('P2');
    expect(r.desconocidas).toEqual(['170000000000999']);
  });

  it('leer la misma oreja varias veces (o dos chapetas del mismo animal) cuenta una vez', () => {
    const lecturas = new Map<string, string | null>([
      ['170000000000001', 'a1'],
      ['982000000000001', 'a1'],
    ]);
    const r = calcularInventario(esperadosDePotrero(HATO, 'p1'), lecturas, new Set(), HATO);
    expect(r.presentes).toHaveLength(1);
  });

  it('marcar a mano cuenta como presente, pero un id ajeno a lo esperado no', () => {
    const r = calcularInventario(esperadosDePotrero(HATO, 'p1'), new Map(), new Set(['a2', 'a4']), HATO);
    expect(ids(r.presentes)).toEqual(['a2']);
    expect(r.manuales).toEqual(['a2']);
    expect(ids(r.sobrantes)).toEqual([]);
  });

  it('el conteo guardado lleva potrero o lote y las listas por id', () => {
    const r = calcularInventario(
      esperadosDePotrero(HATO, 'p1'),
      new Map([['1', 'a1']]),
      new Set(['a3']),
      HATO,
    );
    const inicio = new Date('2026-10-06T10:00:00Z');
    const p = payloadConteo('c1', 'f1', { tipo: 'potrero', id: 'p1', nombre: 'P1' }, 3, r, inicio, inicio);
    expect(p).toMatchObject({
      id: 'c1',
      farmId: 'f1',
      paddockId: 'p1',
      expectedCount: 3,
      presentAnimalIds: ['a1', 'a3'],
      missingAnimalIds: ['a2'],
      manualAnimalIds: ['a3'],
    });
    expect('batchId' in p).toBe(false);
    const l = payloadConteo('c2', 'f1', { tipo: 'lote', id: 'b1', nombre: 'L' }, 3, r, inicio, inicio);
    expect(l.batchId).toBe('b1');
    expect('paddockId' in l).toBe(false);
  });
});

describe('peso escrito en la manga', () => {
  it('acepta coma o punto y descarta lo que no es un bovino', () => {
    expect(leerPeso('321')).toBe(321);
    expect(leerPeso('321,5')).toBe(321.5);
    expect(leerPeso(' 42.25 ')).toBe(42.25);
    expect(leerPeso('0')).toBeNull();
    expect(leerPeso('2500')).toBeNull();
    expect(leerPeso('170000000000001')).toBeNull();
    expect(leerPeso('abc')).toBeNull();
    expect(leerPeso('')).toBeNull();
  });
});
