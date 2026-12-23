import ExcelJS from 'exceljs';

import { ReportExportData } from '../interfaces/report-export.interface.js';

export class ExcelExportGenerator {
  async generate(data: ReportExportData): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Report');

    // Title row
    worksheet.mergeCells('A1', 'F1');
    const titleCell = worksheet.getCell('A1');
    titleCell.value = data.title;
    titleCell.font = { size: 16, bold: true };
    titleCell.alignment = { horizontal: 'center' };
    worksheet.getRow(1).height = 24;

    // Generation date row
    worksheet.mergeCells('A2', 'F2');
    const dateCell = worksheet.getCell('A2');
    dateCell.value = `Generated: ${data.generatedAt.toLocaleString()}`;
    dateCell.font = { size: 10, italic: true };
    dateCell.alignment = { horizontal: 'center' };

    // Filters row
    if (data.filters && Object.keys(data.filters).length > 0) {
      worksheet.mergeCells('A3', 'F3');
      const filterCell = worksheet.getCell('A3');
      const filterStr = Object.entries(data.filters)
        .filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      filterCell.value = filterStr ? `Filters: ${filterStr}` : 'Filters: none';
      filterCell.font = { size: 10, italic: true };
    }

    // Summary row (if available)
    let rowOffset = 5;
    if (data.summary) {
      let col = 1;
      for (const [key, value] of Object.entries(data.summary)) {
        const cell = worksheet.getRow(rowOffset).getCell(col);
        cell.value = `${key}: ${value}`;
        cell.font = { size: 12, bold: true };
        col++;
      }
      rowOffset += 2;
    }

    // Header row
    const headerRow = worksheet.getRow(rowOffset);
    data.columns.forEach((column, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = column.header;
      cell.font = { size: 11, bold: true, color: 'FFFFFF' as any };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF313131' } as any,
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
        left: { style: 'thin' },
        right: { style: 'thin' },
      };
      if (column.width) {
        worksheet.getColumn(index + 1).width = column.width;
      }
    });

    // Data rows
    for (let i = 0; i < data.rows.length; i++) {
      const row = worksheet.getRow(rowOffset + 1 + i);
      data.columns.forEach((column, colIndex) => {
        const cell = row.getCell(colIndex + 1);
        const cellValue = data.rows[i][column.key] as any;
        cell.value = cellValue ?? '';
        cell.alignment = { horizontal: 'left', vertical: 'top' };
        cell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        };
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
