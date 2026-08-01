import { Injectable } from '@nestjs/common';
import { SaleType } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { SalesService } from '../../../sales/sales.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, isoDateOrToday, str, toNum } from './_util';

/** Roles que pueden registrar/eliminar ventas (igual que @Roles del controller). */
const SALES_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT];
const SALE_TYPES = ['MILK', 'LIVE_CATTLE', 'BREEDING_ANIMAL', 'CARCASS', 'OTHER'];

/** Herramientas de ventas (alta con confirmación, listado y rentabilidad). */
@Injectable()
export class SalesToolGroup implements ToolGroup {
  constructor(private readonly sales: SalesService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_venta',
        description:
          'Registra una venta (leche, ganado en pie, animal de cría, canal u otro). ' +
          'tipo: MILK|LIVE_CATTLE|BREEDING_ANIMAL|CARCASS|OTHER. Escritura de ALTO ' +
          'impacto: PREPARA y exige confirmación.',
        roles: SALES_ROLES,
        parameters: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: SALE_TYPES },
            cantidad: { type: 'number', description: 'Cantidad vendida (litros, cabezas, kg…).' },
            unidad: { type: 'string', description: 'Unidad, p.ej. L, cabeza, kg.' },
            precio_unitario: { type: 'number' },
            total: { type: 'number', description: 'Total (opcional; si falta se calcula cantidad×precio).' },
            chapeta: { type: 'string', description: 'Animal vendido (opcional, para ganado).' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            finca: { type: 'string' },
            notas: { type: 'string' },
          },
          required: ['tipo', 'cantidad', 'unidad', 'precio_unitario'],
        },
        handler: async (args, ctx) => {
          const tipo = String(args.tipo ?? '').toUpperCase();
          if (!SALE_TYPES.includes(tipo)) return `Tipo de venta no válido. Usa: ${SALE_TYPES.join(', ')}.`;
          const qty = toNum(args.cantidad);
          const unitPrice = toNum(args.precio_unitario);
          if (qty === null || qty <= 0) return 'La cantidad debe ser mayor que 0.';
          if (unitPrice === null || unitPrice < 0) return 'El precio unitario no es válido.';
          const total = toNum(args.total) ?? qty * unitPrice;
          const unit = str(args.unidad) ?? 'und';

          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;

          // Si dieron chapeta, intentamos ligar el animal como ítem de la venta.
          let item: { animalId: string; label: string } | null = null;
          if (str(args.chapeta)) {
            const r = await ctx.resolveAnimal(String(args.chapeta));
            if ('error' in r) return r.error;
            item = { animalId: r.id, label: r.label };
          }

          const fecha = isoDateOrToday(args.fecha);
          const notes = str(args.notas);
          const summary =
            `Venta:\n` +
            `• Tipo: ${tipo}\n` +
            `• Cantidad: ${qty} ${unit} × ${cop(unitPrice)}\n` +
            `• Total: ${cop(total)}\n` +
            (item ? `• Animal: ${item.label}\n` : '') +
            `• Fecha: ${fecha}`;

          return ctx.prepare(summary, SALES_ROLES, async (identity) => {
            const sale: any = await this.sales.create(identity.organizationId, {
              farmId: farm.farmId,
              saleType: tipo as SaleType,
              saleDate: fecha,
              quantity: qty,
              unit,
              unitPrice,
              totalAmount: total,
              notes,
              items: item
                ? [{ animalId: item.animalId, description: item.label, unitPrice, totalAmount: total }]
                : undefined,
            } as any);
            return `✅ Venta registrada por ${cop(total)} (${tipo}). Folio interno ${String(
              sale?.id ?? '',
            ).slice(0, 8)}.`;
          });
        },
      },
      {
        name: 'listar_ventas',
        description: 'Lista las ventas recientes de la organización (opcionalmente por finca).',
        parameters: {
          type: 'object',
          properties: { finca: { type: 'string' } },
        },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const res: any = await this.sales.list(ctx.identity.organizationId, { farmId, limit: 10 });
          const data = res?.data ?? [];
          if (!data.length) return 'No hay ventas registradas.';
          const lines = data.map(
            (s: any) =>
              `• ${String(s.saleDate).slice(0, 10)} ${s.saleType}: ${cop(Number(s.totalAmount))}`,
          );
          return `Ventas recientes:\n${capList(lines, 10)}`;
        },
      },
      {
        name: 'rentabilidad_ventas',
        description:
          'Resumen de rentabilidad del año en curso: ingresos, egresos, utilidad y ' +
          'margen, con desglose por tipo de venta.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const p: any = await this.sales.profitability(ctx.identity.organizationId, farmId);
          return [
            '📈 Rentabilidad (año en curso):',
            `• Ingresos: ${cop(Number(p?.ytdRevenue ?? 0))}`,
            `• Egresos: ${cop(Number(p?.ytdExpense ?? 0))}`,
            `• Utilidad: ${cop(Number(p?.ytdProfit ?? 0))}`,
            p?.profitMarginPercent != null ? `• Margen: ${Number(p.profitMarginPercent).toFixed(1)}%` : null,
            `• Ventas: ${p?.salesCount ?? 0} · Animales vendidos: ${p?.animalsSold ?? 0}`,
          ]
            .filter(Boolean)
            .join('\n');
        },
      },
    ];
  }
}
