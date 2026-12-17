import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PaymentReceipt } from './entities/payment-receipt.entity.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { ReceiptsController } from './receipts.controller.js';
import { ReceiptsService } from './receipts.service.js';

import { PermissionsModule } from '../permissions/permissions.module.js';
import { PdfService } from '../../common/documents/pdf.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([PaymentReceipt, Payment, UserRole]),
    PermissionsModule,
  ],
  controllers: [ReceiptsController],
  providers: [ReceiptsService, PdfService],
  exports: [ReceiptsService],
})
export class ReceiptsModule {}
