import PDFDocument from 'pdfkit';

import { ReportExportData } from '../interfaces/report-export.interface.js';

export class PdfExportGenerator {
  generate(data: ReportExportData): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const chunks: Buffer[] = [];

        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => {
          resolve(Buffer.concat(chunks));
        });
        doc.on('error', reject);

        // Title
        doc.fontSize(18).font('Helvetica-Bold').text(data.title, {
          align: 'center',
        });
        doc.moveDown(0.5);

        // Generation date
        doc.fontSize(10).font('Helvetica-Oblique').text(
          `Generated: ${data.generatedAt.toLocaleString()}`,
          { align: 'center' }
        );
        doc.moveDown(0.5);

        // Filters
        if (data.filters && Object.keys(data.filters).length > 0) {
          const filterStr = Object.entries(data.filters)
            .filter(([, v]) => v != null && v !== '')
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ');
          doc
            .fontSize(10)
            .font('Helvetica-Oblique')
            .text(`Filters: ${filterStr}`, { align: 'left' });
          doc.moveDown(0.5);
        }

        // Summary
        if (data.summary) {
          doc.fontSize(12).font('Helvetica-Bold').text('Summary', {
            align: 'left',
          });
          doc.moveDown(0.25);
          for (const [key, value] of Object.entries(data.summary)) {
            doc.fontSize(10).font('Helvetica').text(`${key}: ${value}`, {
              align: 'left',
            });
          }
          doc.moveDown(0.5);
        }

        // Table header
        doc.fontSize(10).font('Helvetica-Bold');
        const headers = data.columns.map((c) => c.header);
        const colWidths = data.columns.map(
          (c) => c.width ?? (doc.page.width - 100) / data.columns.length
        );
        let x = 50;
        const startY = doc.y;
        for (let i = 0; i < headers.length; i++) {
          doc.text(headers[i], x, startY, {
            width: colWidths[i],
            align: 'left',
          });
          x += colWidths[i];
        }
        doc.moveDown(0.5);

        // Table rows
        doc.fontSize(9).font('Helvetica');
        let rowY = doc.y;
        for (const row of data.rows) {
          x = 50;
          for (let i = 0; i < headers.length; i++) {
            const value = row[data.columns[i].key] ?? '';
            doc.text(String(value), x, rowY, {
              width: colWidths[i],
              align: 'left',
            });
            x += colWidths[i];
          }
          rowY += 18;
          if (rowY > doc.page.height - 100) {
            doc.addPage();
            rowY = 50;
            // Repeat header
            doc.fontSize(10).font('Helvetica-Bold');
            x = 50;
            for (let i = 0; i < headers.length; i++) {
              doc.text(headers[i], x, rowY, {
                width: colWidths[i],
                align: 'left',
              });
              x += colWidths[i];
            }
            rowY += 18;
            doc.fontSize(9).font('Helvetica');
          }
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}
