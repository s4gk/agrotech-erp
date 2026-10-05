import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

/** Una columna de tabla exportable. */
export interface ExportColumn {
  header: string;
  /** Clave en la fila. */
  key: string;
  width?: number;
  align?: 'left' | 'right';
  format?: 'money' | 'number' | 'date' | 'text';
}

export interface ExportSection {
  title?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
  /** Fila de totales, resaltada al pie de la sección. */
  totals?: Record<string, unknown>;
}

export interface ExportDoc {
  title: string;
  subtitle?: string;
  /** Pares etiqueta/valor de la cabecera (periodo, finca, corte…). */
  meta?: Array<[string, string]>;
  /** KPIs destacados arriba del documento. */
  highlights?: Array<[string, string]>;
  sections: ExportSection[];
  /** Nota al pie: alcance del reporte, salvedades metodológicas. */
  footnote?: string;
}

const COP = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});
const NUM = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

// Los PDF salen con Onest, la misma fuente de la app. Si los archivos no están
// (instalación incompleta) se cae a la Helvetica que pdfkit trae de serie, para
// que el reporte salga igual.
function fontFile(weight: 400 | 700): string | null {
  try {
    return require.resolve(`@fontsource/onest/files/onest-latin-${weight}-normal.woff`);
  } catch {
    return null;
  }
}
const ONEST = { regular: fontFile(400), bold: fontFile(700) };
const FONT = ONEST.regular && ONEST.bold ? 'Onest' : 'Helvetica';
const FONT_BOLD = ONEST.regular && ONEST.bold ? 'Onest-Bold' : 'Helvetica-Bold';

function asText(value: unknown, format: ExportColumn['format']): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (format) {
    case 'money':
      return COP.format(Number(value));
    case 'number':
      return NUM.format(Number(value));
    case 'date':
      return String(value).slice(0, 10);
    default:
      return String(value);
  }
}

/**
 * Construye los archivos descargables de los reportes.
 *
 * Excel sale con valores NUMÉRICOS y formato de celda, no con textos ya
 * formateados: el punto de exportar a Excel es que el contador pueda sumar,
 * filtrar y hacer tablas dinámicas encima. Un "$ 1.234.567" como cadena
 * convierte la hoja en una imagen inútil.
 */
@Injectable()
export class ExportService {
  async toExcel(doc: ExportDoc): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'AgriTech ERP';
    wb.created = new Date();

    for (const [index, section] of doc.sections.entries()) {
      const name = (section.title ?? doc.title).slice(0, 28) || `Hoja ${index + 1}`;
      const ws = wb.addWorksheet(name.replace(/[*?:/\\[\]]/g, ' '));
      let row = 1;

      ws.getCell(row, 1).value = doc.title;
      ws.getCell(row, 1).font = { bold: true, size: 14 };
      row++;
      if (doc.subtitle) {
        ws.getCell(row, 1).value = doc.subtitle;
        ws.getCell(row, 1).font = { size: 10, color: { argb: 'FF666666' } };
        row++;
      }
      for (const [k, v] of doc.meta ?? []) {
        ws.getCell(row, 1).value = k;
        ws.getCell(row, 1).font = { bold: true, size: 9 };
        ws.getCell(row, 2).value = v;
        ws.getCell(row, 2).font = { size: 9 };
        row++;
      }
      for (const [k, v] of doc.highlights ?? []) {
        ws.getCell(row, 1).value = k;
        ws.getCell(row, 1).font = { bold: true, size: 9 };
        ws.getCell(row, 2).value = v;
        ws.getCell(row, 2).font = { size: 9 };
        row++;
      }
      row++;

      if (section.title) {
        ws.getCell(row, 1).value = section.title;
        ws.getCell(row, 1).font = { bold: true, size: 11 };
        row++;
      }

      const headerRow = row;
      section.columns.forEach((col, i) => {
        const cell = ws.getCell(headerRow, i + 1);
        cell.value = col.header;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF166534' } };
        cell.alignment = { horizontal: col.align ?? 'left' };
        ws.getColumn(i + 1).width = col.width ?? 18;
      });
      row++;

      const writeRow = (data: Record<string, unknown>, bold = false) => {
        section.columns.forEach((col, i) => {
          const cell = ws.getCell(row, i + 1);
          const raw = data[col.key];
          if (raw === null || raw === undefined || raw === '') {
            cell.value = null;
          } else if (col.format === 'money' || col.format === 'number') {
            cell.value = Number(raw);
            cell.numFmt = col.format === 'money' ? '#,##0' : '#,##0.##';
          } else if (col.format === 'date') {
            cell.value = String(raw).slice(0, 10);
          } else {
            cell.value = String(raw);
          }
          cell.alignment = { horizontal: col.align ?? 'left' };
          if (bold) {
            cell.font = { bold: true };
            cell.border = { top: { style: 'thin' } };
          }
        });
        row++;
      };

      for (const r of section.rows) writeRow(r);
      if (section.totals) writeRow(section.totals, true);

      ws.autoFilter = {
        from: { row: headerRow, column: 1 },
        to: { row: headerRow, column: section.columns.length },
      };
      ws.views = [{ state: 'frozen', ySplit: headerRow }];
    }

    if (doc.footnote) {
      const ws = wb.worksheets[wb.worksheets.length - 1];
      const last = ws.rowCount + 2;
      ws.getCell(last, 1).value = doc.footnote;
      ws.getCell(last, 1).font = { italic: true, size: 8, color: { argb: 'FF888888' } };
    }

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async toPdf(doc: ExportDoc): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      // Horizontal: estos reportes son anchos (5 tramos de edad + totales) y en
      // vertical las columnas se aplastan hasta volverse ilegibles.
      const pdf = new PDFDocument({ size: 'LETTER', layout: 'landscape', margin: 36 });
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      if (FONT === 'Onest') {
        pdf.registerFont('Onest', ONEST.regular!);
        pdf.registerFont('Onest-Bold', ONEST.bold!);
      }
      pdf.font(FONT);

      const left = pdf.page.margins.left;
      const usable = pdf.page.width - left - pdf.page.margins.right;

      pdf.font(FONT_BOLD).fontSize(16).fillColor('#111').text(doc.title, { continued: false });
      pdf.font(FONT);
      if (doc.subtitle) pdf.fontSize(9).fillColor('#666').text(doc.subtitle);
      pdf.moveDown(0.4);

      pdf.fontSize(8).fillColor('#444');
      for (const [k, v] of doc.meta ?? []) pdf.text(`${k}: ${v}`);

      if (doc.highlights?.length) {
        pdf.moveDown(0.4);
        const boxW = usable / doc.highlights.length;
        const top = pdf.y;
        doc.highlights.forEach(([k, v], i) => {
          const x = left + i * boxW;
          pdf.font(FONT).fontSize(7).fillColor('#888').text(k.toUpperCase(), x, top, { width: boxW - 8 });
          pdf.font(FONT_BOLD).fontSize(12).fillColor('#111').text(v, x, top + 10, { width: boxW - 8 });
        });
        pdf.font(FONT);
        pdf.y = top + 30;
        pdf.x = left;
      }

      for (const section of doc.sections) {
        pdf.moveDown(0.6);
        if (section.title) {
          pdf.font(FONT_BOLD).fontSize(11).fillColor('#111').text(section.title, left, pdf.y);
          pdf.font(FONT);
          pdf.moveDown(0.2);
        }

        const totalWeight = section.columns.reduce((a, c) => a + (c.width ?? 18), 0);
        const widths = section.columns.map((c) => ((c.width ?? 18) / totalWeight) * usable);

        const drawRow = (
          values: string[],
          opts: { header?: boolean; bold?: boolean } = {},
        ) => {
          // Salto de página manual: pdfkit no pagina tablas por su cuenta.
          if (pdf.y > pdf.page.height - pdf.page.margins.bottom - 24) {
            pdf.addPage();
          }
          const y = pdf.y;
          const h = 14;
          if (opts.header) {
            pdf.rect(left, y - 2, usable, h).fill('#166534');
          }
          let x = left;
          values.forEach((v, i) => {
            pdf
              .fontSize(opts.header ? 7.5 : 7.5)
              .fillColor(opts.header ? '#fff' : '#222')
              .font(opts.header || opts.bold ? FONT_BOLD : FONT)
              .text(v, x + 3, y + 1, {
                width: widths[i] - 6,
                align: section.columns[i].align ?? 'left',
                lineBreak: false,
                ellipsis: true,
              });
            x += widths[i];
          });
          pdf.font(FONT).fillColor('#222');
          pdf.y = y + h;
          pdf.x = left;
          if (opts.bold) {
            pdf.moveTo(left, pdf.y - 1).lineTo(left + usable, pdf.y - 1).strokeColor('#ccc').stroke();
          }
        };

        drawRow(section.columns.map((c) => c.header), { header: true });
        for (const r of section.rows) {
          drawRow(section.columns.map((c) => asText(r[c.key], c.format)));
        }
        if (section.totals) {
          pdf.moveTo(left, pdf.y).lineTo(left + usable, pdf.y).strokeColor('#333').stroke();
          drawRow(
            section.columns.map((c) => asText(section.totals![c.key], c.format)),
            { bold: true },
          );
        }
      }

      if (doc.footnote) {
        pdf.moveDown(0.8);
        pdf.fontSize(7).fillColor('#888').font(FONT).text(doc.footnote, left, pdf.y, {
          width: usable,
        });
      }

      pdf.fontSize(7).fillColor('#aaa').font(FONT).text(
        `Generado por AgriTech ERP · ${new Date().toLocaleString('es-CO')}`,
        left,
        pdf.page.height - pdf.page.margins.bottom - 10,
        { width: usable, align: 'right' },
      );

      pdf.end();
    });
  }
}
