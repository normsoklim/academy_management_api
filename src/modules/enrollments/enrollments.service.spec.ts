import { ConflictException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { Enrollment } from './entities/enrollment.entity.js';
import { EnrollmentStatusHistory } from './entities/enrollment-status-history.entity.js';
import { EnrollmentStatus } from './enums/enrollment-status.enum.js';
import { EnrollmentsService } from './enrollments.service.js';
import { Student } from '../students/entities/student.entity.js';
import { StudentStatus } from '../students/enums/student-status.enum.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchStatus } from '../batches/enums/batch-status.enum.js';
import { Course } from '../courses/entities/course.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceItem } from '../invoices/entities/invoice-item.entity.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { PaymentStatusHistory } from '../payments/entities/payment-status-history.entity.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { DiscountSource } from '../promotions/enums/discount-source.enum.js';
import { DiscountType } from '../promotions/enums/discount-type.enum.js';
import type { DiscountCalculationResult } from '../promotions/interfaces/discount-candidate.interface.js';

const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_USER_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '44444444-4444-4444-8444-444444444444';
const BATCH_ID = '55555555-5555-4555-8555-555555555555';
const COURSE_ID = '66666666-6666-4666-8666-666666666666';
const PROMOTION_ID = '77777777-7777-4777-8777-777777777777';

function buildCalculation(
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

function setupService(repositories: {
  managerRepositories: Map<unknown, unknown>;
  topEnrollmentRepository?: Record<string, unknown>;
  topStudentRepository?: Record<string, unknown>;
  topBatchRepository?: Record<string, unknown>;
}) {
  const manager = {
    query: vi.fn().mockResolvedValue([{ sequence: '1' }]),
    getRepository: vi.fn((entity: unknown) => {
      const repository = repositories.managerRepositories.get(entity);

      if (!repository) {
        throw new Error('Unexpected repository requested.');
      }

      return repository;
    }),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(async (callback: (m: EntityManager) => unknown) =>
      callback(manager),
    ),
  };

  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };
  const dataScopeService = {
    requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
  };
  const discountCalculationService = {
    calculateForEnrollment: vi.fn(),
  };
  const promotionUsageService = {
    reserve: vi.fn().mockResolvedValue(undefined),
    release: vi.fn().mockResolvedValue(undefined),
  };
  const discountSnapshotService = {
    create: vi.fn().mockResolvedValue(undefined),
  };

  const enrollmentRepository = repositories.topEnrollmentRepository ?? {};
  const studentRepository = repositories.topStudentRepository ?? {};
  const batchRepository = repositories.topBatchRepository ?? {};
  const batchTrainerRepository = {};
  const historyRepository = {};

  const service = new EnrollmentsService(
    enrollmentRepository as never,
    studentRepository as never,
    batchRepository as never,
    batchTrainerRepository as never,
    historyRepository as never,
    dataSource as unknown as DataSource,
    auditLogsService as never,
    dataScopeService as never,
    discountCalculationService as never,
    promotionUsageService as never,
    discountSnapshotService as never,
  );

  return {
    service,
    manager,
    dataSource,
    auditLogsService,
    dataScopeService,
    discountCalculationService,
    promotionUsageService,
    discountSnapshotService,
  };
}

function setupCreate(options: {
  calculation?: DiscountCalculationResult;
  reserveError?: Error;
} = {}) {
  const calculation = options.calculation ?? buildCalculation();

  const student = {
    id: STUDENT_ID,
    userId: STUDENT_USER_ID,
    deletedAt: null,
    status: StudentStatus.ACTIVE,
  };
  const batch = {
    id: BATCH_ID,
    courseId: COURSE_ID,
    status: BatchStatus.UPCOMING,
    enrollmentStartDate: '2000-01-01',
    enrollmentEndDate: '2099-12-31',
    capacity: 10,
  };
  const course = {
    id: COURSE_ID,
    price: '200.00',
    currency: 'USD',
  };

  const enrollmentRepository = {
    count: vi.fn().mockResolvedValue(0),
    findOne: vi.fn().mockResolvedValue(null),
    create: vi.fn((input: Partial<Enrollment>) => ({ ...input })),
    save: vi.fn(async (enrollment: Partial<Enrollment>) => ({
      id: ENROLLMENT_ID,
      ...enrollment,
    })),
  };
  const historyRepository = {
    create: vi.fn((input: Partial<EnrollmentStatusHistory>) => ({ ...input })),
    save: vi.fn(async (row: Partial<EnrollmentStatusHistory>) => row),
  };
  const studentRepository = {
    findOne: vi.fn().mockResolvedValue(student),
  };
  const batchRepository = {
    findOne: vi.fn().mockResolvedValue(batch),
  };
  const courseRepository = {
    findOne: vi.fn().mockResolvedValue(course),
  };

  const invoiceRepository = {
    create: vi.fn((input: unknown) => ({ id: 'invoice-1', ...(input as object) })),
    save: vi.fn(async (row: unknown) => row),
  };
  const invoiceItemRepository = {
    create: vi.fn((input: unknown) => ({ ...(input as object) })),
    save: vi.fn(async (row: unknown) => row),
  };
  const paymentRepository = {
    create: vi.fn((input: unknown) => ({ id: 'payment-1', ...(input as object) })),
    save: vi.fn(async (row: unknown) => row),
  };
  const paymentHistoryRepository = {
    create: vi.fn((input: unknown) => ({ ...(input as object) })),
    save: vi.fn(async (row: unknown) => row),
  };

  const setup = setupService({
    managerRepositories: new Map<unknown, unknown>([
      [Enrollment, enrollmentRepository],
      [EnrollmentStatusHistory, historyRepository],
      [Student, studentRepository],
      [Batch, batchRepository],
      [Course, courseRepository],
      [Invoice, invoiceRepository],
      [InvoiceItem, invoiceItemRepository],
      [Payment, paymentRepository],
      [PaymentStatusHistory, paymentHistoryRepository],
    ]),
  });

  setup.discountCalculationService.calculateForEnrollment.mockResolvedValue(
    calculation,
  );

  if (options.reserveError) {
    setup.promotionUsageService.reserve.mockRejectedValue(
      options.reserveError,
    );
  }

  return {
    ...setup,
    calculation,
    enrollmentRepository,
    historyRepository,
    studentRepository,
    batchRepository,
    invoiceRepository,
    invoiceItemRepository,
    paymentRepository,
    paymentHistoryRepository,
  };
}

describe('EnrollmentsService promotion integration', () => {
  it('recalculates the discount server-side and reserves usage atomically during enrollment creation', async () => {
    const setup = setupCreate();
    const { service, manager, calculation } = setup;

    const result = await service.create(
      {
        studentId: STUDENT_ID,
        batchId: BATCH_ID,
        promoCode: 'early20',
        notes: 'Front desk enrollment',
        // A client trying to submit its own price/discount is ignored because
        // the DTO/service never reads it.
        discountAmount: '0.00',
      } as never,
      ACTOR_ID,
    );

    expect(setup.discountCalculationService.calculateForEnrollment).toHaveBeenCalledWith(
      manager,
      {
        userId: STUDENT_USER_ID,
        batchId: BATCH_ID,
        promoCode: 'early20',
        groupParticipantCount: undefined,
      },
    );
    expect(setup.enrollmentRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        enrollmentNumber: expect.stringMatching(/^ENR-\d{4}-000001$/),
        studentId: STUDENT_ID,
        batchId: BATCH_ID,
        status: EnrollmentStatus.PENDING,
        basePrice: '200.00',
        discountAmount: '40.00',
        finalPrice: '160.00',
        currency: 'USD',
        createdBy: ACTOR_ID,
      }),
    );
    expect(setup.promotionUsageService.reserve).toHaveBeenCalledWith(
      manager,
      {
        promotionId: PROMOTION_ID,
        userId: STUDENT_USER_ID,
        enrollmentId: ENROLLMENT_ID,
        discountAmount: '40.00',
      },
    );
    expect(setup.discountSnapshotService.create).toHaveBeenCalledWith(
      manager,
      {
        enrollmentId: ENROLLMENT_ID,
        result: calculation,
      },
    );
    expect(setup.historyRepository.save).toHaveBeenCalled();
    expect(setup.auditLogsService.record).toHaveBeenCalled();
    expect(result.enrollment).toMatchObject({
      id: ENROLLMENT_ID,
      discountAmount: '40.00',
      finalPrice: '160.00',
    });
    expect(result.payment).toMatchObject({
      id: 'payment-1',
      enrollmentId: ENROLLMENT_ID,
      amount: '160.00',
      currency: 'USD',
      status: 'pending',
      method: 'cash',
      provider: 'manual',
    });
  });

  it('creates no payment request when the discount reduces the price to zero', async () => {
    const calculation = buildCalculation({
      originalAmount: '200.00',
      discountAmount: '200.00',
      finalAmount: '0.00',
      discountSource: DiscountSource.PROMOTION,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: '200',
      calculationDetails: {
        rule: 'HIGHEST_DISCOUNT_WINS',
        selected: { promotionId: PROMOTION_ID },
      },
    });
    const setup = setupCreate({ calculation });

    const result = await setup.service.create(
      { studentId: STUDENT_ID, batchId: BATCH_ID, promoCode: 'EARLY20' },
      ACTOR_ID,
    );

    expect(result.enrollment.status).toBe(EnrollmentStatus.CONFIRMED);
    expect(result.enrollment.finalPrice).toBe('0.00');
    expect(result.payment).toBeNull();
    expect(setup.paymentRepository.create).not.toHaveBeenCalled();
    expect(setup.invoiceRepository.create).not.toHaveBeenCalled();
    expect(setup.promotionUsageService.reserve).toHaveBeenCalled();
    expect(setup.discountSnapshotService.create).toHaveBeenCalled();
  });

  it('saves a snapshot but does not reserve promotion usage when no promotion won', async () => {
    const calculation = buildCalculation({
      discountAmount: '20.00',
      finalAmount: '180.00',
      discountSource: DiscountSource.MEMBERSHIP,
      promotionId: null,
      promotionName: 'Membership benefit',
      promotionCode: null,
      discountType: DiscountType.PERCENTAGE,
      discountValue: '10',
      calculationDetails: {
        rule: 'HIGHEST_DISCOUNT_WINS',
        selected: { rule: 'MEMBERSHIP_10_PERCENT' },
        candidates: [],
      },
    });
    const setup = setupCreate({ calculation });

    await setup.service.create(
      { studentId: STUDENT_ID, batchId: BATCH_ID },
      ACTOR_ID,
    );

    expect(
      setup.promotionUsageService.reserve,
    ).not.toHaveBeenCalled();
    expect(setup.discountSnapshotService.create).toHaveBeenCalledWith(
      setup.manager,
      { enrollmentId: ENROLLMENT_ID, result: calculation },
    );
    expect(setup.enrollmentRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        discountAmount: '20.00',
        finalPrice: '180.00',
      }),
    );
  });

  it('does not save the snapshot or history when reservation fails, aborting the transaction', async () => {
    const setup = setupCreate({
      reserveError: new ConflictException('Promotion usage limit has been reached.'),
    });

    await expect(
      setup.service.create(
        { studentId: STUDENT_ID, batchId: BATCH_ID, promoCode: 'EARLY20' },
        ACTOR_ID,
      ),
    ).rejects.toThrow(ConflictException);

    expect(setup.promotionUsageService.reserve).toHaveBeenCalled();
    expect(setup.discountSnapshotService.create).not.toHaveBeenCalled();
    expect(setup.historyRepository.save).not.toHaveBeenCalled();
    expect(setup.auditLogsService.record).not.toHaveBeenCalled();
  });

  it('releases promotion usage when a pending unpaid enrollment is cancelled', async () => {
    const enrollment = {
      id: ENROLLMENT_ID,
      studentId: STUDENT_ID,
      batchId: BATCH_ID,
      status: EnrollmentStatus.PENDING,
    };
    const enrollmentRepository = {
      findOne: vi.fn().mockResolvedValue(enrollment),
      save: vi.fn(async (row: Enrollment) => row),
    };
    const studentRepository = {
      findOne: vi.fn().mockResolvedValue({ id: STUDENT_ID, userId: STUDENT_USER_ID }),
    };
    const historyRepository = {
      create: vi.fn((input: Partial<EnrollmentStatusHistory>) => ({ ...input })),
      save: vi.fn(async (row: Partial<EnrollmentStatusHistory>) => row),
    };
    const setup = setupService({
      managerRepositories: new Map<unknown, unknown>([
        [Enrollment, enrollmentRepository],
        [Student, studentRepository],
        [EnrollmentStatusHistory, historyRepository],
      ]),
    });

    const result = await setup.service.changeStatus(
      ENROLLMENT_ID,
      EnrollmentStatus.CANCELLED,
      ACTOR_ID,
      'Student withdrew',
    );

    expect(result.status).toBe(EnrollmentStatus.CANCELLED);
    expect(setup.promotionUsageService.release).toHaveBeenCalledWith(
      setup.manager,
      ENROLLMENT_ID,
    );
  });

  it('does not release promotion usage when a confirmed enrollment is cancelled', async () => {
    const enrollment = {
      id: ENROLLMENT_ID,
      studentId: STUDENT_ID,
      batchId: BATCH_ID,
      status: EnrollmentStatus.CONFIRMED,
    };
    const enrollmentRepository = {
      findOne: vi.fn().mockResolvedValue(enrollment),
      save: vi.fn(async (row: Enrollment) => row),
    };
    const studentRepository = {
      findOne: vi.fn().mockResolvedValue({ id: STUDENT_ID, userId: STUDENT_USER_ID }),
    };
    const historyRepository = {
      create: vi.fn((input: Partial<EnrollmentStatusHistory>) => ({ ...input })),
      save: vi.fn(async (row: Partial<EnrollmentStatusHistory>) => row),
    };
    const setup = setupService({
      managerRepositories: new Map<unknown, unknown>([
        [Enrollment, enrollmentRepository],
        [Student, studentRepository],
        [EnrollmentStatusHistory, historyRepository],
      ]),
    });

    const result = await setup.service.changeStatus(
      ENROLLMENT_ID,
      EnrollmentStatus.CANCELLED,
      ACTOR_ID,
      'Paid enrollment cancelled',
    );

    expect(result.status).toBe(EnrollmentStatus.CANCELLED);
    expect(setup.promotionUsageService.release).not.toHaveBeenCalled();
  });

  it('expires pending unpaid enrollments and releases their reserved promotion usage', async () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const enrollment = {
      id: ENROLLMENT_ID,
      enrollmentNumber: 'ENR-2026-000001',
      studentId: STUDENT_ID,
      batchId: BATCH_ID,
      status: EnrollmentStatus.PENDING,
      createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000),
    };
    const enrollmentRepository = {
      find: vi.fn().mockResolvedValue([{ id: ENROLLMENT_ID }]),
      findOne: vi.fn().mockResolvedValue(enrollment),
      save: vi.fn(async (row: Enrollment) => row),
    };
    const historyRepository = {
      create: vi.fn((input: Partial<EnrollmentStatusHistory>) => ({ ...input })),
      save: vi.fn(async (row: Partial<EnrollmentStatusHistory>) => row),
    };
    const setup = setupService({
      topEnrollmentRepository: enrollmentRepository,
      managerRepositories: new Map<unknown, unknown>([
        [Enrollment, enrollmentRepository],
        [EnrollmentStatusHistory, historyRepository],
      ]),
    });

    const result = await setup.service.expireUnpaidEnrollments(now, 24);

    expect(result).toEqual({ expired: 1 });
    expect(enrollment.status).toBe(EnrollmentStatus.CANCELLED);
    expect(setup.promotionUsageService.release).toHaveBeenCalledWith(
      setup.manager,
      ENROLLMENT_ID,
    );
    expect(setup.auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'enrollment.expired' }),
      setup.manager,
    );
  });

  it('skips an enrollment that was confirmed before the expiry transaction acquired its lock', async () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const enrollmentRepository = {
      find: vi.fn().mockResolvedValue([{ id: ENROLLMENT_ID }]),
      findOne: vi.fn().mockResolvedValue({
        id: ENROLLMENT_ID,
        status: EnrollmentStatus.CONFIRMED,
        createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000),
      }),
    };
    const historyRepository = {
      create: vi.fn(),
      save: vi.fn(),
    };
    const setup = setupService({
      topEnrollmentRepository: enrollmentRepository,
      managerRepositories: new Map<unknown, unknown>([
        [Enrollment, enrollmentRepository],
        [EnrollmentStatusHistory, historyRepository],
      ]),
    });

    const result = await setup.service.expireUnpaidEnrollments(now, 24);

    expect(result).toEqual({ expired: 0 });
    expect(setup.promotionUsageService.release).not.toHaveBeenCalled();
    expect(historyRepository.save).not.toHaveBeenCalled();
  });
});
