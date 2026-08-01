import { Injectable } from '@nestjs/common';
import { AnalyticsService } from '../../../analytics/analytics.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, str } from './_util';

/** Herramientas de indicadores y tableros (BI). */
@Injectable()
export class AnalyticsToolGroup implements ToolGroup {
  constructor(private readonly analytics: AnalyticsService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'indicadores_finca',
        description:
          'KPIs de una finca: inventario (totales, hembras, machos, preñadas, en ordeño), ' +
          'GMD, partos del año e indicadores financieros YTD.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const k: any = await this.analytics.computeFarmKpis(ctx.identity.organizationId, farm.farmId);
          return [
            '📊 Indicadores de la finca:',
            `• Animales: ${k?.totalAnimals ?? 0} (♀ ${k?.females ?? 0} / ♂ ${k?.males ?? 0})`,
            `• Preñadas: ${k?.pregnant ?? 0} · En ordeño: ${k?.lactating ?? 0}`,
            `• Crías en el año: ${k?.calvesYtd ?? 0}`,
            k?.avgDailyGainKg != null ? `• GMD: ${Number(k.avgDailyGainKg).toFixed(3)} kg/día` : null,
            `• Neto YTD: ${cop(Number(k?.netYtd ?? 0))} (ingresos ${cop(Number(k?.incomeYtd ?? 0))})`,
          ]
            .filter(Boolean)
            .join('\n');
        },
      },
      {
        name: 'tablero_ejecutivo',
        description:
          'Tablero ejecutivo consolidado de toda la organización (o de una finca): ' +
          'totales y KPIs por finca.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const d: any = await this.analytics.executiveDashboard(ctx.identity.organizationId, farmId);
          const t = d?.totals ?? {};
          return [
            '🏢 Tablero ejecutivo:',
            `• Animales: ${t.totalAnimals ?? 0}`,
            `• Preñez: ${t.pregnancyRate != null ? Number(t.pregnancyRate).toFixed(1) + '%' : '—'}`,
            `• Neto YTD: ${cop(Number(t.netYtd ?? 0))}`,
            `• Ventas de leche YTD: ${cop(Number(t.milkSalesYtd ?? 0))}`,
            `• Fincas: ${d?.farms?.length ?? 0}`,
          ].join('\n');
        },
      },
      {
        name: 'comparar_fincas',
        description: 'Compara las fincas de la organización por carga animal, preñez, GMD y neto.',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const rows: any[] = await this.analytics.farmComparison(ctx.identity.organizationId);
          if (!rows?.length) return 'No hay fincas para comparar.';
          const lines = rows.map(
            (f: any) =>
              `• ${f.name}: ${f.totalAnimals ?? 0} animales · preñez ${
                f.pregnancyRate != null ? Number(f.pregnancyRate).toFixed(0) + '%' : '—'
              } · neto ${cop(Number(f.netYtd ?? 0))}`,
          );
          return `Comparativo de fincas:\n${capList(lines)}`;
        },
      },
    ];
  }
}
