import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { HealthService } from '../../../health/health.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrToday, str, toNum } from './_util';

const VET_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.WORKER];

/** Herramientas de sanidad: vacunas, tratamientos y períodos de retiro. */
@Injectable()
export class HealthToolGroup implements ToolGroup {
  constructor(private readonly health: HealthService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_vacunacion',
        description:
          'Registra la aplicación de una vacuna a un animal (vía, dosis y, si aplica, ' +
          'días de retiro de leche/carne). Escritura de bajo impacto.',
        roles: VET_ROLES,
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            vacuna: { type: 'string' },
            dosis_ml: { type: 'number' },
            via: { type: 'string', description: 'Vía de aplicación, p.ej. SUBCUTANEA, IM.' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            dias_retiro_leche: { type: 'number' },
            dias_retiro_carne: { type: 'number' },
            veterinario: { type: 'string' },
          },
          required: ['chapeta', 'vacuna', 'dosis_ml', 'via'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const dose = toNum(args.dosis_ml);
          if (dose === null || dose <= 0) return 'Indica la dosis en ml (mayor que 0).';
          await this.health.registerVaccination(ctx.identity.organizationId, {
            animalIds: [r.id],
            vaccine: String(args.vacuna),
            doseMl: dose,
            route: String(args.via),
            applicationDate: isoDateOrToday(args.fecha),
            milkWithholdDays: toNum(args.dias_retiro_leche) ?? undefined,
            meatWithholdDays: toNum(args.dias_retiro_carne) ?? undefined,
            veterinarian: str(args.veterinario),
          } as any);
          return `✅ Vacuna "${args.vacuna}" registrada en ${r.label}.`;
        },
      },
      {
        name: 'registrar_tratamiento',
        description:
          'Registra un tratamiento clínico (diagnóstico, medicamento, dosis, vía y ' +
          'duración) de un animal. Escritura de bajo impacto.',
        roles: VET_ROLES,
        parameters: {
          type: 'object',
          properties: {
            chapeta: { type: 'string' },
            diagnostico: { type: 'string' },
            medicamento: { type: 'string' },
            dosis_ml: { type: 'number' },
            via: { type: 'string' },
            duracion_dias: { type: 'number' },
            fecha_inicio: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            dias_retiro_leche: { type: 'number' },
            dias_retiro_carne: { type: 'number' },
            veterinario: { type: 'string' },
          },
          required: ['chapeta', 'diagnostico', 'medicamento', 'dosis_ml', 'via', 'duracion_dias'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const dose = toNum(args.dosis_ml);
          const days = toNum(args.duracion_dias);
          if (dose === null || dose <= 0) return 'Indica la dosis en ml (mayor que 0).';
          if (days === null || days <= 0) return 'Indica la duración del tratamiento en días.';
          await this.health.registerTreatment(ctx.identity.organizationId, {
            animalId: r.id,
            diagnosis: String(args.diagnostico),
            medication: String(args.medicamento),
            doseMl: dose,
            route: String(args.via),
            durationDays: days,
            startDate: isoDateOrToday(args.fecha_inicio),
            milkWithholdDays: toNum(args.dias_retiro_leche) ?? undefined,
            meatWithholdDays: toNum(args.dias_retiro_carne) ?? undefined,
            veterinarian: str(args.veterinario),
          } as any);
          return `✅ Tratamiento registrado en ${r.label}: ${args.medicamento} (${days} días).`;
        },
      },
      {
        name: 'historial_salud',
        description: 'Historial sanitario (vacunas y tratamientos) de un animal.',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const events: any[] = await this.health.getHealthHistory(r.id, ctx.identity.organizationId);
          if (!events?.length) return `${r.label} no tiene eventos sanitarios registrados.`;
          const lines = events.map(
            (e: any) => `• ${String(e.eventDate).slice(0, 10)}: ${e.eventType}`,
          );
          return `Salud de ${r.label}:\n${capList(lines, 12)}`;
        },
      },
      {
        name: 'alertas_retiro',
        description:
          'Lista animales con período de retiro de leche o carne ACTIVO (no se puede ' +
          'vender su leche/carne hasta la fecha indicada).',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const rows: any[] = await this.health.getActiveWithholds(ctx.identity.organizationId);
          if (!rows?.length) return '✅ No hay animales con retiro activo.';
          const lines = rows.map((a: any) => {
            const tag = a.officialTag ?? a.privateTag ?? a.name ?? a.id?.slice(0, 8);
            const milk = a.milkWithholdUntil ? ` leche→${String(a.milkWithholdUntil).slice(0, 10)}` : '';
            const meat = a.meatWithholdUntil ? ` carne→${String(a.meatWithholdUntil).slice(0, 10)}` : '';
            return `• ${tag}:${milk}${meat}`;
          });
          return `⚠️ Retiros activos (${rows.length}):\n${capList(lines)}`;
        },
      },
    ];
  }
}
