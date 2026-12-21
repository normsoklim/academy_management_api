import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Promotion } from './entities/promotion.entity.js';
import { PromotionGroupTier } from './entities/promotion-group-tier.entity.js';
import { PromotionUsage } from './entities/promotion-usage.entity.js';
import { PromotionCourse } from './entities/promotion-course.entity.js';
import { PromotionCategory } from './entities/promotion-category.entity.js';
import { PromotionBatch } from './entities/promotion-batch.entity.js';
import { EnrollmentDiscountSnapshot } from './entities/enrollment-discount-snapshot.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { PromotionsController } from './promotions.controller.js';
import { PromotionsService } from './promotions.service.js';
import { DiscountCalculationService } from './services/discount-calculation.service.js';
import { PromotionUsageService } from './services/promotion-usage.service.js';
import { EnrollmentDiscountSnapshotService } from './services/enrollment-discount-snapshot.service.js';
import { PromotionUsageReportService } from './services/promotion-usage-report.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

/**
 * Promotion & Discount Management module.
 *
 * Step 9.12.4 registers the promotion management controller and service.
 * Step 9.12.5 adds the discount calculation engine and price preview endpoint.
 * Step 9.12.6 adds transaction-safe usage reservation and discount snapshots.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Promotion,
      PromotionGroupTier,
      PromotionUsage,
      PromotionCourse,
      PromotionCategory,
      PromotionBatch,
      EnrollmentDiscountSnapshot,
      Batch,
      StudentMembership,
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [PromotionsController],
  providers: [
    PromotionsService,
    DiscountCalculationService,
    PromotionUsageService,
    EnrollmentDiscountSnapshotService,
    PromotionUsageReportService,
  ],
  exports: [
    PromotionsService,
    DiscountCalculationService,
    PromotionUsageService,
    EnrollmentDiscountSnapshotService,
    TypeOrmModule,
  ],
})
export class PromotionsModule {}
