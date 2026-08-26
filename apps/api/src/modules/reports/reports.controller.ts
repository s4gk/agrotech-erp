import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { PaymentDirection } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { ReportsService } from './reports.service';
import { ExportService, type ExportDoc } from './export.service';
import {
  IncomeStatementResponseDto,
  KardexResponseDto,
  TaxSummaryResponseDto,
} from './dto/responses/report.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

type Format = 'xlsx' | 'pdf';

const MIME: Record<Format, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const SCOPE_NOTE =
  'El estado de resultados agrega los movimientos financieros por categoría. No sustituye ' +
  'la contabilidad formal: no hay plan de cuentas ni partida doble, por lo que este reporte ' +
  'no constituye un estado financiero certificable.';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.ACCOUNTANT)
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(
    private readonly service: ReportsService,
    private readonly exporter: ExportService,
  ) {}

  // ─── Estado de resultados ──────────────────────────────────────────────────

  @Get('income-statement')
  @ApiOperation({ summary: 'Estado de resultados del periodo con comparativo' })
  @ApiOkResponse({ type: IncomeStatementResponseDto })
  incomeStatement(
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.incomeStatement(user.organizationId, { from, to, farmId });
  }

  @Get('income-statement/export')
  @ApiOperation({ summary: 'Descargar el estado de resultados en Excel o PDF' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')
  async exportIncomeStatement(
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
    @Query('format') format: Format = 'xlsx',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    const r = await this.service.incomeStatement(user.organizationId, { from, to, farmId });
    const money = { format: 'money' as const, align: 'right' as const, width: 16 };

    const doc: ExportDoc = {
      title: 'Estado de resultados',
      subtitle: `Del ${r.period.from} al ${r.period.to}`,
      meta: [
        ['Periodo', `${r.period.from} → ${r.period.to}`],
        ['Comparado con', `${r.comparedTo.from} → ${r.comparedTo.to}`],
      ],
      highlights: [
        ['Ingresos', fmt(r.income.total)],
        ['Egresos', fmt(r.expense.total)],
        ['Utilidad', fmt(r.profit)],
        ['Margen', r.marginPercent != null ? `${r.marginPercent}%` : '—'],
      ],
      sections: [
        {
          title: 'Ingresos',
          columns: [
            { header: 'Categoría', key: 'category', width: 30 },
            { header: 'Movimientos', key: 'count', align: 'right', format: 'number', width: 12 },
            { header: 'Periodo anterior', key: 'priorAmount', ...money },
            { header: 'Periodo', key: 'amount', ...money },
            { header: 'Variación', key: 'variation', ...money },
            { header: '% del total', key: 'sharePercent', align: 'right', format: 'number', width: 12 },
          ],
          rows: r.income.lines,
          totals: {
            category: 'TOTAL INGRESOS',
            priorAmount: r.income.priorTotal,
            amount: r.income.total,
            variation: r.income.total - r.income.priorTotal,
          },
        },
        {
          title: 'Egresos',
          columns: [
            { header: 'Categoría', key: 'category', width: 30 },
            { header: 'Movimientos', key: 'count', align: 'right', format: 'number', width: 12 },
            { header: 'Periodo anterior', key: 'priorAmount', ...money },
            { header: 'Periodo', key: 'amount', ...money },
            { header: 'Variación', key: 'variation', ...money },
            { header: '% del total', key: 'sharePercent', align: 'right', format: 'number', width: 12 },
          ],
          rows: r.expense.lines,
          totals: {
            category: 'TOTAL EGRESOS',
            priorAmount: r.expense.priorTotal,
            amount: r.expense.total,
            variation: r.expense.total - r.expense.priorTotal,
          },
        },
        {
          title: 'Resultado',
          columns: [
            { header: 'Concepto', key: 'label', width: 30 },
            { header: 'Periodo anterior', key: 'prior', ...money },
            { header: 'Periodo', key: 'current', ...money },
            { header: 'Variación', key: 'variation', ...money },
          ],
          rows: [
            { label: 'Ingresos', prior: r.income.priorTotal, current: r.income.total, variation: r.income.total - r.income.priorTotal },
            { label: 'Egresos', prior: r.expense.priorTotal, current: r.expense.total, variation: r.expense.total - r.expense.priorTotal },
          ],
          totals: {
            label: 'UTILIDAD DEL PERIODO',
            prior: r.priorProfit,
            current: r.profit,
            variation: r.profitVariation,
          },
        },
      ],
      footnote: SCOPE_NOTE,
    };

    return this.send(res, doc, format, `estado-resultados-${r.period.from}_${r.period.to}`);
  }

  // ─── Cartera por edades ────────────────────────────────────────────────────

  @Get('aging/export')
  @ApiOperation({ summary: 'Descargar la cartera por edades en Excel o PDF' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')
  async exportAging(
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
    @Query('format') format: Format = 'xlsx',
    @Query('direction') direction: PaymentDirection = PaymentDirection.INBOUND,
    @Query('farmId') farmId?: string,
  ) {
    const r = await this.service.aging(user.organizationId, direction, farmId);
    const inbound = direction === PaymentDirection.INBOUND;
    const money = { format: 'money' as const, align: 'right' as const, width: 15 };

    const doc: ExportDoc = {
      title: inbound ? 'Cartera por cobrar — antigüedad de saldos' : 'Cuentas por pagar — antigüedad',
      subtitle: `Corte al ${r.asOf}`,
      meta: [
        ['Fecha de corte', r.asOf],
        ['Terceros con saldo', String(r.totals.counterpartyCount)],
      ],
      highlights: [
        ['Saldo total', fmt(r.totals.total)],
        ['Vencido', fmt(r.totals.overdue)],
        ['% vencido', `${r.totals.overduePercent}%`],
        ['Corriente', fmt(r.totals.current)],
      ],
      sections: [
        {
          title: inbound ? 'Detalle por cliente' : 'Detalle por proveedor',
          columns: [
            { header: inbound ? 'Cliente' : 'Proveedor', key: 'legalName', width: 34 },
            { header: 'Docs', key: 'docCount', align: 'right', format: 'number', width: 8 },
            { header: 'Corriente', key: 'current', ...money },
            { header: '1–30', key: 'd1_30', ...money },
            { header: '31–60', key: 'd31_60', ...money },
            { header: '61–90', key: 'd61_90', ...money },
            { header: '+90', key: 'd90Plus', ...money },
            { header: 'Saldo total', key: 'total', ...money },
            { header: 'Días mora', key: 'daysOverdue', align: 'right', format: 'number', width: 10 },
          ],
          rows: r.buckets,
          totals: {
            legalName: 'TOTAL',
            docCount: r.buckets.reduce((a, b) => a + b.docCount, 0),
            current: r.totals.current,
            d1_30: r.totals.d1_30,
            d31_60: r.totals.d31_60,
            d61_90: r.totals.d61_90,
            d90Plus: r.totals.d90Plus,
            total: r.totals.total,
          },
        },
      ],
      footnote:
        'Los tramos se calculan contra la fecha de corte. Un documento sin fecha de vencimiento ' +
        'se considera corriente. Solo se incluyen documentos con saldo pendiente.',
    };

    return this.send(res, doc, format, `cartera-${inbound ? 'cobrar' : 'pagar'}-${r.asOf}`);
  }

  // ─── IVA ───────────────────────────────────────────────────────────────────

  @Get('tax-summary')
  @ApiOperation({ summary: 'Resumen de IVA generado vs. descontable, por tarifa' })
  @ApiOkResponse({ type: TaxSummaryResponseDto })
  taxSummary(
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.taxSummary(user.organizationId, { from, to, farmId });
  }

  @Get('tax-summary/export')
  @ApiOperation({ summary: 'Descargar el resumen de IVA en Excel o PDF' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')
  async exportTaxSummary(
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
    @Query('format') format: Format = 'xlsx',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    const r = await this.service.taxSummary(user.organizationId, { from, to, farmId });
    const money = { format: 'money' as const, align: 'right' as const, width: 16 };
    const cols = (label: string) => [
      { header: 'Tarifa', key: 'taxRateLabel', width: 10 },
      { header: label, key: 'documentCount', align: 'right' as const, format: 'number' as const, width: 12 },
      { header: 'Base gravable', key: 'base', ...money },
      { header: 'IVA', key: 'tax', ...money },
      { header: 'Total', key: 'total', ...money },
    ];
    const withLabel = (lines: Array<{ taxRate: number }>) =>
      lines.map((l) => ({ ...l, taxRateLabel: `${l.taxRate}%` }));

    const doc: ExportDoc = {
      title: 'Resumen de IVA',
      subtitle: `Del ${r.period.from} al ${r.period.to}`,
      meta: [['Periodo', `${r.period.from} → ${r.period.to}`]],
      highlights: [
        ['IVA generado', fmt(r.generated.tax)],
        ['IVA descontable', fmt(r.deductible.tax)],
        [r.balanceLabel, fmt(Math.abs(r.balance))],
      ],
      sections: [
        {
          title: 'IVA generado (ventas)',
          columns: cols('Ventas'),
          rows: withLabel(r.generated.lines),
          totals: {
            taxRateLabel: 'TOTAL',
            documentCount: r.generated.documentCount,
            base: r.generated.base,
            tax: r.generated.tax,
            total: r.generated.total,
          },
        },
        {
          title: 'IVA descontable (compras confirmadas)',
          columns: cols('Compras'),
          rows: withLabel(r.deductible.lines),
          totals: {
            taxRateLabel: 'TOTAL',
            documentCount: r.deductible.documentCount,
            base: r.deductible.base,
            tax: r.deductible.tax,
            total: r.deductible.total,
          },
        },
        {
          title: 'Liquidación',
          columns: [
            { header: 'Concepto', key: 'label', width: 34 },
            { header: 'Valor', key: 'value', ...money },
          ],
          rows: [
            { label: 'IVA generado en ventas', value: r.generated.tax },
            { label: 'IVA descontable en compras', value: r.deductible.tax },
          ],
          totals: { label: r.balanceLabel.toUpperCase(), value: Math.abs(r.balance) },
        },
      ],
      footnote:
        'Ordena la información del periodo por tarifa; NO liquida el impuesto. No contempla ' +
        'retenciones, prorrateo de IVA común a operaciones gravadas y excluidas, ni ajustes por ' +
        'devoluciones. Solo se incluyen compras confirmadas: un borrador no da derecho a descuento.',
    };

    return this.send(res, doc, format, `resumen-iva-${r.period.from}_${r.period.to}`);
  }

  // ─── Kardex ────────────────────────────────────────────────────────────────

  @Get('kardex/:supplyId')
  @ApiOperation({ summary: 'Kardex de un insumo con saldo corrido' })
  @ApiOkResponse({ type: KardexResponseDto })
  kardex(
    @CurrentUser() user: JwtPayload,
    @Param('supplyId') supplyId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.kardex(user.organizationId, { supplyId, from, to });
  }

  @Get('kardex/:supplyId/export')
  @ApiOperation({ summary: 'Descargar el kardex de un insumo en Excel o PDF' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')
  async exportKardex(
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
    @Param('supplyId') supplyId: string,
    @Query('format') format: Format = 'xlsx',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const r = await this.service.kardex(user.organizationId, { supplyId, from, to });
    const qty = { format: 'number' as const, align: 'right' as const, width: 12 };

    const doc: ExportDoc = {
      title: `Kardex — ${r.supply.name}`,
      subtitle: `Del ${r.period.from} al ${r.period.to} · unidad: ${r.supply.unit}`,
      meta: [
        ['Insumo', r.supply.name],
        ['Periodo', `${r.period.from} → ${r.period.to}`],
      ],
      highlights: [
        ['Saldo inicial', `${r.openingBalance} ${r.supply.unit}`],
        ['Entradas', `${r.totalIn} ${r.supply.unit}`],
        ['Salidas', `${r.totalOut} ${r.supply.unit}`],
        ['Saldo final', `${r.closingBalance} ${r.supply.unit}`],
      ],
      sections: [
        {
          title: 'Movimientos',
          columns: [
            { header: 'Fecha', key: 'txDate', format: 'date', width: 12 },
            { header: 'Concepto', key: 'reason', width: 26 },
            { header: 'Referencia', key: 'reference', width: 20 },
            { header: 'Entrada', key: 'quantityIn', ...qty },
            { header: 'Salida', key: 'quantityOut', ...qty },
            { header: 'Costo unit.', key: 'unitPrice', format: 'money', align: 'right', width: 14 },
            { header: 'Valor', key: 'value', format: 'money', align: 'right', width: 15 },
            { header: 'Saldo', key: 'balance', ...qty },
          ],
          rows: r.rows,
          totals: {
            reason: 'TOTALES',
            quantityIn: r.totalIn,
            quantityOut: r.totalOut,
            balance: r.closingBalance,
          },
        },
      ],
      footnote:
        'El saldo inicial acumula todos los movimientos anteriores al periodo. Cada línea se ' +
        'valoriza al precio de su propio movimiento: aún no hay costeo promedio ponderado ni ' +
        'PEPS, por lo que la columna Valor es informativa y no constituye costo de ventas.',
    };

    return this.send(res, doc, format, `kardex-${slug(r.supply.name)}-${r.period.to}`);
  }

  // ─── Envío del archivo ─────────────────────────────────────────────────────

  private async send(res: Response, doc: ExportDoc, format: Format, baseName: string) {
    const fmt: Format = format === 'pdf' ? 'pdf' : 'xlsx';
    const buffer =
      fmt === 'pdf' ? await this.exporter.toPdf(doc) : await this.exporter.toExcel(doc);
    res.setHeader('Content-Type', MIME[fmt]);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${fmt}"`);
    return res.end(buffer);
  }
}

const COP_FMT = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});
const fmt = (n: number) => COP_FMT.format(n);

/** Nombre de archivo seguro: sin tildes, espacios ni caracteres de ruta. */
function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 40);
}
