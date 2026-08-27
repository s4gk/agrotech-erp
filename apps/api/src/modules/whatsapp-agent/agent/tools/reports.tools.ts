import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { ReportsService } from '../../../reports/reports.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList, cop, isoDateOrUndefined, str } from './_util';

/** Los reportes contables son de dirección y contabilidad, no de operación. */
const REPORT_ROLES = [UserRole.OWNER, UserRole.ACCOUNTANT, UserRole.FOREMAN];

/** Formatea una variación con signo, o "nuevo" cuando no hay base previa. */
function variation(amount: number, percent: number | null): string {
  const sign = amount >= 0 ? '+' : '−';
  const abs = cop(Math.abs(amount));
  return percent === null ? `${sign}${abs} (nuevo)` : `${sign}${abs} (${percent}%)`;
}

/**
 * Herramientas de reportes: estado de resultados, kardex de un insumo y
 * resumen de IVA. Los reportes devuelven mucho detalle pensado para pantalla y
 * exportación; aquí se recortan a lo que cabe leer en un chat.
 */
@Injectable()
export class ReportsToolGroup implements ToolGroup {
  constructor(private readonly reports: ReportsService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'estado_resultados',
        description:
          'Estado de resultados (P&G) del periodo: ingresos y egresos por categoría, ' +
          'utilidad, margen y comparación contra el periodo anterior de igual duración. ' +
          'Sin fechas usa el año en curso.',
        roles: REPORT_ROLES,
        parameters: {
          type: 'object',
          properties: {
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
          const r: any = await this.reports.incomeStatement(ctx.identity.organizationId, {
            from: isoDateOrUndefined(args.desde),
            to: isoDateOrUndefined(args.hasta),
            farmId,
          });
          const income: any[] = r?.income?.lines ?? [];
          const expense: any[] = r?.expense?.lines ?? [];
          if (!income.length && !expense.length) {
            return `No hay movimientos entre ${r?.period?.from} y ${r?.period?.to}.`;
          }
          return [
            `📊 Estado de resultados ${r?.period?.from} → ${r?.period?.to}:`,
            `• Ingresos: ${cop(Number(r?.income?.total ?? 0))}`,
            income.length
              ? capList(
                  income.map((l: any) => `   - ${l.category}: ${cop(Number(l.amount))} (${l.sharePercent}%)`),
                  5,
                )
              : '   (sin ingresos)',
            `• Egresos: ${cop(Number(r?.expense?.total ?? 0))}`,
            expense.length
              ? capList(
                  expense.map((l: any) => `   - ${l.category}: ${cop(Number(l.amount))} (${l.sharePercent}%)`),
                  5,
                )
              : '   (sin egresos)',
            `• Utilidad: ${cop(Number(r?.profit ?? 0))}` +
              (r?.marginPercent !== null && r?.marginPercent !== undefined
                ? ` · margen ${r.marginPercent}%`
                : ''),
            `• Vs. ${r?.comparedTo?.from} → ${r?.comparedTo?.to}: ` +
              variation(
                Number(r?.profitVariation ?? 0),
                r?.priorProfit ? Number((((r.profit - r.priorProfit) / r.priorProfit) * 100).toFixed(1)) : null,
              ),
          ].join('\n');
        },
      },
      {
        name: 'kardex_insumo',
        description:
          'Kardex de un insumo: saldo inicial, entradas, salidas y saldo final del ' +
          'periodo, con los últimos movimientos. Sin fechas usa el año en curso.',
        roles: REPORT_ROLES,
        parameters: {
          type: 'object',
          properties: {
            insumo: { type: 'string', description: 'Nombre del insumo.' },
            desde: { type: 'string', description: 'yyyy-mm-dd' },
            hasta: { type: 'string', description: 'yyyy-mm-dd' },
          },
          required: ['insumo'],
        },
        handler: async (args, ctx) => {
          const sup = await ctx.resolveSupply(String(args.insumo ?? ''));
          if ('error' in sup) return sup.error;

          const k: any = await this.reports.kardex(ctx.identity.organizationId, {
            supplyId: sup.id,
            from: isoDateOrUndefined(args.desde),
            to: isoDateOrUndefined(args.hasta),
          });
          const u = k?.supply?.unit ?? '';
          const rows: any[] = k?.rows ?? [];
          return [
            `📦 Kardex ${k?.supply?.name} (${k?.period?.from} → ${k?.period?.to}):`,
            `• Saldo inicial: ${k?.openingBalance} ${u}`,
            `• Entradas: ${k?.totalIn} ${u} · Salidas: ${k?.totalOut} ${u}`,
            `• Saldo final: ${k?.closingBalance} ${u} (stock actual ${k?.supply?.currentStock} ${u})`,
            rows.length
              ? `Últimos movimientos:\n${capList(
                  rows
                    .slice(-8)
                    .map(
                      (m: any) =>
                        `• ${String(m.txDate).slice(0, 10)} ${m.type === 'IN' ? '+' : '−'}` +
                        `${m.quantityIn || m.quantityOut} ${u} → saldo ${m.balance}` +
                        (m.reason ? ` (${m.reason})` : ''),
                    ),
                  8,
                )}`
              : 'Sin movimientos en el periodo.',
          ].join('\n');
        },
      },
      {
        name: 'resumen_iva',
        description:
          'Resumen de IVA del periodo por tarifa: generado en ventas contra descontable ' +
          'en compras confirmadas, y el saldo a pagar o a favor. Sin fechas usa el año ' +
          'en curso. Ordena la información para el contador; no liquida el impuesto.',
        roles: [UserRole.OWNER, UserRole.ACCOUNTANT],
        parameters: {
          type: 'object',
          properties: {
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
          const r: any = await this.reports.taxSummary(ctx.identity.organizationId, {
            from: isoDateOrUndefined(args.desde),
            to: isoDateOrUndefined(args.hasta),
            farmId,
          });
          const byRate = (g: any) =>
            (g?.lines ?? []).length
              ? capList(
                  (g.lines as any[]).map(
                    (l: any) => `   - ${l.taxRate}%: base ${cop(l.base)} → IVA ${cop(l.tax)}`,
                  ),
                  5,
                )
              : '   (sin documentos)';
          return [
            `🧮 IVA ${r?.period?.from} → ${r?.period?.to}:`,
            `• Generado (ventas): ${cop(Number(r?.generated?.tax ?? 0))} sobre base ${cop(
              Number(r?.generated?.base ?? 0),
            )}`,
            byRate(r?.generated),
            `• Descontable (compras): ${cop(Number(r?.deductible?.tax ?? 0))} sobre base ${cop(
              Number(r?.deductible?.base ?? 0),
            )}`,
            byRate(r?.deductible),
            `• ${r?.balanceLabel}: ${cop(Math.abs(Number(r?.balance ?? 0)))}`,
            'Es un ordenamiento para el contador: no contempla retenciones ni prorrateo.',
          ].join('\n');
        },
      },
    ];
  }
}
