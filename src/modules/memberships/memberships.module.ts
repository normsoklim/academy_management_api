import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MembershipPlan } from './entities/membership-plan.entity.js';
import { MembershipBenefit } from './entities/membership-benefit.entity.js';
import { MembershipPlanBenefit } from './entities/membership-plan-benefit.entity.js';
import { StudentMembership } from './entities/student-membership.entity.js';
import { MembershipStatusHistory } from './entities/membership-status-history.entity.js';

import { MembershipsController } from './memberships.controller.js';
import { MembershipPlansController } from './membership-plans.controller.js';

import { MembershipsService } from './memberships.service.js';
import { MembershipPlansService } from './membership-plans.service.js';
import { MembershipExpirationService } from './membership-expiration.service.js';

import { PermissionsModule } from '../permissions/permissions.module.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { InvoicesModule } from '../invoices/invoices.module.js';
import { Student } from '../students/entities/student.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MembershipPlan,
      MembershipBenefit,
      MembershipPlanBenefit,
      StudentMembership,
      MembershipStatusHistory,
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
    MembershipsController,
    MembershipPlansController,
  ],
  providers: [
    MembershipsService,
    MembershipPlansService,
    MembershipExpirationService,
  ],
  exports: [
    MembershipsService,
    MembershipPlansService,
  ],
})
export class MembershipsModule {}
