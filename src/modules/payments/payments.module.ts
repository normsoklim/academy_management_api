import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';

import { Payment } from './entities/payment.entity.js';
import { PaymentStatusHistory } from './entities/payment-status-history.entity.js';
import { PaymentRefund } from './entities/payment-refund.entity.js';
import { PaymentRefundStatusHistory } from './entities/payment-refund-status-history.entity.js';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { PaymentReceipt } from '../receipts/entities/payment-receipt.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { PaymentsController } from './payments.controller.js';
import { RefundsController } from './refunds.controller.js';
import { PaywayController } from './payway.controller.js';
import { PaymentWebhookController } from './webhooks/payment-webhook.controller.js';
import { PaymentWebhookService } from './webhooks/payment-webhook.service.js';
import { BakongQrService } from './bakong-qr.service.js';


import { PaymentsService } from './payments.service.js';
import { RefundsService } from './refunds.service.js';
import { PaymentProviderRegistry } from './providers/payment-provider.registry.js';
import { BakongPaymentProvider } from './providers/bakong-payment.provider.js';
import { ManualPaymentProvider } from './providers/manual-payment.provider.js';
import { AbaPaywayGatewayService } from './providers/aba-payway.gateway.service.js';
import { AbaPaywayProvider } from './providers/aba-payway.provider.js';
import { PaywayHashService } from './providers/payway-hash.service.js';
import { PaywayVerificationService } from './providers/payway-verification.service.js';
import { PaywayCallbackService } from './providers/payway-callback.service.js';
import { PaymentVerificationProcessor } from './jobs/payment-verification.processor.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { MembershipsModule } from '../memberships/memberships.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { BakongModule } from './bakong/bakong.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Payment,
      PaymentStatusHistory,
      PaymentRefund,
      PaymentRefundStatusHistory,
      Enrollment,
      PaymentReceipt,
      // UserRole is required so PermissionsGuard (which needs
      // UserRoleRepository) can resolve its dependencies in this module.
      UserRole,
    ]),
    BullModule.registerQueue({
      name: 'payment-verification',
    }),
    BakongModule,
    InvoicesModule,
    MembershipsModule,
    SubscriptionsModule,
    PromotionsModule,
    // forwardRef because PermissionsModule <-> AuditLogsModule already form a
    // circular dependency; importing both here keeps the graph resolvable.
    forwardRef(() => AuditLogsModule),
    forwardRef(() => PermissionsModule),
  ],
  controllers: [
    PaymentsController,
    RefundsController,
    PaywayController,
    PaymentWebhookController,
  ],
  providers: [
    PaymentsService,
    RefundsService,
    PaymentProviderRegistry,
    BakongPaymentProvider,
    ManualPaymentProvider,
    AbaPaywayGatewayService,
    AbaPaywayProvider,
    PaywayHashService,
    PaywayVerificationService,
    PaywayCallbackService,
    PaymentWebhookService,
    BakongQrService,
    PaymentVerificationProcessor,
  ],
  exports: [PaymentsService, RefundsService, BakongQrService, AbaPaywayGatewayService, PaywayHashService],
})
export class PaymentsModule {}
