import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { ComplianceService } from '../../../compliance/compliance.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrUndefined, str } from './_util';

const COMPLIANCE_ROLES = [
  UserRole.OWNER,
  UserRole.FOREMAN,
  UserRole.VETERINARIAN,
  UserRole.ACCOUNTANT,
];

/**
 * Herramientas de cumplimiento ICA/SINIGÁN. Los reportes del módulo devuelven
 * además un CSV listo para descargar: por WhatsApp no tiene sentido volcarlo, así
 * que aquí se resume el contenido y se remite a la web para el archivo.
 */
@Injectable()
export class ComplianceToolGroup implements ToolGroup {
  constructor(private readonly compliance: ComplianceService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'inventario_sinigan',
        description:
          'Cuántos animales quedarían en el inventario SINIGÁN a una fecha de corte y ' +
          'con qué datos del predio. El archivo CSV se descarga desde la web.',
        roles: COMPLIANCE_ROLES,
        parameters: {
          type: 'object',
          properties: {
            fecha_corte: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            finca: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const r: any = await this.compliance.sinigan(ctx.identity.organizationId, {
            cutoffDate: isoDateOrUndefined(args.fecha_corte),
            farmId,
          });
          const rows: any[] = r?.rows ?? [];
          const sinChapeta = rows.filter((x: any) => !x.chapeta_oficial).length;
          return [
            `🐄 Inventario SINIGÁN al ${r?.meta?.cutoffDate}:`,
            `• Predio: ${r?.meta?.organization ?? '—'} (NIT ${r?.meta?.nit ?? '—'})`,
            `• Animales: ${r?.meta?.totalAnimals ?? 0}`,
            sinChapeta
              ? `⚠️ ${sinChapeta} sin chapeta oficial: el ICA los rechaza, hay que completarlos.`
              : '• Todos tienen chapeta oficial.',
            'El CSV se descarga desde el módulo de cumplimiento en la web.',
          ].join('\n');
        },
      },
      {
        name: 'reporte_vacunacion_ica',
        description:
          'Registros de vacunación para el reporte ICA (aftosa, brucelosis…) en un ' +
          'periodo, con el conteo por vacuna. El CSV se descarga desde la web.',
        roles: COMPLIANCE_ROLES,
        parameters: {
          type: 'object',
          properties: {
            vacuna: { type: 'string', description: 'Filtra por nombre de vacuna (opcional).' },
            desde: { type: 'string', description: 'yyyy-mm-dd' },
            hasta: { type: 'string', description: 'yyyy-mm-dd' },
            finca: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const r: any = await this.compliance.vaccinationReport(ctx.identity.organizationId, {
            vaccine: str(args.vacuna),
            from: isoDateOrUndefined(args.desde),
            to: isoDateOrUndefined(args.hasta),
            farmId,
          });
          const rows: any[] = r?.rows ?? [];
          if (!rows.length) return 'No hay registros de vacunación con esos criterios.';

          const porVacuna = new Map<string, number>();
          for (const x of rows) {
            const k = x.vacuna || '(sin nombre)';
            porVacuna.set(k, (porVacuna.get(k) ?? 0) + 1);
          }
          const lines = [...porVacuna.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([v, n]) => `• ${v}: ${n} animales`);
          return [
            `💉 Vacunaciones (${r?.meta?.from ?? 'inicio'} → ${r?.meta?.to ?? 'hoy'}): ${rows.length} registros`,
            capList(lines, 10),
            'El CSV para el ICA se descarga desde el módulo de cumplimiento en la web.',
          ].join('\n');
        },
      },
      {
        name: 'listar_guias_movilizacion',
        description:
          'Guías de movilización (GSMI) emitidas: número, fecha, destino y cabezas.',
        roles: COMPLIANCE_ROLES,
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const res: any = await this.compliance.listMovementGuides(
            ctx.identity.organizationId,
            farmId,
            { limit: 15 },
          );
          const data: any[] = res?.data ?? [];
          if (!data.length) return 'No hay guías de movilización emitidas.';
          const lines = data.map(
            (g: any) =>
              `• ${g.guideNumber} (${String(g.guideDate).slice(0, 10)}) → ${g.destinationName}: ` +
              `${g.headCount} cabezas`,
          );
          return `🚚 Guías de movilización:\n${capList(lines, 15)}`;
        },
      },
    ];
  }
}
