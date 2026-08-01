import { Injectable } from '@nestjs/common';
import { SupplyCategory } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { SuppliesService } from '../../../supplies/supplies.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, str, toNum } from './_util';

const CATEGORIES = ['MEDICATION', 'FEED', 'MINERAL_SALT', 'FERTILIZER', 'SEED', 'CONSUMABLE', 'OTHER'];

/** Herramientas de insumos e inventario de bodega. */
@Injectable()
export class SuppliesToolGroup implements ToolGroup {
  constructor(private readonly supplies: SuppliesService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_insumos',
        description:
          'Lista insumos (medicamentos, alimento, sales, etc.). Permite filtrar por ' +
          'categoría o sólo los de bajo stock.',
        parameters: {
          type: 'object',
          properties: {
            categoria: { type: 'string', enum: CATEGORIES },
            bajo_stock: { type: 'boolean' },
          },
        },
        handler: async (args, ctx) => {
          const res: any = await this.supplies.list(ctx.identity.organizationId, {
            category: str(args.categoria),
            lowStock: args.bajo_stock === true ? true : undefined,
            limit: 30,
          });
          const data = res?.data ?? [];
          if (!data.length) return 'No hay insumos con esos criterios.';
          const lines = data.map(
            (s: any) => `• ${s.name}: ${s.currentStock ?? 0} ${s.unit ?? ''}${s.minStock != null && Number(s.currentStock) <= Number(s.minStock) ? ' ⚠️bajo' : ''}`,
          );
          return `Insumos:\n${capList(lines)}`;
        },
      },
      {
        name: 'resumen_insumos',
        description: 'Resumen de bodega: total de insumos, bajo stock, por vencer y valor total.',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const s: any = await this.supplies.summary(ctx.identity.organizationId);
          return [
            `📦 Insumos: ${s?.totalSupplies ?? 0}`,
            `• Bajo stock: ${s?.lowStockCount ?? 0}`,
            `• Por vencer: ${s?.expiringSoonCount ?? 0}`,
            `• Valor total: ${cop(Number(s?.totalValue ?? 0))}`,
          ].join('\n');
        },
      },
      {
        name: 'crear_insumo',
        description:
          'Da de alta un insumo nuevo. categoria: MEDICATION|FEED|MINERAL_SALT|FERTILIZER|SEED|CONSUMABLE|OTHER.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.ACCOUNTANT],
        parameters: {
          type: 'object',
          properties: {
            nombre: { type: 'string' },
            categoria: { type: 'string', enum: CATEGORIES },
            unidad: { type: 'string', description: 'Unidad de medida, p.ej. kg, L, dosis.' },
            stock_inicial: { type: 'number' },
            stock_minimo: { type: 'number' },
            precio_unitario: { type: 'number' },
          },
          required: ['nombre'],
        },
        handler: async (args, ctx) => {
          const nombre = str(args.nombre);
          if (!nombre) return 'Indica el nombre del insumo.';
          const cat = str(args.categoria);
          const s: any = await this.supplies.create(ctx.identity.organizationId, {
            name: nombre,
            category: cat ? (cat as SupplyCategory) : undefined,
            unit: str(args.unidad),
            currentStock: toNum(args.stock_inicial) ?? undefined,
            minStock: toNum(args.stock_minimo) ?? undefined,
            unitPrice: toNum(args.precio_unitario) ?? undefined,
          } as any);
          return `✅ Insumo "${s.name}" creado.`;
        },
      },
    ];
  }
}
