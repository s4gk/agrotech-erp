import { Injectable } from '@nestjs/common';
import { CounterpartyKind, PurchaseStatus } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { PurchasesService } from '../../../purchases/purchases.service';
import { ToolDef, ToolContext, ToolGroup } from '../tool.types';
import { capList, cop, isoDateOrToday, str, toNum } from './_util';

const COMPRAS_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT];
const STATUSES = ['DRAFT', 'CONFIRMED', 'CANCELLED'];

/** Ítem de compra ya validado y listo para el DTO. */
interface ParsedItem {
  supplyId?: string;
  description: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
}

/**
 * Herramientas de compras (factura de proveedor).
 *
 * Reparto de impacto deliberado: crear la compra NO pide confirmación porque
 * nace como BORRADOR — sin efecto en inventario ni en resultados, y editable.
 * La que sí confirma es `confirmar_compra`, que es la que mueve stock, causa el
 * egreso y abre la cuenta por pagar, todo en una transacción.
 */
@Injectable()
export class PurchasesToolGroup implements ToolGroup {
  constructor(private readonly purchases: PurchasesService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_compra',
        description:
          'Crea una factura de compra a proveedor en BORRADOR (sin efecto todavía en ' +
          'inventario ni en gastos). Cada ítem puede ligarse a un insumo por nombre ' +
          'para que al confirmar entre a inventario. Después usa "confirmar_compra".',
        roles: COMPRAS_ROLES,
        parameters: {
          type: 'object',
          properties: {
            proveedor: { type: 'string', description: 'Razón social o NIT del proveedor.' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            numero_factura: { type: 'string' },
            iva: { type: 'number', description: 'Tarifa de IVA en % (0, 5, 19…). Por defecto 0.' },
            plazo_dias: {
              type: 'number',
              description: 'Plazo de pago en días. 0 = contado. Si se omite, se usa el del proveedor.',
            },
            finca: { type: 'string' },
            notas: { type: 'string' },
            items: {
              type: 'array',
              description: 'Renglones de la factura (al menos uno).',
              items: {
                type: 'object',
                properties: {
                  descripcion: { type: 'string' },
                  cantidad: { type: 'number' },
                  precio_unitario: { type: 'number' },
                  unidad: { type: 'string' },
                  insumo: {
                    type: 'string',
                    description: 'Nombre del insumo del inventario, si el renglón es un insumo.',
                  },
                },
                required: ['descripcion', 'cantidad', 'precio_unitario'],
              },
            },
          },
          required: ['proveedor', 'items'],
        },
        handler: async (args, ctx) => {
          const parsed = await this.parseItems(args.items, ctx);
          if ('error' in parsed) return parsed.error;

          const cp = await ctx.resolveCounterparty(
            String(args.proveedor ?? ''),
            CounterpartyKind.SUPPLIER,
          );
          if ('error' in cp) return cp.error;

          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }

          const taxRate = toNum(args.iva) ?? 0;
          if (taxRate < 0 || taxRate > 100) return 'La tarifa de IVA debe estar entre 0 y 100.';
          const plazo = toNum(args.plazo_dias);

          const p: any = await this.purchases.create(ctx.identity.organizationId, {
            counterpartyId: cp.id,
            farmId,
            purchaseDate: isoDateOrToday(args.fecha),
            invoiceNumber: str(args.numero_factura),
            taxRate,
            paymentTermDays: plazo === null ? undefined : Math.round(plazo),
            notes: str(args.notas),
            items: parsed.items,
          } as any);

          return [
            `📝 Compra en BORRADOR creada a ${cp.label}:`,
            `• Factura: ${p?.invoiceNumber ?? String(p?.id ?? '').slice(0, 8)}`,
            `• Subtotal: ${cop(Number(p?.subtotal ?? 0))} + IVA ${cop(Number(p?.taxAmount ?? 0))}`,
            `• Total: ${cop(Number(p?.totalAmount ?? 0))}`,
            p?.dueDate ? `• Vence: ${String(p.dueDate).slice(0, 10)}` : '• Contado',
            'Aún NO afecta inventario ni gastos. Dime "confirmar compra" para aplicarla.',
          ].join('\n');
        },
      },
      {
        name: 'confirmar_compra',
        description:
          'Aplica una compra en borrador: entra los insumos a inventario, causa el ' +
          'egreso y abre la cuenta por pagar. Identifica la compra por su número de ' +
          'factura. Escritura de ALTO impacto: PREPARA y exige confirmación.',
        roles: COMPRAS_ROLES,
        parameters: {
          type: 'object',
          properties: {
            factura: { type: 'string', description: 'Número de factura o código corto de la compra.' },
          },
          required: ['factura'],
        },
        handler: async (args, ctx) => {
          const found = await this.findByRef(ctx, String(args.factura ?? ''), PurchaseStatus.DRAFT);
          if ('error' in found) return found.error;
          const p = found.purchase;

          const items: any[] = p.items ?? [];
          const summary =
            `Confirmar compra:\n` +
            `• Proveedor: ${p.counterparty?.legalName ?? 'sin proveedor'}\n` +
            `• Factura: ${p.invoiceNumber ?? String(p.id).slice(0, 8)}\n` +
            `• Total: ${cop(Number(p.totalAmount))} (IVA ${cop(Number(p.taxAmount))})\n` +
            `• Renglones: ${items.length}\n` +
            `Al confirmar entra a inventario, se causa el egreso y se abre la cuenta por pagar.`;

          return ctx.prepare(summary, COMPRAS_ROLES, async (identity) => {
            const r: any = await this.purchases.confirm(p.id, identity.organizationId);
            return (
              `✅ Compra ${r?.invoiceNumber ?? String(p.id).slice(0, 8)} confirmada por ` +
              `${cop(Number(r?.totalAmount ?? p.totalAmount))}. Inventario, egreso y CxP aplicados.`
            );
          });
        },
      },
      {
        name: 'anular_compra',
        description:
          'Anula una compra. Si ya estaba confirmada, revierte el inventario, el egreso ' +
          'y la cuenta por pagar. Escritura de ALTO impacto: PREPARA y exige confirmación.',
        roles: [UserRole.OWNER, UserRole.ACCOUNTANT],
        parameters: {
          type: 'object',
          properties: { factura: { type: 'string' } },
          required: ['factura'],
        },
        handler: async (args, ctx) => {
          const found = await this.findByRef(ctx, String(args.factura ?? ''));
          if ('error' in found) return found.error;
          const p = found.purchase;
          if (p.status === PurchaseStatus.CANCELLED) return 'Esa compra ya está anulada.';

          const summary =
            `Anular compra:\n` +
            `• Proveedor: ${p.counterparty?.legalName ?? 'sin proveedor'}\n` +
            `• Factura: ${p.invoiceNumber ?? String(p.id).slice(0, 8)}\n` +
            `• Total: ${cop(Number(p.totalAmount))} · Estado: ${p.status}` +
            (p.status === PurchaseStatus.CONFIRMED
              ? `\nSe revertirán inventario, egreso y cuenta por pagar.`
              : '');

          return ctx.prepare(summary, [UserRole.OWNER, UserRole.ACCOUNTANT], async (identity) => {
            await this.purchases.cancel(p.id, identity.organizationId);
            return `✅ Compra ${p.invoiceNumber ?? String(p.id).slice(0, 8)} anulada.`;
          });
        },
      },
      {
        name: 'listar_compras',
        description:
          'Lista las compras recientes. estado: DRAFT (borrador) | CONFIRMED | CANCELLED.',
        roles: COMPRAS_ROLES,
        parameters: {
          type: 'object',
          properties: {
            estado: { type: 'string', enum: STATUSES },
            proveedor: { type: 'string' },
            finca: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          let counterpartyId: string | undefined;
          if (str(args.proveedor)) {
            const cp = await ctx.resolveCounterparty(String(args.proveedor), CounterpartyKind.SUPPLIER);
            if ('error' in cp) return cp.error;
            counterpartyId = cp.id;
          }
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const estado = String(args.estado ?? '').toUpperCase();
          const res: any = await this.purchases.list(ctx.identity.organizationId, {
            status: STATUSES.includes(estado) ? (estado as PurchaseStatus) : undefined,
            counterpartyId,
            farmId,
            limit: 15,
          });
          const data: any[] = res?.data ?? [];
          if (!data.length) return 'No hay compras con esos criterios.';
          const lines = data.map(
            (p: any) =>
              `• ${String(p.purchaseDate).slice(0, 10)} ${p.invoiceNumber ?? String(p.id).slice(0, 8)} ` +
              `${p.counterparty?.legalName ?? 'sin proveedor'}: ${cop(Number(p.totalAmount))} [${p.status}]`,
          );
          return `🧾 Compras:\n${capList(lines, 15)}`;
        },
      },
      {
        name: 'resumen_compras',
        description:
          'Resumen de compras: total del año, saldo por pagar y cuántos borradores ' +
          'quedan sin confirmar.',
        roles: COMPRAS_ROLES,
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const s: any = await this.purchases.summary(ctx.identity.organizationId, farmId);
          return [
            '🧾 Compras (año en curso):',
            `• Total: ${cop(Number(s?.ytdTotal ?? 0))} en ${s?.ytdCount ?? 0} facturas`,
            `• Saldo por pagar: ${cop(Number(s?.payableBalance ?? 0))}`,
            `• Borradores sin confirmar: ${s?.draftCount ?? 0}`,
          ].join('\n');
        },
      },
    ];
  }

  /**
   * Valida y normaliza los renglones que llegan del LLM, resolviendo por nombre
   * los que apuntan a un insumo del inventario.
   */
  private async parseItems(
    raw: unknown,
    ctx: ToolContext,
  ): Promise<{ items: ParsedItem[] } | { error: string }> {
    if (!Array.isArray(raw) || raw.length === 0) {
      return { error: 'Indica al menos un renglón de la compra (descripción, cantidad y precio).' };
    }
    const items: ParsedItem[] = [];
    for (const [i, r] of raw.entries()) {
      const row = (r ?? {}) as Record<string, unknown>;
      const description = str(row.descripcion) ?? str(row.insumo);
      const quantity = toNum(row.cantidad);
      const unitPrice = toNum(row.precio_unitario);
      if (!description) return { error: `Al renglón ${i + 1} le falta la descripción.` };
      if (quantity === null || quantity <= 0) {
        return { error: `La cantidad del renglón "${description}" debe ser mayor que 0.` };
      }
      if (unitPrice === null || unitPrice < 0) {
        return { error: `El precio unitario del renglón "${description}" no es válido.` };
      }

      let supplyId: string | undefined;
      let unit = str(row.unidad);
      if (str(row.insumo)) {
        const sup = await ctx.resolveSupply(String(row.insumo));
        if ('error' in sup) return { error: sup.error };
        supplyId = sup.id;
        unit = unit ?? sup.unit;
      }
      items.push({ supplyId, description, quantity, unit, unitPrice });
    }
    return { items };
  }

  /**
   * Busca una compra por número de factura o por el código corto que mostramos
   * en los listados. El usuario nunca dicta un UUID por WhatsApp.
   */
  private async findByRef(
    ctx: ToolContext,
    ref: string,
    status?: PurchaseStatus,
  ): Promise<{ purchase: any } | { error: string }> {
    const clean = ref.trim();
    if (!clean) return { error: 'Indica el número de factura de la compra.' };

    const res: any = await this.purchases.list(ctx.identity.organizationId, {
      ...(status ? { status } : {}),
      limit: 100,
    });
    const data: any[] = res?.data ?? [];
    const needle = clean.toLowerCase();
    const matches = data.filter(
      (p: any) =>
        (p.invoiceNumber ?? '').toLowerCase() === needle ||
        String(p.id).toLowerCase().startsWith(needle),
    );

    if (matches.length === 0) {
      return {
        error: status
          ? `No encontré una compra en borrador con la factura "${clean}".`
          : `No encontré ninguna compra con la factura "${clean}".`,
      };
    }
    if (matches.length > 1) {
      return { error: `Hay varias compras con la referencia "${clean}". Dame el número exacto.` };
    }
    return { purchase: matches[0] };
  }
}
