import { Injectable } from '@nestjs/common';
import {
  CounterpartyKind,
  PaymentDirection,
  PaymentMethodKind,
} from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { ReceivablesService } from '../../../receivables/receivables.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, isoDateOrToday, isoDateOrUndefined, str, toNum } from './_util';

/** Quién puede ver y mover cartera (mismos roles que el controller de CxC/CxP). */
const CARTERA_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT];
const METHODS = ['CASH', 'TRANSFER', 'CHECK', 'CARD', 'OTHER'];

/**
 * El usuario habla de "clientes" y "proveedores"; el modelo, de INBOUND y
 * OUTBOUND. La traducción vive aquí para que el LLM no tenga que aprenderse la
 * convención contable ni acertar el signo.
 */
function direction(v: unknown): PaymentDirection {
  const s = String(v ?? '').toUpperCase();
  if (s.startsWith('PROV') || s === 'CXP' || s === 'OUTBOUND' || s.startsWith('PAG')) {
    return PaymentDirection.OUTBOUND;
  }
  return PaymentDirection.INBOUND;
}

const dirLabel = (d: PaymentDirection) =>
  d === PaymentDirection.INBOUND ? 'por cobrar (clientes)' : 'por pagar (proveedores)';

/**
 * Herramientas de cartera: saldos por edades, estado de cuenta de un tercero y
 * registro de abonos (con confirmación, porque un abono mal aplicado desordena
 * la cartera de varios documentos a la vez por el cruce FIFO).
 */
@Injectable()
export class ReceivablesToolGroup implements ToolGroup {
  constructor(private readonly receivables: ReceivablesService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'resumen_cartera',
        description:
          'Foto de la cartera: total por cobrar a clientes, total por pagar a ' +
          'proveedores, capital de trabajo y los mayores deudores.',
        roles: CARTERA_ROLES,
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const s: any = await this.receivables.summary(ctx.identity.organizationId, farmId);
          const top: any[] = s?.topDebtors ?? [];
          return [
            '📒 Cartera:',
            `• Por cobrar: ${cop(Number(s?.receivable?.total ?? 0))} ` +
              `(vencido ${cop(Number(s?.receivable?.overdue ?? 0))}, ` +
              `${Number(s?.receivable?.overduePercent ?? 0)}%)`,
            `• Por pagar: ${cop(Number(s?.payable?.total ?? 0))} ` +
              `(vencido ${cop(Number(s?.payable?.overdue ?? 0))})`,
            `• Capital de trabajo: ${cop(Number(s?.workingCapital ?? 0))}`,
            top.length
              ? `Mayores deudores:\n${capList(
                  top.map((b: any) => `• ${b.legalName}: ${cop(Number(b.total))}`),
                  5,
                )}`
              : 'Sin saldos abiertos.',
          ].join('\n');
        },
      },
      {
        name: 'cartera_por_edades',
        description:
          'Cartera por edades (corriente, 1-30, 31-60, 61-90, +90 días) con el detalle ' +
          'por tercero. lado: CLIENTES (por cobrar) | PROVEEDORES (por pagar).',
        roles: CARTERA_ROLES,
        parameters: {
          type: 'object',
          properties: {
            lado: { type: 'string', enum: ['CLIENTES', 'PROVEEDORES'] },
            a_fecha: { type: 'string', description: 'Corte yyyy-mm-dd (opcional, hoy por defecto).' },
            finca: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          const dir = direction(args.lado);
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const r: any = await this.receivables.aging(ctx.identity.organizationId, {
            direction: dir,
            asOf: isoDateOrUndefined(args.a_fecha),
            farmId,
          });
          const t = r?.totals ?? {};
          if (!Number(t.total ?? 0)) return `No hay saldos ${dirLabel(dir)} a ${r?.asOf}.`;
          const buckets: any[] = r?.buckets ?? [];
          return [
            `📅 Cartera ${dirLabel(dir)} al ${r?.asOf}:`,
            `• Total: ${cop(Number(t.total))} en ${t.counterpartyCount} terceros`,
            `• Corriente: ${cop(Number(t.current))}`,
            `• 1-30: ${cop(Number(t.d1_30))} · 31-60: ${cop(Number(t.d31_60))}`,
            `• 61-90: ${cop(Number(t.d61_90))} · +90: ${cop(Number(t.d90Plus))}`,
            `• Vencido: ${cop(Number(t.overdue))} (${Number(t.overduePercent)}%)`,
            'Detalle:',
            capList(
              buckets.map(
                (b: any) =>
                  `• ${b.legalName}: ${cop(Number(b.total))} (${b.docCount} doc.` +
                  (b.daysOverdue > 0 ? `, ${b.daysOverdue}d vencido)` : ')'),
              ),
              10,
            ),
          ].join('\n');
        },
      },
      {
        name: 'estado_cuenta_tercero',
        description:
          'Estado de cuenta de un cliente o proveedor: saldo por cobrar, por pagar, ' +
          'cupo de crédito disponible y los documentos abiertos.',
        roles: CARTERA_ROLES,
        parameters: {
          type: 'object',
          properties: {
            tercero: { type: 'string', description: 'Razón social, nombre comercial o NIT.' },
          },
          required: ['tercero'],
        },
        handler: async (args, ctx) => {
          const cp = await ctx.resolveCounterparty(String(args.tercero ?? ''));
          if ('error' in cp) return cp.error;

          const s: any = await this.receivables.statement(ctx.identity.organizationId, cp.id);
          const openSales: any[] = s?.openSales ?? [];
          const openPurchases: any[] = s?.openPurchases ?? [];
          const lines = [
            `📄 Estado de cuenta — ${s?.counterparty?.legalName}:`,
            `• Nos debe: ${cop(Number(s?.receivable ?? 0))}`,
            `• Le debemos: ${cop(Number(s?.payable ?? 0))}`,
            `• Saldo neto: ${cop(Number(s?.netBalance ?? 0))}`,
          ];
          if (s?.creditAvailable !== null && s?.creditAvailable !== undefined) {
            lines.push(
              `• Cupo disponible: ${cop(Number(s.creditAvailable))}` +
                (s?.creditExceeded ? ' ⚠️ CUPO EXCEDIDO' : ''),
            );
          }
          if (openSales.length) {
            lines.push(
              'Facturas de venta abiertas:',
              capList(
                openSales.map(
                  (d: any) =>
                    `• ${d.invoiceNumber ?? String(d.id).slice(0, 8)} ` +
                    `(${String(d.saleDate).slice(0, 10)}): saldo ${cop(Number(d.balance))}`,
                ),
                8,
              ),
            );
          }
          if (openPurchases.length) {
            lines.push(
              'Facturas de compra abiertas:',
              capList(
                openPurchases.map(
                  (d: any) =>
                    `• ${d.invoiceNumber ?? String(d.id).slice(0, 8)} ` +
                    `(${String(d.purchaseDate).slice(0, 10)}): saldo ${cop(Number(d.balance))}`,
                ),
                8,
              ),
            );
          }
          if (!openSales.length && !openPurchases.length) lines.push('Sin documentos abiertos.');
          return lines.join('\n');
        },
      },
      {
        name: 'registrar_abono',
        description:
          'Registra un abono/recaudo de un cliente (lado CLIENTES) o un pago a un ' +
          'proveedor (lado PROVEEDORES). Se cruza automáticamente contra los ' +
          'documentos abiertos del tercero, del más antiguo al más nuevo (FIFO); ' +
          'lo que sobre queda como saldo a favor. Escritura de ALTO impacto: ' +
          'PREPARA y exige confirmación.',
        roles: CARTERA_ROLES,
        parameters: {
          type: 'object',
          properties: {
            tercero: { type: 'string', description: 'Razón social, nombre comercial o NIT.' },
            lado: { type: 'string', enum: ['CLIENTES', 'PROVEEDORES'] },
            monto: { type: 'number' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            medio: { type: 'string', enum: METHODS },
            referencia: { type: 'string', description: 'Nº de consignación, cheque, etc.' },
            notas: { type: 'string' },
            finca: { type: 'string' },
          },
          required: ['tercero', 'lado', 'monto'],
        },
        handler: async (args, ctx) => {
          const dir = direction(args.lado);
          const inbound = dir === PaymentDirection.INBOUND;
          const amount = toNum(args.monto);
          if (amount === null || amount < 0.01) return 'El monto del abono debe ser mayor que 0.';

          const cp = await ctx.resolveCounterparty(
            String(args.tercero ?? ''),
            inbound ? CounterpartyKind.CLIENT : CounterpartyKind.SUPPLIER,
          );
          if ('error' in cp) return cp.error;

          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }

          const method = METHODS.includes(String(args.medio ?? '').toUpperCase())
            ? (String(args.medio).toUpperCase() as PaymentMethodKind)
            : PaymentMethodKind.TRANSFER;
          const paidAt = isoDateOrToday(args.fecha);
          const reference = str(args.referencia);

          // Se muestra el saldo actual para que el usuario confirme con contexto:
          // un abono que sobrepasa el saldo queda como remanente a cuenta y eso
          // debe verse ANTES de ejecutar, no descubrirse después.
          const st: any = await this.receivables.statement(ctx.identity.organizationId, cp.id);
          const saldo = Number((inbound ? st?.receivable : st?.payable) ?? 0);

          const summary =
            `${inbound ? 'Abono de cliente' : 'Pago a proveedor'}:\n` +
            `• Tercero: ${cp.label}\n` +
            `• Monto: ${cop(amount)}\n` +
            `• Saldo actual: ${cop(saldo)}` +
            (amount > saldo ? ` (sobra ${cop(amount - saldo)} → queda a favor)` : '') +
            `\n• Fecha: ${paidAt}\n` +
            `• Medio: ${method}` +
            (reference ? `\n• Referencia: ${reference}` : '') +
            `\n• Cruce: automático FIFO sobre los documentos abiertos`;

          return ctx.prepare(summary, CARTERA_ROLES, async (identity) => {
            const p: any = await this.receivables.createPayment(identity.organizationId, {
              counterpartyId: cp.id,
              direction: dir,
              amount,
              paidAt,
              farmId,
              method,
              reference,
              notes: str(args.notas),
            } as any);
            const sinCruzar = Number(p?.unallocated ?? 0);
            return (
              `✅ ${inbound ? 'Abono' : 'Pago'} de ${cop(amount)} registrado para ${cp.label}. ` +
              `Cruzado contra ${p?.allocations?.length ?? 0} documento(s)` +
              (sinCruzar > 0 ? `; ${cop(sinCruzar)} queda como saldo a favor.` : '.')
            );
          });
        },
      },
      {
        name: 'listar_abonos',
        description: 'Lista los abonos y pagos recientes, opcionalmente de un solo tercero.',
        roles: CARTERA_ROLES,
        parameters: {
          type: 'object',
          properties: {
            tercero: { type: 'string' },
            lado: { type: 'string', enum: ['CLIENTES', 'PROVEEDORES'] },
            desde: { type: 'string', description: 'yyyy-mm-dd' },
            hasta: { type: 'string', description: 'yyyy-mm-dd' },
          },
        },
        handler: async (args, ctx) => {
          let counterpartyId: string | undefined;
          if (str(args.tercero)) {
            const cp = await ctx.resolveCounterparty(String(args.tercero));
            if ('error' in cp) return cp.error;
            counterpartyId = cp.id;
          }
          const res: any = await this.receivables.listPayments(ctx.identity.organizationId, {
            direction: str(args.lado) ? direction(args.lado) : undefined,
            counterpartyId,
            from: isoDateOrUndefined(args.desde),
            to: isoDateOrUndefined(args.hasta),
            limit: 15,
          });
          const data: any[] = res?.data ?? [];
          if (!data.length) return 'No hay abonos con esos criterios.';
          const lines = data.map(
            (p: any) =>
              `• ${String(p.paidAt).slice(0, 10)} ${p.counterparty?.legalName ?? 'Sin tercero'}: ` +
              `${cop(Number(p.amount))} (${p.direction === 'INBOUND' ? 'recaudo' : 'pago'})`,
          );
          return `💵 Abonos:\n${capList(lines, 15)}`;
        },
      },

      {
        name: 'listar_vencidos',
        description:
          'Clientes con facturas vencidas, del más moroso al menos. Es la lista de ' +
          'gestión de cobranza del día. Usa esta y no cartera_por_edades cuando pregunten ' +
          '"a quién hay que cobrarle" o "quién está vencido".',
        roles: CARTERA_ROLES,
        parameters: {
          type: 'object',
          properties: {
            dias_minimos: {
              type: 'number',
              description: 'Solo los que llevan al menos estos días de mora (por defecto 1).',
            },
          },
        },
        handler: async (args, ctx) => {
          const minimo = toNum(args.dias_minimos) ?? 1;
          const r = await this.receivables.aging(ctx.identity.organizationId, {
            direction: PaymentDirection.INBOUND,
          });
          // `total - current` es lo VENCIDO: el saldo corriente no se cobra todavía.
          const morosos = r.buckets
            .filter((b) => b.daysOverdue >= minimo && b.total - b.current > 0)
            .sort((a, b) => b.daysOverdue - a.daysOverdue);

          if (morosos.length === 0) {
            return minimo > 1
              ? `Nadie lleva ${minimo} días o más de mora.`
              : 'No hay cartera vencida: todos al día.';
          }
          const lineas = morosos.map(
            (b) =>
              `• *${b.legalName}*: ${cop(b.total - b.current)} vencido — ${b.daysOverdue} días` +
              (b.d90Plus > 0 ? ` (${cop(b.d90Plus)} con más de 90)` : ''),
          );
          const total = morosos.reduce((a, b) => a + (b.total - b.current), 0);
          return (
            `*Cartera vencida*: ${cop(total)} en ${morosos.length} ${morosos.length === 1 ? 'cliente' : 'clientes'}\n\n` +
            capList(lineas, 15)
          );
        },
      },

    ];
  }
}
