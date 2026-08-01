import { Injectable } from '@nestjs/common';
import { BatchType, UserRole } from '@agrotech/shared';
import { BatchesService } from '../../../batches/batches.service';
import { BatchMetricsService } from '../../../batches/batch-metrics.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, str } from './_util';

const BATCH_TYPES = ['FATTENING', 'REPRODUCTIVE', 'MILKING', 'SANITARY', 'QUARANTINE'];

/** Herramientas de lotes ganaderos (grupos de animales) y sus métricas. */
@Injectable()
export class BatchesToolGroup implements ToolGroup {
  constructor(
    private readonly batches: BatchesService,
    private readonly metrics: BatchMetricsService,
  ) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_lotes',
        description: 'Lista los lotes de la organización (opcionalmente por finca o tipo).',
        parameters: {
          type: 'object',
          properties: {
            finca: { type: 'string' },
            tipo: { type: 'string', enum: BATCH_TYPES },
          },
        },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const res: any = await this.batches.list(
            ctx.identity.organizationId,
            farmId,
            str(args.tipo),
            undefined,
            1,
            50,
          );
          const data = res?.data ?? [];
          if (!data.length) return 'No hay lotes registrados.';
          const lines = data.map(
            (b: any) => `• ${b.code} (${b.batchType}) — ${b.headCount ?? b.animalCount ?? 0} animales [${b.status}]`,
          );
          return `Lotes:\n${capList(lines)}`;
        },
      },
      {
        name: 'crear_lote',
        description:
          'Crea un lote nuevo. tipo: FATTENING|REPRODUCTIVE|MILKING|SANITARY|QUARANTINE. ' +
          'Requiere un código identificador.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN],
        parameters: {
          type: 'object',
          properties: {
            codigo: { type: 'string' },
            tipo: { type: 'string', enum: BATCH_TYPES },
            nombre: { type: 'string' },
            finca: { type: 'string' },
          },
          required: ['codigo', 'tipo'],
        },
        handler: async (args, ctx) => {
          const tipo = String(args.tipo ?? '').toUpperCase();
          if (!BATCH_TYPES.includes(tipo)) return `Tipo de lote no válido. Usa: ${BATCH_TYPES.join(', ')}.`;
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const b: any = await this.batches.create(
            ctx.identity.organizationId,
            {
              farmId: farm.farmId,
              code: String(args.codigo),
              batchType: tipo as BatchType,
              name: str(args.nombre),
            } as any,
            ctx.identity.actorType === 'USER' ? ctx.identity.actorId : undefined,
          );
          return `✅ Lote ${b.code} (${b.batchType}) creado.`;
        },
      },
      {
        name: 'metricas_lote',
        description: 'Métricas de un lote por su código: cabezas, peso medio, uniformidad, GMD, etc.',
        parameters: {
          type: 'object',
          properties: { codigo: { type: 'string' } },
          required: ['codigo'],
        },
        handler: async (args, ctx) => {
          const code = str(args.codigo);
          if (!code) return 'Indica el código del lote.';
          const res: any = await this.batches.list(ctx.identity.organizationId, undefined, undefined, undefined, 1, 200);
          const match = (res?.data ?? []).find((b: any) => String(b.code).toLowerCase() === code.toLowerCase());
          if (!match) return `No encontré el lote "${code}".`;
          const m: any = await this.metrics.metrics(ctx.identity.organizationId, match.id);
          const c = m?.common ?? {};
          return [
            `📦 Lote ${m?.batch?.code ?? code} (${m?.batch?.batchType ?? ''}):`,
            `• Cabezas: ${c.headCount ?? 0}`,
            c.avgWeightKg != null ? `• Peso medio: ${Number(c.avgWeightKg).toFixed(1)} kg` : null,
            c.avgGmd != null ? `• GMD: ${Number(c.avgGmd).toFixed(3)} kg/día` : null,
            c.uniformityCv != null ? `• Uniformidad (CV): ${Number(c.uniformityCv).toFixed(1)}%` : null,
            c.withholdActive ? `• Con retiro activo: ${c.withholdActive}` : null,
          ]
            .filter(Boolean)
            .join('\n');
        },
      },
    ];
  }
}
