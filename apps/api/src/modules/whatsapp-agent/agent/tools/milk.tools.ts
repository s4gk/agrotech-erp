import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { MilkService } from '../../../milk/milk.service';
import { LactationService } from '../../../milk/lactation.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { isoDateOrToday, str } from './_util';

const MILK_WRITE_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.WORKER];

/** Herramientas de producción lechera y lactancias. */
@Injectable()
export class MilkToolGroup implements ToolGroup {
  constructor(
    private readonly milk: MilkService,
    private readonly lactation: LactationService,
  ) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'produccion_leche_finca',
        description:
          'Producción de leche de una finca por período (daily|monthly|annual). Útil ' +
          'para "¿cuántos litros se produjeron este mes?".',
        parameters: {
          type: 'object',
          properties: {
            finca: { type: 'string' },
            periodo: { type: 'string', enum: ['daily', 'monthly', 'annual'] },
          },
        },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const period = (str(args.periodo) ?? 'monthly') as 'daily' | 'monthly' | 'annual';
          const rows: any[] = await this.milk.getFarmProduction(
            ctx.identity.organizationId,
            farm.farmId,
            period,
          );
          if (!rows?.length) return 'No hay registros de producción para esa finca.';
          const recent = rows.slice(-6);
          const lines = recent.map((r: any) => {
            const label = r.period ?? r.date ?? r.month ?? '';
            const liters = r.totalLiters ?? r.liters ?? r.total ?? 0;
            return `• ${label}: ${Number(liters).toLocaleString('es-CO')} L`;
          });
          return `🥛 Producción (${period}):\n${lines.join('\n')}`;
        },
      },
      {
        name: 'estado_lactancias',
        description:
          'Resumen de lactancias de una finca: vacas en ordeño, secas y días en leche ' +
          '(DIM) promedio.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const s: any = await this.milk.getLactationStatus(ctx.identity.organizationId, farm.farmId);
          return `🥛 En ordeño: ${s?.lactating ?? 0} · Secas: ${s?.dry ?? 0} · DIM prom.: ${
            s?.avgDim != null ? Number(s.avgDim).toFixed(0) : '—'
          }`;
        },
      },
      {
        name: 'historial_leche_animal',
        description: 'Producción diaria y lactancias de una vaca concreta.',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const h: any = await this.milk.getAnimalHistory(ctx.identity.organizationId, r.id);
          const lactations = h?.lactations?.length ?? 0;
          const daily = h?.daily?.length ?? 0;
          return `🥛 ${r.label}: ${lactations} lactancia(s), ${daily} día(s) con registro de producción.`;
        },
      },
      {
        name: 'abrir_lactancia',
        description:
          'Abre una lactancia para una vaca a partir de su fecha de parto. Escritura ' +
          'de bajo impacto.',
        roles: MILK_WRITE_ROLES,
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            fecha_parto: { type: 'string', description: 'yyyy-mm-dd.' },
          },
          required: ['chapeta', 'fecha_parto'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          await this.lactation.open(
            ctx.identity.organizationId,
            { animalId: r.id, calvingDate: isoDateOrToday(args.fecha_parto) } as any,
            ctx.identity.actorType === 'USER' ? ctx.identity.actorId : undefined,
          );
          return `✅ Lactancia abierta para ${r.label}.`;
        },
      },
      {
        name: 'secar_vaca',
        description: 'Cierra (seca) la lactancia activa de una vaca. Escritura de bajo impacto.',
        roles: MILK_WRITE_ROLES,
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            fecha_secado: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
          },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          await this.lactation.dryOff(
            ctx.identity.organizationId,
            r.id,
            isoDateOrToday(args.fecha_secado),
            ctx.identity.actorType === 'USER' ? ctx.identity.actorId : undefined,
          );
          return `✅ ${r.label} marcada como seca.`;
        },
      },
    ];
  }
}
