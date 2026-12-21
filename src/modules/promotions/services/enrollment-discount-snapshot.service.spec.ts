import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { EnrollmentDiscountSnapshot } from '../entities/enrollment-discount-snapshot.entity.js';
import { DiscountSource } from '../enums/discount-source.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';
import type { DiscountCalculationResult } from '../interfaces/discount-candidate.interface.js';
import { EnrollmentDiscountSnapshotService } from './enrollment-discount-snapshot.service.js';

const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';
const PROMOTION_ID = '22222222-2222-4222-8222-222222222222';

function buildResult(
  overrides: Partial<DiscountCalculationResult> = {},
): DiscountCalculationResult {
  return {
    originalAmount: '200.00',
    discountAmount: '40.00',
    finalAmount: '160.00',
    currency: 'USD',
    discountSource: DiscountSource.PROMOTION,
    promotionId: PROMOTION_ID,
    promotionName: 'Early Bird',
    promotionCode: 'EARLY20',
    discountType: DiscountType.PERCENTAGE,
    discountValue: '20',
    calculationDetails: {
      rule: 'HIGHEST_DISCOUNT_WINS',
      selected: { promotionId: PROMOTION_ID },
    },
    ...overrides,
  };
}

function setupSnapshotService(options: {
  existing?: Partial<EnrollmentDiscountSnapshot> | null;
  saveError?: unknown;
} = {}) {
  const repository = {
    findOne: vi.fn().mockResolvedValue(options.existing ?? null),
    create: vi.fn((input: Partial<EnrollmentDiscountSnapshot>) => ({
      id: 'snapshot-1',
      ...input,
    })),
    save: vi.fn(async (snapshot: EnrollmentDiscountSnapshot) => {
      if (options.saveError) {
        throw options.saveError;
      }

      return snapshot;
    }),
  };
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity !== EnrollmentDiscountSnapshot) {
        throw new Error('Unexpected repository requested.');
      }

      return repository;
    }),
  } as unknown as EntityManager;

  return { manager, repository };
}

describe('EnrollmentDiscountSnapshotService', () => {
  const service = new EnrollmentDiscountSnapshotService();

  it('persists the winning promotion discount snapshot for an enrollment', async () => {
    const { manager, repository } = setupSnapshotService();
    const result = buildResult();

    const snapshot = await service.create(manager, {
      enrollmentId: ENROLLMENT_ID,
      result,
    });

    expect(repository.findOne).toHaveBeenCalledWith({
      where: { enrollmentId: ENROLLMENT_ID },
    });
    expect(repository.create).toHaveBeenCalledWith({
      enrollmentId: ENROLLMENT_ID,
      promotionId: PROMOTION_ID,
      discountSource: DiscountSource.PROMOTION,
      promotionName: 'Early Bird',
      promotionCode: 'EARLY20',
      discountType: DiscountType.PERCENTAGE,
      discountValue: '20',
      originalAmount: '200.00',
      discountAmount: '40.00',
      finalAmount: '160.00',
      currency: 'USD',
      calculationDetails: result.calculationDetails,
    });
    expect(snapshot).toMatchObject({
      enrollmentId: ENROLLMENT_ID,
      promotionId: PROMOTION_ID,
      discountSource: DiscountSource.PROMOTION,
      discountAmount: '40.00',
      finalAmount: '160.00',
    });
  });

  it('records explicit placeholder values when no discount won', async () => {
    const { manager, repository } = setupSnapshotService();
    const result = buildResult({
      originalAmount: '200.00',
      discountAmount: '0.00',
      finalAmount: '200.00',
      discountSource: DiscountSource.NONE,
      promotionId: null,
      promotionName: null,
      promotionCode: null,
      discountType: null,
      discountValue: null,
      calculationDetails: {
        rule: 'HIGHEST_DISCOUNT_WINS',
        selected: null,
        candidates: [],
      },
    });

    await service.create(manager, { enrollmentId: ENROLLMENT_ID, result });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        enrollmentId: ENROLLMENT_ID,
        promotionId: null,
        discountSource: DiscountSource.NONE,
        promotionName: 'No discount applied',
        promotionCode: null,
        discountType: DiscountType.NONE,
        discountValue: '0.00',
        discountAmount: '0.00',
        finalAmount: '200.00',
      }),
    );
  });

  it('rejects a duplicate snapshot for the same enrollment', async () => {
    const { manager, repository } = setupSnapshotService({
      existing: { id: 'existing', enrollmentId: ENROLLMENT_ID },
    });

    await expect(
      service.create(manager, {
        enrollmentId: ENROLLMENT_ID,
        result: buildResult(),
      }),
    ).rejects.toThrow(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('translates a concurrent unique-constraint violation into ConflictException', async () => {
    const { manager } = setupSnapshotService({
      saveError: Object.assign(new Error('duplicate key'), { code: '23505' }),
    });

    await expect(
      service.create(manager, {
        enrollmentId: ENROLLMENT_ID,
        result: buildResult(),
      }),
    ).rejects.toThrow(ConflictException);
  });
});
