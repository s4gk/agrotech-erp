import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { WeightsService } from '../../../weights/weights.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrToday, str, toNum } from './_util';

/** Herramientas de pesajes y ganancia media diaria (GMD). */
@Injectable()
export class WeightsToolGroup implements ToolGroup {
  constructor(private readonly weights: WeightsService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_pesaje',
        description:
          'Registra el peso de un animal (kg) y calcula la GMD respecto al pesaje ' +
          'anterior. Escritura de bajo impacto: se ejecuta directo.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.WORKER],
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            peso_kg: { type: 'number' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, por defecto hoy).' },
            condicion_corporal: { type: 'number', description: 'Escala 1-5 (opcional).' },
            notas: { type: 'string' },
          },
          required: ['chapeta', 'peso_kg'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const peso = toNum(args.peso_kg);
          if (peso === null || peso <= 0) return 'El peso debe ser un número mayor que 0 (en kg).';
          const result: any = await this.weights.registerWeight(ctx.identity.organizationId, {
            animalId: r.id,
            weightKg: peso,
            weightDate: isoDateOrToday(args.fecha),
            bodyConditionScore: toNum(args.condicion_corporal) ?? undefined,
            notes: str(args.notas) ?? `Vía WhatsApp por ${ctx.identity.displayName}`,
          } as any);
          const gmd = result?.gmd != null ? ` GMD ${Number(result.gmd).toFixed(3)} kg/día.` : '';
          return `✅ Pesaje registrado: ${r.label} → ${peso} kg.${gmd}`;
        },
      },
      {
        name: 'historial_pesajes',
        description: 'Histórico de pesajes de un animal (peso, fecha y GMD).',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const res: any = await this.weights.getWeightHistory(r.id, ctx.identity.organizationId, {
            limit: 10,
          });
          const data = res?.data ?? [];
          if (data.length === 0) return `${r.label} no tiene pesajes registrados.`;
          const lines = data.map(
            (w: any) =>
              `• ${String(w.date).slice(0, 10)}: ${w.weightKg} kg` +
              (w.gmd != null ? ` (GMD ${Number(w.gmd).toFixed(3)})` : ''),
          );
          return `Pesajes de ${r.label}:\n${capList(lines, 10)}`;
        },
      },
      {
        name: 'resumen_gmd_finca',
        description: 'GMD promedio del hato de una finca y número de animales considerados.',
        parameters: {
          type: 'object',
          properties: { finca: { type: 'string' } },
        },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const s: any = await this.weights.getHerdGmdSummary(farm.farmId, ctx.identity.organizationId);
          if (s?.averageGmd == null) return 'Aún no hay datos suficientes para calcular la GMD del hato.';
          return `GMD promedio del hato: ${Number(s.averageGmd).toFixed(3)} kg/día (sobre ${s.count} animales).`;
        },
      },
    ];
  }
}
