import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import {
  PdfService,
  ReceiptPdfData,
} from '../../common/documents/pdf.service.js';
import { PaymentReceipt } from './entities/payment-receipt.entity.js';

@Injectable()
export class ReceiptsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly dataScopeService: DataScopeService,
    private readonly pdfService: PdfService,
  ) {}

  private async assertRecordScope(
    actorUserId: string,
    receipt: PaymentReceipt,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'receipts.read',
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      const studentUserId =
        receipt.payment?.enrollment?.student?.userId ?? null;

      if (studentUserId && studentUserId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this receipt.',
      );
    }

    // Trainers (ASSIGNED) and any other non-financial scope must not access
    // payment receipts.
    throw new ForbiddenException(
      'You do not have access to this receipt.',
    );
  }

  async findOne(
    id: string,
    actorUserId: string,
  ): Promise<PaymentReceipt> {
    const receipt = await this.dataSource
      .getRepository(PaymentReceipt)
      .findOne({
        where: { id },
        relations: {
          payment: {
            enrollment: { student: true },
            invoice: true,
          },
        },
      });

    if (!receipt) {
      throw new NotFoundException('Receipt not found.');
    }

    await this.assertRecordScope(actorUserId, receipt);

    return receipt;
  }

  async findByPayment(
    paymentId: string,
    actorUserId: string,
  ): Promise<PaymentReceipt> {
    const receipt = await this.dataSource
      .getRepository(PaymentReceipt)
      .findOne({
        where: { paymentId },
        relations: {
          payment: {
            enrollment: { student: true },
            invoice: true,
          },
        },
      });

    if (!receipt) {
      throw new NotFoundException('Receipt not found.');
    }

    await this.assertRecordScope(actorUserId, receipt);

    return receipt;
  }

  async getPdf(
    id: string,
    actorUserId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const receipt = await this.findOne(id, actorUserId);

    const data: ReceiptPdfData = {
      receiptNumber: receipt.receiptNumber,
      issuedAt: receipt.issuedAt,
      payerName: receipt.payerName,
      amount: receipt.amount,
      currency: receipt.currency,
      paymentMethod: receipt.paymentMethod,
      transactionReference: receipt.transactionReference,
      paymentNumber: receipt.payment?.paymentNumber ?? null,
      paymentStatus: receipt.payment?.status ?? null,
      enrollmentNumber:
        receipt.payment?.enrollment?.enrollmentNumber ?? null,
      voidedAt: receipt.voidedAt,
      voidReason: receipt.voidReason,
    };

    const buffer = await this.pdfService.generateReceiptPdf(data);
    const storageKey = `receipts/${receipt.id}.pdf`;

    await this.pdfService.storeDocument(storageKey, buffer);

    if (receipt.pdfUrl !== storageKey) {
      const repository = this.dataSource.getRepository(PaymentReceipt);
      receipt.pdfUrl = storageKey;
      await repository.save(receipt);
    }

    return {
      buffer,
      filename: `${receipt.receiptNumber}.pdf`,
    };
  }
}
