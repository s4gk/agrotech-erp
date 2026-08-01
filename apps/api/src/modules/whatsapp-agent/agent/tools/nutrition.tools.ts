import { Injectable } from '@nestjs/common';
import { NutritionService } from '../../../nutrition/nutrition.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, str } from './_util';

/** Herramientas de nutrición: ingredientes y balanceo de raciones. */
@Injectable()
export class NutritionToolGroup implements ToolGroup {
  constructor(private readonly nutrition: NutritionService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_ingredientes',
        description: 'Lista los ingredientes/alimentos disponibles con su costo por kg.',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const res: any = await this.nutrition.listIngredients(ctx.identity.organizationId, undefined, 1, 40);
          const data = res?.data ?? [];
          if (!data.length) return 'No hay ingredientes registrados.';
          const lines = data.map(
            (i: any) => `• ${i.name}: ${cop(Number(i.costPerKg ?? 0))}/kg (PC ${i.crudeProteinPct ?? '—'}%, TND ${i.tdnPct ?? '—'}%)`,
          );
          return `Ingredientes:\n${capList(lines)}`;
        },
      },
      {
        name: 'balancear_racion',
        description:
          'Calcula/balancea una ración al menor costo para una categoría animal ' +
          '(p.ej. "vaca lechera", "ceba"). Devuelve la mezcla y el costo.',
        parameters: {
          type: 'object',
          properties: {
            categoria: { type: 'string', description: 'Categoría animal o requerimiento preestablecido.' },
          },
        },
        handler: async (args, ctx) => {
          const res: any = await this.nutrition.balance(ctx.identity.organizationId, {
            category: str(args.categoria),
          } as any);
          if (!res) return 'No pude balancear la ración con los datos disponibles.';
          const mix: any[] = res?.mix ?? res?.ingredients ?? [];
          const cost = res?.costPerKg ?? res?.totalCost ?? res?.cost;
          const lines = mix
            .slice(0, 12)
            .map((m: any) => `• ${m.name ?? m.ingredient ?? '?'}: ${m.pct ?? m.inclusionPct ?? m.kg ?? ''}`);
          const head = cost != null ? `🌾 Ración (costo ${cop(Number(cost))}):` : '🌾 Ración:';
          return lines.length ? `${head}\n${lines.join('\n')}` : `${head}\n(sin detalle de mezcla)`;
        },
      },
    ];
  }
}
