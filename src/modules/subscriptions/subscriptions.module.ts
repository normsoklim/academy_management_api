import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { SubscriptionPlanFeature } from './entities/subscription-plan-feature.entity.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionBillingCycle } from './entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatusHistory } from './entities/subscription-status-history.entity.js';

import { SubscriptionPlansController } from './subscription-plans.controller.js';
import { SubscriptionsController } from './subscriptions.controller.js';

import { SubscriptionPlansService } from './subscription-plans.service.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { SubscriptionBillingService } from './subscription-billing.service.js';

import { PermissionsModule } from '../permissions/permissions.module.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { Student } from '../students/entities/student.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubscriptionPlan,
      SubscriptionPlanFeature,
      Subscription,
      SubscriptionBillingCycle,
      SubscriptionStatusHistory,
      Student,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    PermissionsModule,
    AuditLogsModule,
    InvoicesModule,
  ],
  controllers: [
    SubscriptionPlansController,
    SubscriptionsController,
  ],
  providers: [
    SubscriptionPlansService,
    SubscriptionsService,
    SubscriptionBillingService,
  ],
  exports: [
    SubscriptionPlansService,
    SubscriptionsService,
    SubscriptionBillingService,
  ],
})
export class SubscriptionsModule {}
