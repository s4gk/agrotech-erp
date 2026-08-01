import { Injectable } from '@nestjs/common';
import { PaddocksService } from '../../../paddocks/paddocks.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, str } from './_util';

/** Herramientas de potreros/pasturas (lectura). */
@Injectable()
export class PaddocksToolGroup implements ToolGroup {
  constructor(private readonly paddocks: PaddocksService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_potreros',
        description: 'Lista los potreros de una finca con su estado (disponible, ocupado, descanso).',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const res: any = await this.paddocks.list(farm.farmId, ctx.identity.organizationId, { limit: 50 });
          const data = res?.data ?? [];
          if (!data.length) return 'No hay potreros registrados en esa finca.';
          const lines = data.map(
            (p: any) => `• ${p.name} [${p.status}]${p.hectares ? ` · ${p.hectares} ha` : ''}`,
          );
          return `Potreros:\n${capList(lines)}`;
        },
      },
      {
        name: 'resumen_potreros',
        description: 'Resumen de potreros de una finca: totales por estado, hectáreas y sobrepastoreo.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const s: any = await this.paddocks.farmSummary(farm.farmId, ctx.identity.organizationId);
          const t = s?.totals ?? {};
          const over = s?.overgrazed ?? [];
          const base = `🌱 Potreros: ${t.total ?? 0} (disp. ${t.available ?? 0}, ocup. ${t.occupied ?? 0}, descanso ${t.resting ?? 0}) · ${t.hectares ?? 0} ha`;
          if (!over.length) return base;
          const lines = over.map((o: any) => `• ${o.paddockName}: ${o.daysOver} días sobre lo planeado`);
          return `${base}\n⚠️ Sobrepastoreo:\n${capList(lines, 8)}`;
        },
      },
    ];
  }
}
