import { Injectable } from '@nestjs/common';
import { AnimalSex, UserRole } from '@agrotech/shared';
import { AnimalsService } from '../../../animals/animals.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, isoDateOrUndefined, str } from './_util';

/** Herramientas sobre el inventario de animales (consulta, alta, baja). */
@Injectable()
export class AnimalsToolGroup implements ToolGroup {
  constructor(private readonly animals: AnimalsService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'consultar_animal',
        description:
          'Ficha de un animal por su chapeta (oficial o particular): sexo, raza, ' +
          'estado, fechas y padres. Úsala cuando pregunten por un animal concreto.',
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string', description: 'Chapeta o nombre del animal.' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const a: any = await this.animals.findOne(r.id, ctx.identity.organizationId);
          const parts = [
            `🐄 ${a.officialTag ?? a.privateTag ?? a.name ?? r.label}`,
            `Sexo: ${a.sex}`,
            a.breed ? `Raza: ${a.breed}` : null,
            a.femaleStatus ? `Estado: ${a.femaleStatus}` : null,
            a.maleStatus ? `Estado: ${a.maleStatus}` : null,
            a.birthDate ? `Nacimiento: ${String(a.birthDate).slice(0, 10)}` : null,
          ].filter(Boolean);
          return parts.join('\n');
        },
      },
      {
        name: 'listar_animales',
        description:
          'Lista animales de una finca, con búsqueda opcional por texto (chapeta, ' +
          'nombre, raza). Útil para "¿cuántos animales hay?" o "busca la vaca Lola".',
        parameters: {
          type: 'object',
          properties: {
            finca: { type: 'string', description: 'Nombre de la finca (opcional si hay una sola).' },
            busqueda: { type: 'string', description: 'Texto a buscar (opcional).' },
          },
        },
        handler: async (args, ctx) => {
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const res: any = await this.animals.findAll(farm.farmId, ctx.identity.organizationId, {
            search: str(args.busqueda),
            limit: 25,
          } as any);
          const data = res?.data ?? [];
          if (data.length === 0) return 'No encontré animales con esos criterios.';
          const lines = data.map(
            (a: any) => `• ${a.officialTag ?? a.privateTag ?? a.name ?? a.id.slice(0, 8)} (${a.sex})`,
          );
          return `Total ${res?.meta?.total ?? data.length}:\n${capList(lines)}`;
        },
      },
      {
        name: 'registrar_animal',
        description:
          'Da de alta un animal nuevo en una finca. Requiere el sexo. Acepta chapeta, ' +
          'nombre, raza y fecha de nacimiento.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN, UserRole.WORKER],
        parameters: {
          type: 'object',
          properties: {
            sexo: { type: 'string', enum: ['MALE', 'FEMALE'], description: 'Sexo del animal.' },
            chapeta: { type: 'string', description: 'Chapeta oficial (opcional).' },
            nombre: { type: 'string' },
            raza: { type: 'string' },
            fecha_nacimiento: { type: 'string', description: 'yyyy-mm-dd (opcional).' },
            finca: { type: 'string', description: 'Finca (opcional si hay una sola).' },
          },
          required: ['sexo'],
        },
        handler: async (args, ctx) => {
          const sexo = String(args.sexo ?? '').toUpperCase();
          if (sexo !== 'MALE' && sexo !== 'FEMALE') {
            return 'Necesito el sexo del animal (macho o hembra) para registrarlo.';
          }
          const farm = await ctx.resolveFarmId(str(args.finca));
          if ('error' in farm) return farm.error;
          const created: any = await this.animals.create(farm.farmId, ctx.identity.organizationId, {
            sex: sexo === 'MALE' ? AnimalSex.MALE : AnimalSex.FEMALE,
            officialTag: str(args.chapeta),
            name: str(args.nombre),
            breed: str(args.raza),
            birthDate: isoDateOrUndefined(args.fecha_nacimiento),
          } as any);
          return `✅ Animal registrado: ${created.officialTag ?? created.name ?? created.id.slice(0, 8)} (${created.sex}).`;
        },
      },
      {
        name: 'dar_de_baja_animal',
        description:
          'Da de baja (inactiva) un animal del inventario. Acción de alto impacto: ' +
          'PREPARA y exige confirmación.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN],
        parameters: {
          type: 'object',
          properties: { chapeta: { type: 'string' } },
          required: ['chapeta'],
        },
        handler: async (args, ctx) => {
          const r = await ctx.resolveAnimal(String(args.chapeta ?? ''));
          if ('error' in r) return r.error;
          const summary = `Dar de baja al animal ${r.label}. Esta acción lo inactiva del inventario.`;
          return ctx.prepare(
            summary,
            [UserRole.OWNER, UserRole.FOREMAN, UserRole.VETERINARIAN],
            async () => {
              await this.animals.softDelete(r.id, ctx.identity.organizationId);
              return `✅ Animal ${r.label} dado de baja.`;
            },
          );
        },
      },
    ];
  }
}
