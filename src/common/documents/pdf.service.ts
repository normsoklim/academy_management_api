import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

export interface InvoicePdfItem {
  description: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export interface InvoicePdfData {
  invoiceNumber: string;
  status: string;
  invoiceDate: string;
  dueDate: string | null;
  currency: string;
  billToName: string;
  billToEmail: string | null;
  billToPhone: string | null;
  notes: string | null;
  enrollmentNumber: string | null;
  courseName: string | null;
  batchName: string | null;
  membershipNumber: string | null;
  membershipPlanName: string | null;
  subscriptionNumber?: string | null;
  subscriptionPlanName?: string | null;
  items: InvoicePdfItem[];
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  outstandingAmount: string;
  isOverdue: boolean;
}

export interface ReceiptPdfData {
  receiptNumber: string;
  issuedAt: Date;
  payerName: string;
  amount: string;
  currency: string;
  paymentMethod: string;
  transactionReference: string | null;
  paymentNumber: string | null;
  paymentStatus: string | null;
  enrollmentNumber: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
}

/**
 * Generates invoice and receipt PDFs and stores them in private local
 * storage. Files are never served statically; controllers stream them only
 * after authentication, permission and data-scope checks pass.
 *
 * This service is intentionally independent from invoice/payment business
 * logic. Callers pass a plain snapshot of the document data.
 */
@Injectable()
export class PdfService {
  private getStorageRoot(): string {
    const configured = process.env.DOCUMENTS_STORAGE_DIR?.trim();

    return configured
      ? resolve(configured)
      : resolve(process.cwd(), 'storage', 'private', 'documents');
  }

  private resolveKey(relativeKey: string): string {
    if (!relativeKey || isAbsolute(relativeKey)) {
      throw new Error('Invalid document storage key.');
    }

    const root = this.getStorageRoot();
    const target = resolve(root, relativeKey);
    const rel = relative(root, target);

    if (rel.startsWith('..') || rel.includes(`..${sep}`)) {
      throw new Error('Invalid document storage key.');
    }

    return target;
  }

  async storeDocument(
    relativeKey: string,
    buffer: Buffer,
  ): Promise<string> {
    const target = this.resolveKey(relativeKey);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, buffer);
    return relativeKey;
  }

  async readDocument(relativeKey: string): Promise<Buffer | null> {
    try {
      return await readFile(this.resolveKey(relativeKey));
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 'ENOENT'
      ) {
        return null;
      }

      throw error;
    }
  }

  async generateInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
    return this.render((doc) => {
      const left = 50;
      const right = 545;

      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#111827')
        .text('A&A ACADEMY', left, 45);

      doc
        .fontSize(16)
        .text('INVOICE', left, 75);

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#4b5563')
        .text(`Invoice Number: ${data.invoiceNumber}`, left, 105)
        .text(`Invoice Date: ${data.invoiceDate}`)
        .text(`Due Date: ${data.dueDate ?? 'On demand'}`)
        .text(`Status: ${data.status}${data.isOverdue ? ' (overdue)' : ''}`);

      let y = 160;

      doc
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#111827')
        .text('Bill To', left, y);
      y += 16;

      doc.font('Helvetica').fontSize(10).fillColor('#111827');
      doc.text(data.billToName, left, y);
      y += 14;

      if (data.billToEmail) {
        doc.text(data.billToEmail, left, y);
        y += 14;
      }

      if (data.billToPhone) {
        doc.text(data.billToPhone, left, y);
        y += 14;
      }

      const contextLines = [
        data.enrollmentNumber ? `Enrollment: ${data.enrollmentNumber}` : null,
        data.courseName ? `Course: ${data.courseName}` : null,
        data.batchName ? `Batch: ${data.batchName}` : null,
        data.membershipNumber
          ? `Membership: ${data.membershipNumber}`
          : null,
        data.membershipPlanName
          ? `Plan: ${data.membershipPlanName}`
          : null,
        data.subscriptionNumber
          ? `Subscription: ${data.subscriptionNumber}`
          : null,
        data.subscriptionPlanName
          ? `Subscription Plan: ${data.subscriptionPlanName}`
          : null,
      ].filter((line): line is string => line !== null);

      if (contextLines.length > 0) {
        y += 6;
        doc.fontSize(9).fillColor('#4b5563');
        for (const line of contextLines) {
          doc.text(line, left, y);
          y += 13;
        }
      }

      y += 12;
      doc.moveTo(left, y).lineTo(right, y).strokeColor('#d1d5db').stroke();
      y += 12;

      const columns = {
        description: { x: 50, width: 225, align: 'left' as const },
        qty: { x: 285, width: 45, align: 'right' as const },
        unit: { x: 335, width: 70, align: 'right' as const },
        discount: { x: 410, width: 60, align: 'right' as const },
        line: { x: 475, width: 70, align: 'right' as const },
      };

      const drawRow = (
        values: {
          description: string;
          qty: string;
          unit: string;
          discount: string;
          line: string;
        },
        bold = false,
      ): void => {
        if (y > 735) {
          doc.addPage();
          y = 55;
        }

        doc
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9)
          .fillColor('#111827');

        doc.text(values.description, columns.description.x, y, {
          width: columns.description.width,
          align: columns.description.align,
        });
        doc.text(values.qty, columns.qty.x, y, {
          width: columns.qty.width,
          align: columns.qty.align,
        });
        doc.text(values.unit, columns.unit.x, y, {
          width: columns.unit.width,
          align: columns.unit.align,
        });
        doc.text(values.discount, columns.discount.x, y, {
          width: columns.discount.width,
          align: columns.discount.align,
        });
        doc.text(values.line, columns.line.x, y, {
          width: columns.line.width,
          align: columns.line.align,
        });

        y += 16;
      };

      drawRow(
        {
          description: 'Description',
          qty: 'Qty',
          unit: 'Unit Price',
          discount: 'Discount',
          line: 'Line Total',
        },
        true,
      );

      doc.moveTo(left, y - 4).lineTo(right, y - 4).strokeColor('#e5e7eb').stroke();

      for (const item of data.items) {
        drawRow({
          description: item.description,
          qty: item.quantity,
          unit: item.unitPrice,
          discount: item.discountAmount,
          line: item.lineTotal,
        });
      }

      if (y > 700) {
        doc.addPage();
        y = 55;
      }

      y += 10;
      doc.moveTo(left, y).lineTo(right, y).strokeColor('#d1d5db').stroke();
      y += 12;

      const totals: Array<[string, string, boolean]> = [
        ['Subtotal', data.subtotal, false],
        ['Discount', data.discountAmount, false],
        ['Tax', data.taxAmount, false],
        ['Total', data.totalAmount, true],
        ['Paid', data.paidAmount, false],
        ['Refunded', data.refundedAmount, false],
        ['Outstanding', data.outstandingAmount, true],
      ];

      for (const [label, value, bold] of totals) {
        doc
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(bold ? 10 : 9)
          .fillColor('#111827')
          .text(`${label}: ${data.currency} ${value}`, left, y, {
            width: right - left,
            align: 'right',
          });
        y += 16;
      }

      if (data.notes) {
        y += 10;
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#374151')
          .text('Notes', left, y);
        y += 13;
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#4b5563')
          .text(data.notes, left, y, { width: right - left });
      }
    });
  }

  async generateReceiptPdf(data: ReceiptPdfData): Promise<Buffer> {
    return this.render((doc) => {
      const left = 50;
      const right = 545;

      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#111827')
        .text('A&A ACADEMY', left, 45);

      doc.fontSize(16).text('PAYMENT RECEIPT', left, 75);

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#4b5563')
        .text(`Receipt Number: ${data.receiptNumber}`, left, 105)
        .text(`Date Received: ${this.formatDate(data.issuedAt)}`)
        .text(
          `Verification Status: ${
            data.voidedAt ? 'VOIDED' : 'Verified — payment received'
          }`,
        );

      let y = 165;
      doc.moveTo(left, y).lineTo(right, y).strokeColor('#d1d5db').stroke();
      y += 18;

      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#4b5563')
        .text('Amount Received', left, y);
      y += 18;
      doc
        .font('Helvetica-Bold')
        .fontSize(24)
        .fillColor('#111827')
        .text(`${data.currency} ${data.amount}`, left, y);
      y += 42;

      doc.moveTo(left, y).lineTo(right, y).strokeColor('#e5e7eb').stroke();
      y += 18;

      const rows: Array<[string, string]> = [
        ['Payer', data.payerName],
        ['Payment Method', data.paymentMethod.replace(/_/g, ' ')],
        ['Transaction Reference', data.transactionReference ?? '—'],
        ['Payment Number', data.paymentNumber ?? '—'],
        ['Enrollment Number', data.enrollmentNumber ?? '—'],
        ['Payment Status', data.paymentStatus ?? '—'],
      ];

      for (const [label, value] of rows) {
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#6b7280')
          .text(label, left, y);
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#111827')
          .text(value, 200, y, { width: right - 200 });
        y += 22;
      }

      if (data.voidedAt) {
        y += 10;
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#b91c1c')
          .text(`Voided At: ${this.formatDate(data.voidedAt)}`, left, y);
        y += 14;
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#4b5563')
          .text(`Reason: ${data.voidReason ?? '—'}`, left, y, {
            width: right - left,
          });
      }

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#6b7280')
        .text(
          'This receipt confirms that the payment above was successfully received and verified.',
          left,
          780,
          { width: right - left },
        );
    });
  }

  private formatDate(value: Date): string {
    return value.toISOString().slice(0, 10);
  }

  private render(
    draw: (doc: PDFKit.PDFDocument) => void,
  ): Promise<Buffer> {
    return new Promise<Buffer>((resolvePromise, rejectPromise) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        info: {
          Creator: 'A&A Academy Management System',
        },
      });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolvePromise(Buffer.concat(chunks)));
      doc.on('error', rejectPromise);

      draw(doc);
      doc.end();
    });
  }
}
