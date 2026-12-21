import { ConflictException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

import { EnrollmentDiscountSnapshot } from '../entities/enrollment-discount-snapshot.entity.js';
import { DiscountCalculationResult } from '../interfaces/discount-candidate.interface.js';
import { DiscountType } from '../enums/discount-type.enum.js';

export interface CreateDiscountSnapshotInput {
  enrollmentId: string;
  result: DiscountCalculationResult;
}

@Injectable()
export class EnrollmentDiscountSnapshotService {
  /**
   * Persists the historical pricing decision for one enrollment inside the
   * caller's transaction. The snapshot is immutable: later edits to the
   * promotion never rewrite an existing enrollment's price.
   */
  async create(
    manager: EntityManager,
    input: CreateDiscountSnapshotInput,
  ): Promise<EnrollmentDiscountSnapshot> {
    const repository = manager.getRepository(
      EnrollmentDiscountSnapshot,
    );

    const existing = await repository.findOne({
      where: { enrollmentId: input.enrollmentId },
    });

    if (existing) {
      throw new ConflictException(
        'Discount snapshot already exists for this enrollment.',
      );
    }

    const result = input.result;

    const snapshot = repository.create({
      enrollmentId: input.enrollmentId,

      promotionId: result.promotionId,
      discountSource: result.discountSource,

      // The snapshot columns are NOT NULL even when no discount won, so a
      // source of NONE stores explicit placeholders instead of nulls.
      promotionName: result.promotionName ?? 'No discount applied',
      promotionCode: result.promotionCode,

      discountType: result.discountType ?? DiscountType.NONE,
      discountValue: result.discountValue ?? '0.00',

      originalAmount: result.originalAmount,
      discountAmount: result.discountAmount,
      finalAmount: result.finalAmount,

      currency: result.currency,
      calculationDetails: result.calculationDetails,
    });

    try {
      return await repository.save(snapshot);
    } catch (error) {
      // The unique index is the final authority against concurrent duplicate
      // snapshot writes.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Discount snapshot already exists for this enrollment.',
        );
      }

      throw error;
    }
  }
}
