import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { WorkforceService } from '../../../workforce/workforce.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrUndefined, str } from './_util';

/** Herramientas de personal: trabajadores y tareas. */
@Injectable()
export class WorkforceToolGroup implements ToolGroup {
  constructor(private readonly workforce: WorkforceService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_trabajadores',
        description: 'Lista los trabajadores de campo de la organización (opcionalmente por finca).',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT, UserRole.VETERINARIAN],
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const res: any = await this.workforce.listWorkers(ctx.identity.organizationId, farmId, {
            limit: 50,
          });
          const data = Array.isArray(res) ? res : res?.data ?? [];
          if (!data.length) return 'No hay trabajadores registrados.';
          const lines = data.map((w: any) => `• ${w.fullName}${w.role ? ` — ${w.role}` : ''}`);
          return `Trabajadores:\n${capList(lines)}`;
        },
      },
      {
        name: 'listar_tareas',
        description: 'Lista las tareas de una finca agrupadas por estado (pendiente, en curso, hechas).',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const board: any = await this.workforce.listTasks(farm.farmId, ctx.identity.organizationId);
          const pend = board?.PENDING?.length ?? 0;
          const prog = board?.IN_PROGRESS?.length ?? 0;
          const done = board?.DONE?.length ?? 0;
          const lines = [...(board?.PENDING ?? []), ...(board?.IN_PROGRESS ?? [])]
            .slice(0, 15)
            .map((t: any) => `• [${t.status}] ${t.title}`);
          return `📋 Tareas — pendientes ${pend}, en curso ${prog}, hechas ${done}\n${capList(lines, 15)}`;
        },
      },
      {
        name: 'crear_tarea',
        description: 'Crea una tarea en el tablero de una finca. prioridad: LOW|MEDIUM|HIGH.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN],
        parameters: {
          type: 'object',
          properties: {
            titulo: { type: 'string' },
            descripcion: { type: 'string' },
            prioridad: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
            fecha_limite: { type: 'string', description: 'yyyy-mm-dd (opcional).' },
            finca: { type: 'string' },
          },
          required: ['titulo'],
        },
        handler: async (args, ctx) => {
          const titulo = str(args.titulo);
          if (!titulo) return 'Indica el título de la tarea.';
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const t: any = await this.workforce.createTask(farm.farmId, ctx.identity.organizationId, {
            title: titulo,
            description: str(args.descripcion),
            priority: str(args.prioridad) as any,
            dueDate: isoDateOrUndefined(args.fecha_limite),
          } as any);
          return `✅ Tarea creada: "${t.title}".`;
        },
      },
    ];
  }
}
