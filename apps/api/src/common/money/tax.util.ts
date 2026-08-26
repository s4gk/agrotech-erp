import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';

/** Tarifas de IVA vigentes en Colombia. */
export const TAX_RATES = [0, 5, 19] as const;

export interface TaxedTotals {
  subtotal: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
}

/**
 * Aplica IVA a una base gravable.
 *
 * El monto del impuesto NUNCA se recibe del cliente: se deriva aquí, para que
 * venta y compra redondeen igual y para que la declaración se pueda reconstruir
 * desde la tarifa. Se redondea a 2 decimales con ROUND_HALF_UP, que es el
 * criterio de la DIAN; el total se recompone sumando, de modo que
 * subtotal + iva == total siempre cuadre a la unidad.
 *
 * La tarifa se valida en rango pero NO se restringe al catálogo: una tarifa
 * legal puede cambiar, y bloquear un valor legítimo por estar desactualizado
 * el código es peor que aceptarlo.
 */
export function applyTax(
  subtotal: Prisma.Decimal | number,
  ratePercent: Prisma.Decimal | number = 0,
): TaxedTotals {
  const base = new Prisma.Decimal(subtotal);
  const rate = new Prisma.Decimal(ratePercent);

  if (rate.lessThan(0) || rate.greaterThan(100)) {
    throw new BadRequestException('La tarifa de impuesto debe estar entre 0 y 100');
  }
  if (base.lessThan(0)) {
    throw new BadRequestException('La base gravable no puede ser negativa');
  }

  const taxAmount = base
    .times(rate)
    .dividedBy(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    subtotal: base.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    taxRate: rate,
    taxAmount,
    totalAmount: base.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).plus(taxAmount),
  };
}
