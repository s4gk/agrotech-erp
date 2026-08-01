import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { ReproductionService } from '../../../reproduction/reproduction.service';
import { ReproductiveEventType } from '../../../reproduction/dto/create-reproductive-event.dto';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrToday, str } from './_util';

const EVENT_TYPES = ['HEAT', 'INSEMINATION', 'NATURAL_MATING', 'PREGNANCY_DIAGNOSIS', 'BIRTH', 'DRYING'];

/** Herramientas de reproducción: celo, IA, monta, diagnóstico, parto, secado. */
@Injectable()
export class ReproductionToolGroup implements ToolGroup {
  constructor(private readonly repro: ReproductionService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_evento_reproductivo',
        description:
          'Registra un evento reproductivo de un animal. tipo_evento: HEAT (celo), ' +
          'INSEMINATION (IA), NATURAL_MATING (monta), PREGNANCY_DIAGNOSIS (palpación), ' +
          'BIRTH (parto), DRYING (secado). Escritura de bajo impacto.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.WORKER],
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            tipo_evento: { type: 'string', enum: EVENT_TYPES },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            toro_referencia: { type: 'string', description: 'Padre/semen (para IA o monta).' },
            tecnico: { type: 'string' },
            preñez_confirmada: { type: 'boolean', description: 'Para PREGNANCY_DIAGNOSIS.' },
            notas: { type: 'string' },
          },
          required: ['chapeta', 'tipo_evento'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const tipo = String(args.tipo_evento ?? '').toUpperCase();
          if (!EVENT_TYPES.includes(tipo)) {
            return `Tipo de evento no válido. Usa uno de: ${EVENT_TYPES.join(', ')}.`;
          }
          await this.repro.registerEvent(ctx.identity.organizationId, {
            animalId: r.id,
            eventType: tipo as ReproductiveEventType,
            eventDate: isoDateOrToday(args.fecha),
            sireReference: str(args.toro_referencia),
            technician: str(args.tecnico),
            pregnancyConfirmed:
              typeof args['preñez_confirmada'] === 'boolean'
                ? (args['preñez_confirmada'] as boolean)
                : undefined,
            notes: str(args.notas),
          } as any);
          return `✅ Evento ${tipo} registrado en ${r.label}.`;
        },
      },
      {
        name: 'historial_reproductivo',
        description: 'Historial reproductivo de un animal (celos, IA, partos, etc.).',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const res: any = await this.repro.getReproductiveHistory(r.id, ctx.identity.organizationId, {
            limit: 12,
          });
          const data = res?.data ?? [];
          if (!data.length) return `${r.label} no tiene eventos reproductivos.`;
          const lines = data.map((e: any) => `• ${String(e.eventDate).slice(0, 10)}: ${e.eventType}`);
          return `Reproducción de ${r.label}:\n${capList(lines, 12)}`;
        },
      },
      {
        name: 'kpis_reproductivos',
        description:
          'Indicadores reproductivos de una finca: IEP, días abiertos, tasa de preñez ' +
          'a primer servicio y eficiencia reproductiva.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const k: any = await this.repro.getReproductiveKpis(farm.farmId, ctx.identity.organizationId);
          return [
            '📊 KPIs reproductivos:',
            `• IEP: ${fmt(k?.iepDays)} días`,
            `• Días abiertos: ${fmt(k?.openDays)}`,
            `• Preñez 1er servicio: ${fmt(k?.pregnancyRateFirstService)}%`,
            `• Eficiencia: ${fmt(k?.reproductiveEfficiency)}%`,
            `• Animales analizados: ${k?.animalsAnalyzed ?? 0}`,
          ].join('\n');
        },
      },
    ];
  }
}

function fmt(v: unknown): string {
  return v == null ? '—' : typeof v === 'number' ? v.toFixed(1) : String(v);
}
