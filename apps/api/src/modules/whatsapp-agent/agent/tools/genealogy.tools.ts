import { Injectable } from '@nestjs/common';
import { GenealogyService } from '../../../genealogy/genealogy.service';
import { ToolDef, ToolGroup } from '../tool.types';

/** Herramientas de genealogía: pedigrí y consanguinidad (Wright). */
@Injectable()
export class GenealogyToolGroup implements ToolGroup {
  constructor(private readonly genealogy: GenealogyService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'consanguinidad_animal',
        description:
          'Coeficiente de consanguinidad (Wright) de un animal por su chapeta, en %. ' +
          'Útil antes de decidir un cruce.',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const ib: any = await this.genealogy.inbreedingCoefficient(ctx.identity.organizationId, r.id);
          const pct = ib?.percent != null ? `${Number(ib.percent).toFixed(2)}%` : '—';
          return `🧬 Consanguinidad de ${r.label}: ${pct} (ancestros considerados: ${ib?.ancestorsLoaded ?? 0}${ib?.complete === false ? ', árbol incompleto' : ''}).`;
        },
      },
      {
        name: 'pedigri_animal',
        description: 'Pedigrí (árbol de ancestros) de un animal por su chapeta.',
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            generaciones: { type: 'number', description: '1-6 (por defecto 4).' },
          },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const gen = Math.min(Math.max(Number(args.generaciones) || 4, 1), 6);
          const p: any = await this.genealogy.pedigree(ctx.identity.organizationId, r.id, gen);
          const sire = p?.tree?.sire?.label ?? p?.tree?.sire?.officialTag ?? '—';
          const dam = p?.tree?.dam?.label ?? p?.tree?.dam?.officialTag ?? '—';
          const ib = p?.inbreeding?.percent != null ? `${Number(p.inbreeding.percent).toFixed(2)}%` : '—';
          return `🧬 ${r.label}\n• Padre: ${sire}\n• Madre: ${dam}\n• Consanguinidad: ${ib}`;
        },
      },
    ];
  }
}
