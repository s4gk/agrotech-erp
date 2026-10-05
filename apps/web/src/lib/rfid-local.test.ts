// Resolución RFID sin señal: el lector en la manga tiene que encontrar la vaca
// con lo descargado en el teléfono, y no confundir dos animales parecidos.
import { describe, expect, it } from 'vitest';
import { normalizarEpc, resolverEpcLocal } from './rfid-local';
import type { Animal } from '@/types/animal.types';

const vaca = (id: string, officialTag: string | null, extra: Partial<Animal> = {}) =>
  ({ id, officialTag, privateTag: null, isActive: true, ...extra }) as Animal;

describe('normalizarEpc', () => {
  it('quita separadores y toma los últimos 15 dígitos', () => {
    expect(normalizarEpc('170 0000 0000 1234')).toBe('170000000001234');
    expect(normalizarEpc('00170000000001234')).toBe('170000000001234');
  });
});

describe('resolverEpcLocal', () => {
  const herd = [vaca('a1', 'CO-0453'), vaca('a2', '170000000009999'), vaca('a3', null)];

  it('resuelve por el índice de chapetas electrónicas', () => {
    const index = [{ epc: '170000000001234', animalId: 'a3' }];
    expect(resolverEpcLocal('170000000001234', herd, index)?.id).toBe('a3');
  });

  it('resuelve aunque el lector entregue prefijos o solo la parte nacional', () => {
    const index = [{ epc: '170000000001234', animalId: 'a3' }];
    expect(resolverEpcLocal('99170000000001234', herd, index)?.id).toBe('a3');
    expect(resolverEpcLocal('000000001234', herd, index)?.id).toBe('a3');
  });

  it('cae a la chapeta escrita del hato', () => {
    expect(resolverEpcLocal('170000000009999', herd, [])?.id).toBe('a2');
  });

  it('no devuelve animales dados de baja', () => {
    const index = [{ epc: '170000000001234', animalId: 'a3' }];
    const conBaja = herd.map((a) => (a.id === 'a3' ? { ...a, isActive: false } : a));
    expect(resolverEpcLocal('170000000001234', conBaja, index)).toBeNull();
  });

  it('desconocido → null (se encola la lectura y se ofrece el alta)', () => {
    expect(resolverEpcLocal('170000000005555', herd, [])).toBeNull();
  });

  it('con pocos dígitos no adivina', () => {
    expect(resolverEpcLocal('1234', herd, [{ epc: '170000000001234', animalId: 'a3' }])).toBeNull();
  });

  it('si dos animales coinciden por la chapeta escrita, no elige ninguno', () => {
    const dobles = [vaca('x', '170000000007777'), vaca('y', '000000007777')];
    expect(resolverEpcLocal('170000000007777', dobles, [])).toBeNull();
  });
});
