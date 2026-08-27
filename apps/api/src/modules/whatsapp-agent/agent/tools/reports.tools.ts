import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { PaymentDirection } from '@prisma/client';
import { ReportsService } from '../../../reports/reports.service';
import { ExportService, type ExportDoc } from '../../../reports/export.service';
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
  constructor(
    private readonly reports: ReportsService,
    private readonly exporter: ExportService,
  ) {}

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

      {
        name: 'enviar_reporte_pdf',
        description:
          'Envía un reporte en PDF por este mismo chat. reporte: "cartera" | "resultados" | ' +
          '"iva". Úsala cuando pidan el reporte "en PDF", "el archivo", "para imprimir" o ' +
          '"mándamelo". Para leerlo en el chat usa las otras herramientas.',
        roles: REPORT_ROLES,
        parameters: {
          type: 'object',
          properties: {
            reporte: { type: 'string', enum: ['cartera', 'resultados', 'iva'] },
            desde: { type: 'string', description: 'yyyy-mm-dd' },
            hasta: { type: 'string', description: 'yyyy-mm-dd' },
          },
          required: ['reporte'],
        },
        handler: async (args, ctx) => {
          const tipo = str(args.reporte)?.toLowerCase();
          const orgId = ctx.identity.organizationId;
          const from = isoDateOrUndefined(args.desde);
          const to = isoDateOrUndefined(args.hasta);

          let doc: ExportDoc;
          let fileName: string;

          if (tipo === 'cartera') {
            const r = await this.reports.aging(orgId, PaymentDirection.INBOUND);
            if (r.totals.total <= 0) {
              return 'No hay cartera pendiente: el reporte saldría vacío.';
            }
            doc = this.carteraDoc(r);
            fileName = `cartera-${r.asOf}.pdf`;
          } else if (tipo === 'iva') {
            const r = await this.reports.taxSummary(orgId, { from, to });
            doc = this.ivaDoc(r);
            fileName = `iva-${r.period.from}_${r.period.to}.pdf`;
          } else {
            const r = await this.reports.incomeStatement(orgId, { from, to });
            doc = this.resultadosDoc(r);
            fileName = `resultados-${r.period.from}_${r.period.to}.pdf`;
          }

          const pdf = await this.exporter.toPdf(doc);
          const sent = await ctx.sendDocument({
            data: pdf,
            fileName,
            mimetype: 'application/pdf',
            caption: doc.title,
          });

          // `sendDocument` devuelve false cuando el transporte no puede
          // entregar adjuntos. Se dice, en vez de dejar a la persona esperando.
          return sent
            ? `📎 Te envié *${doc.title}* en PDF.`
            : 'No pude enviar el archivo por este canal. Puedes descargarlo desde Reportes en la web.';
        },
      },

    ];
  }

  // ─── Documentos exportables ────────────────────────────────────────────────
  // Reusan el ExportService de la web a propósito: un solo formato de reporte,
  // sin una variante "para WhatsApp" que se desincronice de la otra.

  private carteraDoc(r: Awaited<ReturnType<ReportsService['aging']>>): ExportDoc {
    const money = { format: 'money' as const, align: 'right' as const, width: 15 };
    return {
      title: 'Cartera por cobrar',
      subtitle: `Corte al ${r.asOf}`,
      meta: [['Fecha de corte', r.asOf]],
      highlights: [
        ['Saldo total', cop(r.totals.total)],
        ['Vencido', cop(r.totals.overdue)],
        ['% vencido', `${r.totals.overduePercent}%`],
      ],
      sections: [
        {
          title: 'Detalle por cliente',
          columns: [
            { header: 'Cliente', key: 'legalName', width: 34 },
            { header: 'Corriente', key: 'current', ...money },
            { header: '1–30', key: 'd1_30', ...money },
            { header: '31–60', key: 'd31_60', ...money },
            { header: '61–90', key: 'd61_90', ...money },
            { header: '+90', key: 'd90Plus', ...money },
            { header: 'Saldo', key: 'total', ...money },
          ],
          rows: r.buckets,
          totals: { legalName: 'TOTAL', ...r.totals },
        },
      ],
      footnote: 'Generado desde WhatsApp. Los tramos se calculan contra la fecha de corte.',
    };
  }

  private resultadosDoc(r: Awaited<ReturnType<ReportsService['incomeStatement']>>): ExportDoc {
    const money = { format: 'money' as const, align: 'right' as const, width: 16 };
    const cols = [
      { header: 'Categoría', key: 'category', width: 30 },
      { header: 'Periodo anterior', key: 'priorAmount', ...money },
      { header: 'Periodo', key: 'amount', ...money },
      { header: 'Variación', key: 'variation', ...money },
    ];
    return {
      title: 'Estado de resultados',
      subtitle: `Del ${r.period.from} al ${r.period.to}`,
      meta: [['Periodo', `${r.period.from} → ${r.period.to}`]],
      highlights: [
        ['Ingresos', cop(r.income.total)],
        ['Egresos', cop(r.expense.total)],
        ['Utilidad', cop(r.profit)],
      ],
      sections: [
        {
          title: 'Ingresos',
          columns: cols,
          rows: r.income.lines,
          totals: { category: 'TOTAL', amount: r.income.total, priorAmount: r.income.priorTotal },
        },
        {
          title: 'Egresos',
          columns: cols,
          rows: r.expense.lines,
          totals: { category: 'TOTAL', amount: r.expense.total, priorAmount: r.expense.priorTotal },
        },
      ],
      footnote:
        'Generado desde WhatsApp. Agrega movimientos por categoría; no sustituye la contabilidad formal.',
    };
  }

  private ivaDoc(r: Awaited<ReturnType<ReportsService['taxSummary']>>): ExportDoc {
    const money = { format: 'money' as const, align: 'right' as const, width: 16 };
    const cols = [
      { header: 'Tarifa', key: 'taxRateLabel', width: 10 },
      { header: 'Base gravable', key: 'base', ...money },
      { header: 'IVA', key: 'tax', ...money },
    ];
    const label = (lines: Array<{ taxRate: number }>) =>
      lines.map((l) => ({ ...l, taxRateLabel: `${l.taxRate}%` }));
    return {
      title: 'Resumen de IVA',
      subtitle: `Del ${r.period.from} al ${r.period.to}`,
      meta: [['Periodo', `${r.period.from} → ${r.period.to}`]],
      highlights: [
        ['Generado', cop(r.generated.tax)],
        ['Descontable', cop(r.deductible.tax)],
        [r.balanceLabel, cop(Math.abs(r.balance))],
      ],
      sections: [
        {
          title: 'IVA generado (ventas)',
          columns: cols,
          rows: label(r.generated.lines),
          totals: { taxRateLabel: 'TOTAL', base: r.generated.base, tax: r.generated.tax },
        },
        {
          title: 'IVA descontable (compras)',
          columns: cols,
          rows: label(r.deductible.lines),
          totals: { taxRateLabel: 'TOTAL', base: r.deductible.base, tax: r.deductible.tax },
        },
      ],
      footnote: 'Generado desde WhatsApp. Ordena la información; no liquida el impuesto.',
    };
  }
}
