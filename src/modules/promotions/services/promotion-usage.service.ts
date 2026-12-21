import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { Promotion } from '../entities/promotion.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';

export interface ReservePromotionInput {
  promotionId: string;
  userId: string;
  enrollmentId: string;
  discountAmount: string;
}

/** Outcome of applying a reserved usage after a verified successful payment. */
export interface PromotionUsageApplyResult {
  /** The usage status after the operation. `null` when no usage exists. */
  status: PromotionUsageStatus | null;
  /**
   * True when the payment succeeded but the reservation had already been
   * released (e.g. the enrollment was cancelled/expired before the late
   * callback). The usage must NOT be silently revived; the caller records a
   * reconciliation/manual-review audit event instead.
   */
  requiresReconciliation: boolean;
}

/** Statuses that consume promotion capacity. RELEASED rows do not. */
const CONSUMING_USAGE_STATUSES = [
  PromotionUsageStatus.RESERVED,
  PromotionUsageStatus.APPLIED,
];

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class PromotionUsageService {
  constructor(private readonly auditLogsService: AuditLogsService) {}
  /**
   * Reserves one use of a promotion inside the caller's enrollment
   * transaction. The promotion row is locked before limits are counted so
   * concurrent enrollments for the same promotion are serialized and cannot
   * both take the last remaining use.
   *
   * Always pass the `EntityManager` of the transaction that creates the
   * enrollment. Calling this with an unrelated manager/transaction would allow
   * the reservation and the enrollment to commit independently.
   */
  async reserve(
    manager: EntityManager,
    input: ReservePromotionInput,
  ): Promise<PromotionUsage> {
    const promotionRepository = manager.getRepository(Promotion);
    const usageRepository = manager.getRepository(PromotionUsage);

    // Lock the promotion row to serialize reservations for this promotion.
    // The batch row is locked before the enrollment is created; this keeps the
    // global lock order consistent (batch -> promotion -> enrollment).
    const promotion = await promotionRepository
      .createQueryBuilder('promotion')
      .setLock('pessimistic_write')
      .where('promotion.id = :promotionId', {
        promotionId: input.promotionId,
      })
      .getOne();

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    if (promotion.status !== PromotionStatus.ACTIVE) {
      throw new ConflictException('Promotion is not active.');
    }

    const now = new Date();

    if (promotion.startAt && new Date(promotion.startAt) > now) {
      throw new ConflictException('Promotion has not started.');
    }

    if (promotion.endAt && new Date(promotion.endAt) <= now) {
      throw new ConflictException('Promotion has expired.');
    }

    // A reservation for this enrollment must not already exist.
    const existingUsage = await usageRepository.findOne({
      where: {
        enrollmentId: input.enrollmentId,
      },
    });

    if (existingUsage) {
      throw new ConflictException(
        'Promotion usage already exists for this enrollment.',
      );
    }

    // RESERVED and APPLIED both consume the promotion's capacity.
    const totalUsed = await usageRepository
      .createQueryBuilder('usage')
      .where('usage.promotionId = :promotionId', {
        promotionId: promotion.id,
      })
      .andWhere('usage.status IN (:...statuses)', {
        statuses: CONSUMING_USAGE_STATUSES,
      })
      .getCount();

    if (
      promotion.usageLimit !== null &&
      promotion.usageLimit !== undefined &&
      totalUsed >= promotion.usageLimit
    ) {
      throw new ConflictException(
        'Promotion usage limit has been reached.',
      );
    }

    // Enforce the per-user usage limit, including pending reservations.
    if (
      promotion.usageLimitPerUser !== null &&
      promotion.usageLimitPerUser !== undefined
    ) {
      const userUsed = await usageRepository
        .createQueryBuilder('usage')
        .where('usage.promotionId = :promotionId', {
          promotionId: promotion.id,
        })
        .andWhere('usage.userId = :userId', {
          userId: input.userId,
        })
        .andWhere('usage.status IN (:...statuses)', {
          statuses: CONSUMING_USAGE_STATUSES,
        })
        .getCount();

      if (userUsed >= promotion.usageLimitPerUser) {
        throw new ConflictException(
          'You have reached this promotion usage limit.',
        );
      }
    }

    const usage = usageRepository.create({
      promotionId: promotion.id,
      userId: input.userId,
      enrollmentId: input.enrollmentId,
      status: PromotionUsageStatus.RESERVED,
      discountAmount: input.discountAmount,
      reservedAt: now,
      appliedAt: null,
      releasedAt: null,
    });

    let saved: PromotionUsage;

    try {
      saved = await usageRepository.save(usage);
    } catch (error) {
      // The partial unique index is the final guard against two reservations
      // racing for the same enrollment.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Promotion usage already exists for this enrollment.',
        );
      }

      throw error;
    }

    await this.auditLogsService.record(
      {
        actorUserId: input.userId,
        action: 'PROMOTION_USAGE_RESERVED',
        entityType: 'PROMOTION_USAGE',
        entityId: saved.id,
        description: 'Promotion usage reserved for enrollment.',
        metadata: {
          promotionId: saved.promotionId,
          enrollmentId: saved.enrollmentId,
          discountAmount: saved.discountAmount,
        },
      },
      manager,
    );

    return saved;
  }

  /**
   * Marks a reservation as consumed after a verified successful payment.
   *
   * Idempotent: an already APPLIED row is left unchanged. A RELEASED reservation
   * is never revived: the payment is treated as a late payment that requires
   * reconciliation/manual review (the caller records an audit event and keeps
   * the usage RELEASED rather than silently applying it).
   *
   * Returns the resulting status and whether reconciliation is required so the
   * caller can decide how to surface the late payment.
   */
  async apply(
    manager: EntityManager,
    enrollmentId: string,
  ): Promise<PromotionUsageApplyResult> {
    const repository = manager.getRepository(PromotionUsage);

    const usage = await repository.findOne({
      where: { enrollmentId },
      lock: { mode: 'pessimistic_write' },
    });

    // No promotion was used for this enrollment.
    if (!usage) {
      return { status: null, requiresReconciliation: false };
    }

    // The reservation was already released (e.g. the enrollment was cancelled
    // or expired before this late success callback). Do NOT silently apply it.
    if (usage.status === PromotionUsageStatus.RELEASED) {
      return { status: PromotionUsageStatus.RELEASED, requiresReconciliation: true };
    }

    // Idempotent: repeated successful payment webhooks do not reapply.
    if (usage.status === PromotionUsageStatus.APPLIED) {
      return { status: PromotionUsageStatus.APPLIED, requiresReconciliation: false };
    }

    usage.status = PromotionUsageStatus.APPLIED;
    usage.appliedAt = new Date();

    const saved = await repository.save(usage);

    await this.auditLogsService.record(
      {
        actorUserId: null,
        action: 'PROMOTION_USAGE_APPLIED',
        entityType: 'PROMOTION_USAGE',
        entityId: saved.id,
        description: 'Promotion usage applied after a verified successful payment.',
        metadata: {
          promotionId: saved.promotionId,
          enrollmentId: saved.enrollmentId,
          discountAmount: saved.discountAmount,
        },
      },
      manager,
    );

    return { status: PromotionUsageStatus.APPLIED, requiresReconciliation: false };
  }

  /**
   * Releases a reservation when an unpaid enrollment is cancelled or expires.
   * Idempotent: repeated cancellation/expiry runs leave a RELEASED row alone.
   *
   * An APPLIED usage is never released here: once payment succeeded the slot
   * is consumed. Refund/reversal policy is handled separately.
   *
   * Cancelling an enrollment that was already confirmed (not just an unpaid
   * pending one) is refused by the caller; this method additionally keeps an
   * APPLIED row unchanged even if called directly.
   */
  async release(
    manager: EntityManager,
    enrollmentId: string,
  ): Promise<void> {
    const repository = manager.getRepository(PromotionUsage);

    const usage = await repository.findOne({
      where: { enrollmentId },
      lock: { mode: 'pessimistic_write' },
    });

    if (
      !usage ||
      usage.status === PromotionUsageStatus.RELEASED ||
      usage.status === PromotionUsageStatus.APPLIED
    ) {
      return;
    }

    usage.status = PromotionUsageStatus.RELEASED;
    usage.releasedAt = new Date();

    const saved = await repository.save(usage);

    await this.auditLogsService.record(
      {
        actorUserId: null,
        action: 'PROMOTION_USAGE_RELEASED',
        entityType: 'PROMOTION_USAGE',
        entityId: saved.id,
        description: 'Promotion usage released (unpaid cancellation or expiry).',
        metadata: {
          promotionId: saved.promotionId,
          enrollmentId: saved.enrollmentId,
          discountAmount: saved.discountAmount,
        },
      },
      manager,
    );
  }
}
