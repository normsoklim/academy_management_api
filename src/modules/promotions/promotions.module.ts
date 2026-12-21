import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Promotion } from './entities/promotion.entity.js';
import { PromotionGroupTier } from './entities/promotion-group-tier.entity.js';
import { PromotionUsage } from './entities/promotion-usage.entity.js';
import { PromotionCourse } from './entities/promotion-course.entity.js';
import { PromotionCategory } from './entities/promotion-category.entity.js';
import { PromotionBatch } from './entities/promotion-batch.entity.js';
import { EnrollmentDiscountSnapshot } from './entities/enrollment-discount-snapshot.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { PromotionsController } from './promotions.controller.js';
import { PromotionsService } from './promotions.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

/**
 * Promotion & Discount Management module.
 *
 * Step 9.12.4 registers the promotion management controller and service.
 * The discount calculation engine is added in Step 9.12.5.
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
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [PromotionsController],
  providers: [PromotionsService],
  exports: [PromotionsService, TypeOrmModule],
})
export class PromotionsModule {}
