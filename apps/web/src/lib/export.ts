// Utilidades de exportación reutilizables (card 86).
// CSV/Excel sin dependencias: Excel abre el CSV con BOM UTF-8 correctamente.
// PDF vía window.print() reaprovechando estilos @media print (mismo patrón que peritajes).

export type ExportColumn<T> = {
  header: string;
  accessor: (row: T) => string | number | null | undefined;
};

/**
 * Neutraliza fórmulas (CSV/formula injection): cualquier celda que empiece por
 * `=`, `+`, `-`, `@`, tab (\t) o retorno de carro (\r) se prefija con un
 * apóstrofo para que la hoja de cálculo la trate como texto y no la ejecute.
 */
function neutralizeFormula(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function escapeCsv(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  const s = neutralizeFormula(raw);
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Exporta filas a CSV (compatible Excel). Usa ';' como separador (locale es-CO). */
export function exportToCsv<T>(rows: T[], columns: ExportColumn<T>[], filename: string) {
  const sep = ';';
  const header = columns.map((c) => escapeCsv(c.header)).join(sep);
  const lines = rows.map((row) => columns.map((c) => escapeCsv(c.accessor(row))).join(sep));
  const content = '﻿' + [header, ...lines].join('\r\n'); // BOM para tildes en Excel
  triggerDownload(new Blob([content], { type: 'text/csv;charset=utf-8;' }), ensureExt(filename, 'csv'));
}

/** Exporta a un .xls real (HTML table que Excel interpreta como hoja). */
export function exportToExcel<T>(rows: T[], columns: ExportColumn<T>[], filename: string, sheetName = 'Datos') {
  const head = columns.map((c) => `<th>${escapeHtml(c.header)}</th>`).join('');
  const body = rows
    .map((row) => '<tr>' + columns.map((c) => `<td>${escapeHtml(c.accessor(row))}</td>`).join('') + '</tr>')
    .join('');
  const html =
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">` +
    `<head><meta charset="utf-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>` +
    `<x:Name>${escapeHtml(sheetName)}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>` +
    `</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head>` +
    `<body><table border="1"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  triggerDownload(new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' }), ensureExt(filename, 'xls'));
}

function escapeHtml(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  const s = neutralizeFormula(raw);
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function ensureExt(filename: string, ext: string): string {
  return filename.toLowerCase().endsWith(`.${ext}`) ? filename : `${filename}.${ext}`;
}

/** Imprime / exporta a PDF la vista actual (usa estilos @media print). */
export function exportToPdf() {
  window.print();
}
