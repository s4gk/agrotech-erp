import { Injectable } from '@nestjs/common';
import { FinancialMovementType } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { FinanceService } from '../../../finance/finance.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, isoDateOrToday, str, toNum } from './_util';

const FINANCE_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT];

/** Herramientas de finanzas: movimientos (con confirmación), flujo de caja y resúmenes. */
@Injectable()
export class FinanceToolGroup implements ToolGroup {
  constructor(private readonly finance: FinanceService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'registrar_movimiento_financiero',
        description:
          'Registra un ingreso o egreso. tipo: INCOME (ingreso) | EXPENSE (egreso). ' +
          'Escritura de ALTO impacto: PREPARA y exige confirmación.',
        roles: FINANCE_ROLES,
        parameters: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: ['INCOME', 'EXPENSE'] },
            categoria: { type: 'string', description: 'Categoría contable, p.ej. "Insumos", "Venta leche".' },
            monto: { type: 'number' },
            fecha: { type: 'string', description: 'yyyy-mm-dd (opcional, hoy por defecto).' },
            descripcion: { type: 'string' },
            finca: { type: 'string' },
          },
          required: ['tipo', 'categoria', 'monto'],
        },
        handler: async (args, ctx) => {
          const tipo = String(args.tipo ?? '').toUpperCase();
          if (tipo !== 'INCOME' && tipo !== 'EXPENSE') return 'tipo debe ser INCOME o EXPENSE.';
          const amount = toNum(args.monto);
          if (amount === null || amount < 0.01) return 'El monto debe ser mayor que 0.';
          const categoria = str(args.categoria);
          if (!categoria) return 'Indica la categoría del movimiento.';

          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const fecha = isoDateOrToday(args.fecha);
          const descripcion = str(args.descripcion);
          const summary =
            `Movimiento financiero:\n` +
            `• Tipo: ${tipo === 'INCOME' ? 'Ingreso' : 'Egreso'}\n` +
            `• Categoría: ${categoria}\n` +
            `• Monto: ${cop(amount)}\n` +
            `• Fecha: ${fecha}` +
            (descripcion ? `\n• Detalle: ${descripcion}` : '');

          return ctx.prepare(summary, FINANCE_ROLES, async (identity) => {
            await this.finance.create(identity.organizationId, {
              type: tipo as FinancialMovementType,
              category: categoria,
              amount,
              txDate: fecha,
              description: descripcion,
              farmId,
            } as any);
            return `✅ ${tipo === 'INCOME' ? 'Ingreso' : 'Egreso'} de ${cop(amount)} registrado (${categoria}).`;
          });
        },
      },
      {
        name: 'flujo_caja_mensual',
        description: 'Flujo de caja por mes de un año: ingresos, egresos y balance, más acumulado YTD.',
        parameters: {
          type: 'object',
          properties: {
            año: { type: 'number', description: 'Año (opcional, por defecto el actual).' },
            finca: { type: 'string' },
          },
        },
        handler: async (args, ctx) => {
          const year = toNum(args['año']) ?? new Date().getFullYear();
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const r: any = await this.finance.monthlyCashflow(ctx.identity.organizationId, year, farmId);
          const months: any[] = (r?.months ?? []).filter((m: any) => m.income || m.expense);
          const lines = months.map(
            (m: any) => `• ${String(m.month).padStart(2, '0')}: +${cop(Number(m.income))} / -${cop(Number(m.expense))} = ${cop(Number(m.balance))}`,
          );
          return [
            `💰 Flujo de caja ${year}:`,
            lines.length ? capList(lines, 12) : '(sin movimientos)',
            `Acumulado: +${cop(Number(r?.ytdIncome ?? 0))} / -${cop(Number(r?.ytdExpense ?? 0))} = ${cop(Number(r?.ytdNet ?? 0))}`,
          ].join('\n');
        },
      },
      {
        name: 'resumen_financiero_categorias',
        description: 'Ingresos, egresos y neto agrupados por categoría contable.',
        parameters: { type: 'object', properties: { finca: { type: 'string' } } },
        handler: async (args, ctx) => {
          let farmId: string | undefined;
          if (str(args.finca)) {
            const farm = await ctx.resolveFarmId(str(args.finca));
            if ('error' in farm) return farm.error;
            farmId = farm.farmId;
          }
          const rows: any[] = await this.finance.categorySummary(ctx.identity.organizationId, { farmId });
          if (!rows?.length) return 'No hay movimientos financieros registrados.';
          const lines = rows.map((c: any) => `• ${c.category}: neto ${cop(Number(c.net))}`);
          return `💰 Por categoría:\n${capList(lines)}`;
        },
      },
    ];
  }
}
