import { Injectable } from '@nestjs/common';
import { CounterpartyKind } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { CounterpartiesService } from '../../../counterparties/counterparties.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, str } from './_util';

const KINDS = ['CLIENT', 'SUPPLIER', 'BOTH'];

/** Herramientas de contrapartes: clientes y proveedores. */
@Injectable()
export class CounterpartiesToolGroup implements ToolGroup {
  constructor(private readonly counterparties: CounterpartiesService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'listar_contrapartes',
        description: 'Lista clientes y proveedores. Permite filtrar por tipo (CLIENT|SUPPLIER|BOTH) o buscar por nombre.',
        parameters: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: KINDS },
            busqueda: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          const res: any = await this.counterparties.list(ctx.identity.organizationId, {
            kind: str(args.tipo) as any,
            search: str(args.busqueda),
            limit: 25,
          });
          const data = res?.data ?? [];
          if (!data.length) return 'No hay contrapartes con esos criterios.';
          const lines = data.map((c: any) => `• ${c.legalName ?? c.tradeName} (${c.kind})`);
          return `Contrapartes:\n${capList(lines)}`;
        },
      },
      {
        name: 'crear_contraparte',
        description: 'Da de alta un cliente o proveedor. tipo: CLIENT|SUPPLIER|BOTH.',
        roles: [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT],
        parameters: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: KINDS },
            razon_social: { type: 'string' },
            telefono: { type: 'string' },
            ciudad: { type: 'string' },
            documento: { type: 'string', description: 'NIT/identificación tributaria.' },
          },
          required: ['tipo', 'razon_social'],
        },
        handler: async (args, ctx) => {
          const tipo = String(args.tipo ?? '').toUpperCase();
          if (!KINDS.includes(tipo)) return `Tipo no válido. Usa: ${KINDS.join(', ')}.`;
          const legalName = str(args.razon_social);
          if (!legalName) return 'Indica la razón social de la contraparte.';
          const c: any = await this.counterparties.create(ctx.identity.organizationId, {
            kind: tipo as CounterpartyKind,
            legalName,
            phone: str(args.telefono),
            city: str(args.ciudad),
            taxId: str(args.documento),
          } as any);
          return `✅ Contraparte "${c.legalName}" (${c.kind}) creada.`;
        },
      },
    ];
  }
}
