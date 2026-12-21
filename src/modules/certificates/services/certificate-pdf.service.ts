import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

import { PdfService } from '../../../common/documents/pdf.service.js';
import { CertificateQrService } from './certificate-qr.service.js';

export interface CertificatePdfData {
  certificateNumber: string;
  studentName: string;
  courseTitle: string;
  batchCode?: string | null;
  completionDate: Date;
  issuedAt: Date;
  verificationUrl: string;
  expiresAt?: Date | null;
}

@Injectable()
export class CertificatePdfService {
  constructor(
    private readonly pdfService: PdfService,
    private readonly qrService: CertificateQrService,
  ) {}

  async generateCertificatePdf(data: CertificatePdfData): Promise<Buffer> {
    const qrDataUrl = await this.qrService.generateQrCode(
      data.verificationUrl.split('/').pop()!,
    );

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 60,
        info: {
          Title: `Certificate - ${data.certificateNumber}`,
          Creator: 'A&A Academy Management System',
          Author: 'A&A Academy',
        },
      });

      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width;
      const pageHeight = doc.page.height;
      const left = 60;
      const right = pageWidth - 60;

      // Header - Academy branding
      doc
        .font('Helvetica-Bold')
        .fontSize(24)
        .fillColor('#1a2e4a')
        .text('A&A ACADEMY', left, 60, { align: 'center' });

      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .fillColor('#1a2e4a')
        .text('CERTIFICATE', left, 95, { align: 'center' });

      doc
        .font('Helvetica')
        .fontSize(12)
        .fillColor('#6b7280')
        .text('OF COMPLETION', left, 125, { align: 'center' });

      // Divider line
      doc.moveTo(left, 145).lineTo(right, 145).strokeColor('#d1d5db').stroke();

      // Body text
      doc
        .font('Helvetica')
        .fontSize(11)
        .fillColor('#1f2937')
        .text(
          'This certificate is proudly presented to',
          left,
          165,
          { align: 'center' },
        );

      // Student name
      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .fillColor('#1a2e4a')
        .text(data.studentName, left, 190, { align: 'center' });

      doc
        .font('Helvetica')
        .fontSize(11)
        .fillColor('#1f2937')
        .text(
          'For successfully completing',
          left,
          240,
          { align: 'center' },
        );

      // Course title
      doc
        .font('Helvetica-Bold')
        .fontSize(14)
        .fillColor('#1a2e4a')
        .text(data.courseTitle, left, 265, { align: 'center' });

      // Details section
      let y = 330;
      const detailLeft = left;
      const detailRight = right;

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#6b7280')
        .text('Certificate Number:', detailLeft, y);
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#1f2937')
        .text(data.certificateNumber, detailLeft + 140, y, {
          width: detailRight - detailLeft - 140,
        });

      y += 22;
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#6b7280')
        .text('Completion Date:', detailLeft, y);
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#1f2937')
        .text(data.completionDate.toISOString().slice(0, 10), detailLeft + 140, y, {
          width: detailRight - detailLeft - 140,
        });

      y += 22;
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#6b7280')
        .text('Date Issued:', detailLeft, y);
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#1f2937')
        .text(data.issuedAt.toISOString().slice(0, 10), detailLeft + 140, y, {
          width: detailRight - detailLeft - 140,
        });

      if (data.batchCode) {
        y += 22;
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#6b7280')
          .text('Batch Code:', detailLeft, y);
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#1f2937')
          .text(data.batchCode, detailLeft + 140, y, {
            width: detailRight - detailLeft - 140,
          });
      }

      if (data.expiresAt) {
        y += 22;
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#6b7280')
          .text('Expires On:', detailLeft, y);
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#1f2937')
          .text(data.expiresAt.toISOString().slice(0, 10), detailLeft + 140, y, {
            width: detailRight - detailLeft - 140,
          });
      }

      // QR code section
      const qrY = y + 40;
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#6b7280')
        .text('Scan to verify:', left, qrY);

      // Add QR code image
      doc.image(qrDataUrl, left, qrY + 12, { width: 100, height: 100 });

      // Verification URL text under QR code
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#6b7280')
        .text(data.verificationUrl, left, qrY + 115, {
          width: 100,
          align: 'center',
          lineBreak: true,
        });

      // Signature section
      const sigY = qrY + 150;
      doc.moveTo(left, sigY).lineTo(right, sigY).strokeColor('#d1d5db').stroke();

      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#1f2937')
        .text('Authorized Signature', left, sigY + 12, {
          width: 200,
        });

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#6b7280')
        .text('A&A Academy Administration', left, sigY + 28, {
          width: 200,
        });

      doc.end();
    });
  }

  async storeCertificatePdf(
    certificateNumber: string,
    buffer: Buffer,
  ): Promise<string> {
    const relativeKey = `certificates/${certificateNumber}.pdf`;
    return this.pdfService.storeDocument(relativeKey, buffer);
  }

  async readCertificatePdf(relativeKey: string): Promise<Buffer | null> {
    return this.pdfService.readDocument(relativeKey);
  }
}
