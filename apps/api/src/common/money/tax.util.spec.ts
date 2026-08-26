import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { applyTax } from './tax.util';

describe('applyTax', () => {
  it('aplica el 19% y recompone el total', () => {
    const r = applyTax(1_000_000, 19);
    expect(Number(r.subtotal)).toBe(1_000_000);
    expect(Number(r.taxAmount)).toBe(190_000);
    expect(Number(r.totalAmount)).toBe(1_190_000);
  });

  it('con tarifa 0 el total es la base', () => {
    const r = applyTax(543_210, 0);
    expect(Number(r.taxAmount)).toBe(0);
    expect(Number(r.totalAmount)).toBe(543_210);
  });

  it('aplica el 5%', () => {
    const r = applyTax(2_000_000, 5);
    expect(Number(r.taxAmount)).toBe(100_000);
  });

  it('redondea a la mitad hacia arriba, no hacia el par', () => {
    // 1.005 → 1.01 con HALF_UP (con HALF_EVEN daría 1.00)
    const r = applyTax(10.05, 10);
    expect(r.taxAmount.toFixed(2)).toBe('1.01');
  });

  it('subtotal + iva cuadra exactamente con el total en importes con centavos', () => {
    for (const base of [333.33, 1234.56, 99.99, 7.77, 1_000_000.01]) {
      const r = applyTax(base, 19);
      expect(r.subtotal.plus(r.taxAmount).toFixed(2)).toBe(r.totalAmount.toFixed(2));
    }
  });

  it('no pierde precisión con Decimal en importes grandes', () => {
    const r = applyTax(new Prisma.Decimal('87654321.99'), 19);
    expect(r.taxAmount.toFixed(2)).toBe('16654321.18');
    expect(r.totalAmount.toFixed(2)).toBe('104308643.17');
  });

  it('rechaza tarifas fuera de rango', () => {
    expect(() => applyTax(100, -1)).toThrow(BadRequestException);
    expect(() => applyTax(100, 101)).toThrow(BadRequestException);
  });

  it('rechaza una base negativa', () => {
    expect(() => applyTax(-1, 19)).toThrow(BadRequestException);
  });

  it('acepta una tarifa fuera del catálogo pero legal en rango', () => {
    // Si mañana la tarifa cambia, el código no debe ser el que bloquee.
    expect(Number(applyTax(1000, 8).taxAmount)).toBe(80);
  });
});
