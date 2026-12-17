import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Invoice } from './entities/invoice.entity.js';
import { InvoiceItem } from './entities/invoice-item.entity.js';
import { InvoiceStatusHistory } from './entities/invoice-status-history.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { InvoicesController } from './invoices.controller.js';
import { InvoicesService } from './invoices.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { PdfService } from '../../common/documents/pdf.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Invoice,
      InvoiceItem,
      InvoiceStatusHistory,
      Enrollment,
      Student,
      StudentMembership,
      Subscription,
      SubscriptionBillingCycle,
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [InvoicesController],
  providers: [InvoicesService, PdfService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
