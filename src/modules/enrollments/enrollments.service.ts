import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Decimal } from 'decimal.js';
import {
  DataSource,
  EntityManager,
  In,
  IsNull,
  LessThan,
  Repository,
} from 'typeorm';

import { Enrollment } from './entities/enrollment.entity.js';
import { EnrollmentStatusHistory } from './entities/enrollment-status-history.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';
import { Course } from '../courses/entities/course.entity.js';
import { CourseStatus } from '../courses/enums/course-status.enum.js';
import { EnrollmentStatus } from './enums/enrollment-status.enum.js';
import { BatchStatus } from '../batches/enums/batch-status.enum.js';
import { StudentStatus } from '../students/enums/student-status.enum.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import { DiscountCalculationService } from '../promotions/services/discount-calculation.service.js';
import { PromotionUsageService } from '../promotions/services/promotion-usage.service.js';
import { EnrollmentDiscountSnapshotService } from '../promotions/services/enrollment-discount-snapshot.service.js';
import { DiscountSource } from '../promotions/enums/discount-source.enum.js';

import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceItem } from '../invoices/entities/invoice-item.entity.js';
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { PaymentStatusHistory } from '../payments/entities/payment-status-history.entity.js';
import { PaymentStatus } from '../payments/enums/payment-status.enum.js';
import { PaymentMethod } from '../payments/enums/payment-method.enum.js';
import { PaymentProvider } from '../payments/enums/payment-provider.enum.js';

import { CreateEnrollmentDto } from './dto/create-enrollment.dto.js';
import { CreateGuestEnrollmentDto } from './dto/create-guest-enrollment.dto.js';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto.js';
import { QueryEnrollmentDto } from './dto/query-enrollment.dto.js';
import { DiscountCalculationResult } from '../promotions/interfaces/discount-candidate.interface.js';
import { randomUUID } from 'crypto';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'ENROLLMENT';

/** Statuses that reserve a seat in a batch. */
const RESERVED_ENROLLMENT_STATUSES = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.CONFIRMED,
  EnrollmentStatus.ACTIVE,
];

/** Statuses that no longer reserve a seat (cancelled, completed). */
const CLOSED_ENROLLMENT_STATUSES = [
  EnrollmentStatus.CANCELLED,
  EnrollmentStatus.COMPLETED,
];

const TRANSITIONS: Record<EnrollmentStatus, EnrollmentStatus[]> = {
  [EnrollmentStatus.PENDING]: [
    EnrollmentStatus.CONFIRMED,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.CONFIRMED]: [
    EnrollmentStatus.ACTIVE,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.ACTIVE]: [
    EnrollmentStatus.COMPLETED,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.COMPLETED]: [],
  [EnrollmentStatus.CANCELLED]: [],
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class EnrollmentsService {
  constructor(
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(EnrollmentStatusHistory)
    private readonly historyRepository: Repository<EnrollmentStatusHistory>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly discountCalculationService: DiscountCalculationService,
    private readonly promotionUsageService: PromotionUsageService,
    private readonly discountSnapshotService: EnrollmentDiscountSnapshotService,
  ) {}

  /**
   * Requests the next value from the PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   */
  private async generateEnrollmentNumber(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('enrollment_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate an enrollment number.');
    }

    // The year is the academy year of registration, not the server's UTC year.
    const year = getAcademyToday().slice(0, 4);

    return `ENR-${year}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Creates the billing record for a newly created enrollment inside the
   * enrollment transaction.
   *
   * - Non-zero final amount: issues an invoice and a PENDING payment so the
   *   student has a payable invoice/QR from the moment the enrollment exists.
   *   The payment provider is never contacted here; the payment stays PENDING
   *   until a verified provider callback or accountant verification.
   * - Zero final amount (discount reduced the price to zero): no payment
   *   request is created. The enrollment is confirmed through the dedicated
   *   zero-payment workflow and an audit record is written.
   *
   * Must be called inside the enrollment transaction so a failure here rolls
   * back the enrollment, reservation and snapshot together.
   */
  private async createInvoiceAndPayment(
    manager: EntityManager,
    enrollment: Enrollment,
    calculation: DiscountCalculationResult,
    actorUserId: string | null,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment | null> {
    const invoiceRepo = manager.getRepository(Invoice);
    const invoiceItemRepo = manager.getRepository(InvoiceItem);
    const paymentRepo = manager.getRepository(Payment);
    const paymentHistoryRepo = manager.getRepository(PaymentStatusHistory);

    // Zero-amount special case: confirm the enrollment without a payment
    // request and record an audit entry. No Bakong/ABA PayWay request is made.
    if (new Decimal(calculation.finalAmount).eq(0)) {
      enrollment.status = EnrollmentStatus.CONFIRMED;
      enrollment.confirmedAt = new Date();

      const saved = await manager.getRepository(Enrollment).save(enrollment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'enrollment.zero_amount_confirmed',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Enrollment ${saved.enrollmentNumber} confirmed with a zero final amount; no payment was created.`,
          newValues: {
            status: saved.status,
            finalPrice: saved.finalPrice,
            discountAmount: saved.discountAmount,
          },
          metadata: { discountSource: calculation.discountSource },
          ...requestInfo,
        },
        manager,
      );

      return null;
    }

    const invoiceSequence: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('invoice_number_seq') AS sequence`,
    );
    const invoiceNumber = `INV-${getAcademyToday().slice(0, 4)}-${String(
      Number(invoiceSequence[0]?.sequence),
    ).padStart(6, '0')}`;

    const invoice = invoiceRepo.create({
      invoiceNumber,
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      billingPurpose: 'enrollment_fee',
      status: InvoiceStatus.ISSUED,
      billToName: '',
      billToEmail: null,
      billToPhone: null,
      invoiceDate: getAcademyToday(),
      dueDate: null,
      currency: enrollment.currency,
      subtotal: enrollment.basePrice,
      discountAmount: enrollment.discountAmount,
      taxAmount: '0.00',
      totalAmount: enrollment.finalPrice,
      notes: null,
      createdBy: actorUserId,
      issuedAt: new Date(),
    });

    const savedInvoice = await invoiceRepo.save(invoice);

    await invoiceItemRepo.save(
      invoiceItemRepo.create({
        invoiceId: savedInvoice.id,
        description: 'Course enrollment fee',
        quantity: '1',
        unitPrice: enrollment.basePrice,
        discountAmount: '0.00',
        taxAmount: '0.00',
        lineTotal: enrollment.basePrice,
      }),
    );

    const paymentSequence: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('payment_number_seq') AS sequence`,
    );
    const paymentNumber = `PAY-${getAcademyToday().slice(0, 4)}-${String(
      Number(paymentSequence[0]?.sequence),
    ).padStart(6, '0')}`;

    const payment = paymentRepo.create({
      paymentNumber,
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      invoiceId: savedInvoice.id,
      amount: enrollment.finalPrice,
      currency: enrollment.currency,
      method: PaymentMethod.CASH,
      provider: PaymentProvider.MANUAL,
      status: PaymentStatus.PENDING,
      transactionReference: null,
      proofUrl: null,
      notes: null,
      idempotencyKey: null,
      createdBy: actorUserId,
    });

    const savedPayment = await paymentRepo.save(payment);

    await paymentHistoryRepo.save(
      paymentHistoryRepo.create({
        paymentId: savedPayment.id,
        oldStatus: null,
        newStatus: PaymentStatus.PENDING,
        changedBy: actorUserId,
        reason: 'Payment recorded at enrollment creation.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'enrollment.invoice_payment_created',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: enrollment.id,
        description: `Invoice ${savedInvoice.invoiceNumber} and pending payment ${savedPayment.paymentNumber} created for enrollment ${enrollment.enrollmentNumber}.`,
        newValues: {
          invoiceId: savedInvoice.id,
          invoiceNumber: savedInvoice.invoiceNumber,
          paymentId: savedPayment.id,
          paymentNumber: savedPayment.paymentNumber,
          amount: savedPayment.amount,
          currency: savedPayment.currency,
          status: savedPayment.status,
        },
        metadata: { enrollmentId: enrollment.id },
        ...requestInfo,
      },
      manager,
    );

    return savedPayment;
  }

  private snapshotEnrollment(
    enrollment: Enrollment,
  ): Record<string, unknown> {
    return {
      enrollmentNumber: enrollment.enrollmentNumber,
      studentId: enrollment.studentId,
      batchId: enrollment.batchId,
      status: enrollment.status,
      basePrice: enrollment.basePrice,
      discountAmount: enrollment.discountAmount,
      finalPrice: enrollment.finalPrice,
      currency: enrollment.currency,
    };
  }

  private async assertListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    return this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );
  }

  /**
   * Enforces the caller's data scope on a single enrollment:
   * ALL sees everything, OWN sees only enrollments of the caller's own student
   * profile, ASSIGNED sees only enrollments in batches the caller is assigned
   * to as a trainer.
   */
  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    enrollment: Enrollment,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      if (enrollment.student.userId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this enrollment.',
      );
    }

    if (scope === DataScope.ASSIGNED) {
      const assignment = await this.batchTrainerRepository.findOne({
        where: {
          batchId: enrollment.batchId,
          trainer: { user: { id: actorUserId } },
        },
      });

      if (assignment) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this enrollment.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this enrollment.',
    );
  }

  /**
   * Batch IDs the caller is assigned to as a trainer, used to narrow the list
   * query for the ASSIGNED data scope.
   */
  private async getAssignedBatchIds(
    actorUserId: string,
  ): Promise<string[]> {
    const rows = await this.batchTrainerRepository
      .createQueryBuilder('batchTrainer')
      .innerJoin('batchTrainer.trainer', 'trainer')
      .innerJoin('trainer.user', 'user')
      .select('batchTrainer.batchId', 'batchId')
      .where('user.id = :actorUserId', { actorUserId })
      .getRawMany<{ batchId: string }>();

    return rows.map((row) => row.batchId);
  }

  async create(
    dto: CreateEnrollmentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ enrollment: Enrollment; payment: Payment | null }> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const batchRepo = manager.getRepository(Batch);
        const studentRepo = manager.getRepository(Student);
        const enrollmentRepo = manager.getRepository(Enrollment);
        const historyRepo = manager.getRepository(EnrollmentStatusHistory);

        // Lock the batch row to prevent concurrent capacity overbooking: two
        // staff members registering students at the same time cannot both
        // pass the COUNT() check before either INSERT commits.
        //
        // The batch is locked WITHOUT the `course` relation on purpose. TypeORM
        // would otherwise emit `FOR UPDATE` on the LEFT JOINed (nullable)
        // `course` side, which PostgreSQL rejects with
        // "FOR UPDATE cannot be applied to the nullable side of an outer join".
        // The course is read-only, so it is loaded separately after the batch
        // row lock is acquired.
        const batch = await batchRepo.findOne({
          where: { id: dto.batchId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!batch) {
          throw new NotFoundException('Batch not found.');
        }

        const course = await manager.getRepository(Course).findOne({
          where: { id: batch.courseId },
        });

        if (!course) {
          throw new NotFoundException('Course not found.');
        }

        batch.course = course;

        const student = await studentRepo.findOne({
          where: { id: dto.studentId },
        });

        if (!student) {
          throw new NotFoundException('Student not found.');
        }

        if (student.deletedAt) {
          throw new BadRequestException(
            'Cannot enroll a deleted student.',
          );
        }

        if (student.status !== StudentStatus.ACTIVE) {
          throw new BadRequestException(
            'Only active students can be enrolled.',
          );
        }

        if (
          batch.status !== BatchStatus.UPCOMING &&
          batch.status !== BatchStatus.ONGOING
        ) {
          throw new BadRequestException(
            'This batch is not accepting enrollments.',
          );
        }

        // Compare against the academy calendar date, not the server's UTC date.
        const today = getAcademyToday();

        if (
          today < batch.enrollmentStartDate ||
          today > batch.enrollmentEndDate
        ) {
          throw new BadRequestException(
            'The enrollment period for this batch is closed.',
          );
        }

        // Pending, confirmed, and active enrollments reserve a seat.
        const reservedCount = await enrollmentRepo.count({
          where: {
            batchId: batch.id,
            status: In(RESERVED_ENROLLMENT_STATUSES),
          },
        });

        if (reservedCount >= batch.capacity) {
          throw new ConflictException(
            'This batch has reached its maximum capacity.',
          );
        }

        const existingEnrollment = await enrollmentRepo.findOne({
          where: {
            studentId: student.id,
            batchId: batch.id,
            status: In(RESERVED_ENROLLMENT_STATUSES),
          },
        });

        if (existingEnrollment) {
          throw new ConflictException(
            'This student already has an active enrollment in this batch.',
          );
        }

        // The student's linked account is the promotion customer. For a
        // staff-entered enrollment of an unlinked student profile we fall back
        // to the authenticated staff account because PromotionUsage.userId is
        // required; linked students always use their own account.
        const discountUserId = student.userId ?? actorUserId;

        // Recalculate the price from trusted database data inside this
        // transaction. Never trust a price or discount from the client.
        const calculation =
          await this.discountCalculationService.calculateForEnrollment(
            manager,
            {
              userId: discountUserId,
              batchId: batch.id,
              promoCode: dto.promoCode,
              groupParticipantCount: dto.groupParticipantCount,
            },
          );

        const enrollmentNumber =
          await this.generateEnrollmentNumber(manager);

        const enrollment = enrollmentRepo.create({
          enrollmentNumber,
          studentId: student.id,
          batchId: batch.id,
          status: EnrollmentStatus.PENDING,
          basePrice: calculation.originalAmount,
          discountAmount: calculation.discountAmount,
          finalPrice: calculation.finalAmount,
          currency: calculation.currency,
          notes: dto.notes ?? null,
          createdBy: actorUserId,
        });

        const saved = await enrollmentRepo.save(enrollment);

        // Reserve only when a promotion actually won. Membership and NONE
        // discounts never create a PromotionUsage row.
        if (
          calculation.discountSource === DiscountSource.PROMOTION &&
          calculation.promotionId
        ) {
          await this.promotionUsageService.reserve(manager, {
            promotionId: calculation.promotionId,
            userId: discountUserId,
            enrollmentId: saved.id,
            discountAmount: calculation.discountAmount,
          });
        }

        // Preserve the winning price calculation for this enrollment.
        await this.discountSnapshotService.create(manager, {
          enrollmentId: saved.id,
          result: calculation,
        });

        // Create the invoice + pending payment (or confirm the enrollment for
        // a zero final amount) inside the same transaction. A failure here
        // rolls back the enrollment, reservation and snapshot together.
        const payment = await this.createInvoiceAndPayment(
          manager,
          saved,
          calculation,
          actorUserId,
          requestInfo,
        );

        await historyRepo.save(
          historyRepo.create({
            enrollmentId: saved.id,
            oldStatus: null,
            newStatus: EnrollmentStatus.PENDING,
            changedBy: actorUserId,
            reason: 'Enrollment created.',
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'enrollment.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: 'Student enrolled in a batch.',
            newValues: this.snapshotEnrollment(saved),
            metadata: { batchId: batch.id, studentId: student.id },
            ...requestInfo,
          },
          manager,
        );

        return { enrollment: saved, payment };
      });
    } catch (error) {
      // The partial unique index is the final authority against concurrent
      // duplicate enrollments; translate the raw database error for the client.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This student already has an active enrollment in this batch.',
        );
      }

      throw error;
    }
  }

  /**
   * Creates a guest enrollment for a visitor without an authenticated account.
   *
   * - Finds or creates a student profile by normalized email/phone (no
   *   duplicate profiles for the same contact information).
   * - Validates the batch, enrollment window, capacity, and existing
   *   registration inside a transaction with row locking.
   * - Recalculates the discount server-side using the Step 9.12 promotion
   *   engine. Never trusts client-submitted prices or discounts.
   * - Creates a pending enrollment with a secure public reference for status
   *   lookup, then creates the invoice and pending payment.
   */
  async createGuest(
    dto: CreateGuestEnrollmentDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ enrollment: Enrollment; payment: Payment | null; student: Student }> {
    return await this.dataSource.transaction(async (manager) => {
      const batchRepo = manager.getRepository(Batch);
      const studentRepo = manager.getRepository(Student);
      const enrollmentRepo = manager.getRepository(Enrollment);
      const historyRepo = manager.getRepository(EnrollmentStatusHistory);

      // Normalize email and phone for duplicate detection.
      const normalizedEmail = dto.email.toLowerCase().trim();
      const normalizedPhone = dto.phone.trim();

      // Check whether a student with the same email or phone already exists.
      // We check both fields independently to avoid creating duplicates.
      const existingStudent = await studentRepo.findOne({
        where: [
          { email: normalizedEmail },
          { phone: normalizedPhone },
        ],
      });

      let student: Student;

      if (existingStudent) {
        // Reuse the existing student profile. Update contact fields if they
        // were previously null but are now provided.
        student = existingStudent;
        const changes: Partial<Student> = {};
        if (!student.email && normalizedEmail) changes.email = normalizedEmail;
        if (!student.phone && normalizedPhone) changes.phone = normalizedPhone;
        if (!student.firstName) changes.firstName = dto.firstName;
        if (!student.lastName) changes.lastName = dto.lastName;
        if (!student.gender && dto.gender) changes.gender = dto.gender;
        if (!student.dateOfBirth && dto.dateOfBirth)
          changes.dateOfBirth = dto.dateOfBirth;
        if (!student.address && dto.address) changes.address = dto.address;
        if (!student.organization && dto.organization)
          changes.organization = dto.organization;
        if (!student.position && dto.position) changes.position = dto.position;

        if (Object.keys(changes).length > 0) {
          Object.assign(student, changes);
          student.updatedBy = null;
          await studentRepo.save(student);
        }
      } else {
        // Create a new student profile for the guest.
        student = studentRepo.create({
          studentCode: await this.generateStudentCode(manager),
          userId: null,
          firstName: dto.firstName,
          lastName: dto.lastName,
          gender: dto.gender ?? null,
          dateOfBirth: dto.dateOfBirth ?? null,
          email: normalizedEmail,
          phone: normalizedPhone,
          address: dto.address ?? null,
          organization: dto.organization ?? null,
          position: dto.position ?? null,
          status: StudentStatus.ACTIVE,
          createdBy: null,
        });

        student = await studentRepo.save(student);
      }

      if (student.deletedAt) {
        throw new BadRequestException('Cannot enroll a deleted student.');
      }

      if (student.status !== StudentStatus.ACTIVE) {
        throw new BadRequestException('Only active students can be enrolled.');
      }

      // Lock the batch row to prevent concurrent capacity overbooking.
      const batch = await batchRepo.findOne({
        where: { id: dto.batchId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }

      const course = await manager.getRepository(Course).findOne({
        where: { id: batch.courseId },
      });

      if (!course) {
        throw new NotFoundException('Course not found.');
      }

      batch.course = course;

      // Only publicly publishable courses and batches are exposed.
      if (course.status !== CourseStatus.PUBLISHED) {
        throw new BadRequestException(
          'This course is not available for public enrollment.',
        );
      }

      if (
        batch.status !== BatchStatus.UPCOMING &&
        batch.status !== BatchStatus.ONGOING
      ) {
        throw new BadRequestException(
          'This batch is not accepting enrollments.',
        );
      }

      // Compare against the academy calendar date, not the server's UTC date.
      const today = getAcademyToday();

      if (
        today < batch.enrollmentStartDate ||
        today > batch.enrollmentEndDate
      ) {
        throw new BadRequestException(
          'The enrollment period for this batch is closed.',
        );
      }

      // Pending, confirmed, and active enrollments reserve a seat.
      const reservedCount = await enrollmentRepo.count({
        where: {
          batchId: batch.id,
          status: In(RESERVED_ENROLLMENT_STATUSES),
        },
      });

      if (reservedCount >= batch.capacity) {
        throw new ConflictException(
          'This batch has reached its maximum capacity.',
        );
      }

      // Prevent duplicate active enrollment for the same student and batch.
      const existingEnrollment = await enrollmentRepo.findOne({
        where: {
          studentId: student.id,
          batchId: batch.id,
          status: In(RESERVED_ENROLLMENT_STATUSES),
        },
      });

      if (existingEnrollment) {
        throw new ConflictException(
          'This student already has an active enrollment in this batch.',
        );
      }

      // For guest enrollments, there is no linked user account. Use an empty
      // userId so membership discounts and per-user promotion limits are not
      // applied. Automatic promotions and promo codes still work.
      const discountUserId = '';

      // Recalculate the price from trusted database data inside this
      // transaction. Never trust a price or discount from the client.
      const calculation =
        await this.discountCalculationService.calculateForEnrollment(
          manager,
          {
            userId: discountUserId,
            batchId: batch.id,
            promoCode: dto.promoCode,
            groupParticipantCount: dto.groupParticipantCount
              ? Number(dto.groupParticipantCount)
              : undefined,
          },
        );

      const enrollmentNumber =
        await this.generateEnrollmentNumber(manager);

      // Generate a secure, unguessable public reference for status lookup.
      // Never expose the sequential database ID.
      const publicReference = randomUUID();

      const enrollment = enrollmentRepo.create({
        enrollmentNumber,
        studentId: student.id,
        batchId: batch.id,
        status: EnrollmentStatus.PENDING,
        basePrice: calculation.originalAmount,
        discountAmount: calculation.discountAmount,
        finalPrice: calculation.finalAmount,
        currency: calculation.currency,
        publicReference,
        notes: dto.notes ?? null,
        createdBy: null,
      });

      const saved = await enrollmentRepo.save(enrollment);

      // Reserve promotion usage only when a promotion won and we have a valid
      // userId. Guest enrollments don't have linked accounts, so we skip
      // per-user promotion tracking. The total promotion usage limit is still
      // enforced by the discount calculation engine.
      if (
        calculation.discountSource === DiscountSource.PROMOTION &&
        calculation.promotionId &&
        discountUserId
      ) {
        await this.promotionUsageService.reserve(manager, {
          promotionId: calculation.promotionId,
          userId: discountUserId,
          enrollmentId: saved.id,
          discountAmount: calculation.discountAmount,
        });
      }

      // Preserve the winning price calculation for this enrollment.
      await this.discountSnapshotService.create(manager, {
        enrollmentId: saved.id,
        result: calculation,
      });

      // Create the invoice + pending payment (or confirm the enrollment for
      // a zero final amount) inside the same transaction.
      const payment = await this.createInvoiceAndPayment(
        manager,
        saved,
        calculation,
        null,
        requestInfo,
      );

      await historyRepo.save(
        historyRepo.create({
          enrollmentId: saved.id,
          oldStatus: null,
          newStatus: EnrollmentStatus.PENDING,
          changedBy: null,
          reason: 'Guest enrollment created.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'enrollment.guest_created',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: 'Guest enrolled in a batch.',
          newValues: this.snapshotEnrollment(saved),
          metadata: {
            batchId: batch.id,
            studentId: student.id,
            publicReference,
          },
          ...requestInfo,
        },
        manager,
      );

      return { enrollment: saved, payment, student };
    });
  }

  private async generateStudentCode(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('student_code_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a student code.');
    }

    const year = new Date().getFullYear();

    return `STU-${year}-${String(sequence).padStart(6, '0')}`;
  }

  async findAll(
    query: QueryEnrollmentDto,
    actorUserId: string,
  ): Promise<{
    data: Enrollment[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const scope = await this.assertListScope(
      actorUserId,
      'enrollments.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.enrollmentRepository
      .createQueryBuilder('enrollment')
      .leftJoinAndSelect('enrollment.student', 'student')
      .leftJoinAndSelect('enrollment.batch', 'batch')
      .leftJoinAndSelect('batch.course', 'course')
      .where('enrollment.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      qb.andWhere('student.userId = :actorUserId', { actorUserId });
    } else if (scope === DataScope.ASSIGNED) {
      const assignedBatchIds = await this.getAssignedBatchIds(actorUserId);

      if (assignedBatchIds.length === 0) {
        return {
          data: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
          },
        };
      }

      qb.andWhere('enrollment.batchId IN (:...assignedBatchIds)', {
        assignedBatchIds,
      });
    }

    if (query.search) {
      qb.andWhere(
        `(
          enrollment.enrollmentNumber ILIKE :search
          OR student.firstName ILIKE :search
          OR student.lastName ILIKE :search
          OR student.email ILIKE :search
        )`,
        { search: `%${query.search.trim()}%` },
      );
    }

    if (query.studentId) {
      qb.andWhere('enrollment.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    if (query.batchId) {
      qb.andWhere('enrollment.batchId = :batchId', {
        batchId: query.batchId,
      });
    }

    if (query.status) {
      qb.andWhere('enrollment.status = :status', {
        status: query.status,
      });
    }

    if (query.enrolledFrom) {
      qb.andWhere('enrollment.enrolledAt >= :enrolledFrom', {
        enrolledFrom: query.enrolledFrom,
      });
    }

    if (query.enrolledTo) {
      qb.andWhere(
        `enrollment.enrolledAt < (:enrolledTo::date + INTERVAL '1 day')`,
        { enrolledTo: query.enrolledTo },
      );
    }

    const [data, total] = await qb
      .orderBy('enrollment.enrolledAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Finds a non-deleted enrollment by its public reference. Used by the public
   * status lookup endpoint. Never exposes the sequential database ID.
   */
  async findByPublicReference(
    publicReference: string,
  ): Promise<Enrollment | null> {
    return this.enrollmentRepository.findOne({
      where: { publicReference, deletedAt: IsNull() },
      relations: { student: true, batch: { course: true } },
    });
  }

  async findOne(
    id: string,
    actorUserId: string,
  ): Promise<Enrollment> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id },
      relations: {
        student: true,
        batch: { course: true },
        statusHistory: true,
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'enrollments.read',
      enrollment,
    );

    return enrollment;
  }

  async update(
    id: string,
    dto: UpdateEnrollmentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Enrollment> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id },
      relations: { student: true },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'enrollments.update',
      enrollment,
    );

    if (
      enrollment.status === EnrollmentStatus.CANCELLED ||
      enrollment.status === EnrollmentStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Completed or cancelled enrollments cannot be edited.',
      );
    }

    const oldValues = this.snapshotEnrollment(enrollment);
    enrollment.notes = dto.notes ?? enrollment.notes;
    enrollment.updatedBy = actorUserId;

    const saved = await this.enrollmentRepository.save(enrollment);

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'enrollment.updated',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: id,
        description: 'Enrollment notes updated.',
        oldValues,
        newValues: this.snapshotEnrollment(saved),
        ...requestInfo,
      },
    );

    return saved;
  }

  async changeStatus(
    id: string,
    newStatus: EnrollmentStatus,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Enrollment> {
    return this.dataSource.transaction(async (manager) => {
      const enrollmentRepo = manager.getRepository(Enrollment);
      const historyRepo = manager.getRepository(EnrollmentStatusHistory);

      // Lock the enrollment row without the `student` relation: TypeORM would
      // otherwise emit `FOR UPDATE` on the LEFT JOINed (nullable) `student`
      // side, which PostgreSQL rejects. The student is read-only, so it is
      // loaded separately after the row lock is acquired.
      const enrollment = await enrollmentRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      const student = await manager.getRepository(Student).findOne({
        where: { id: enrollment.studentId },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      enrollment.student = student;

      await this.assertRecordScope(
        actorUserId,
        'enrollments.change_status',
        enrollment,
      );

      if (!TRANSITIONS[enrollment.status].includes(newStatus)) {
        throw new BadRequestException(
          `Cannot change enrollment from ${enrollment.status} to ${newStatus}.`,
        );
      }

      // Recheck batch availability when activating an enrollment.
      if (newStatus === EnrollmentStatus.ACTIVE) {
        const batch = await manager.getRepository(Batch).findOne({
          where: { id: enrollment.batchId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!batch || batch.status !== BatchStatus.ONGOING) {
          throw new BadRequestException(
            'The batch must be ongoing before an enrollment can become active.',
          );
        }
      }

      const oldStatus = enrollment.status;
      enrollment.status = newStatus;
      enrollment.updatedBy = actorUserId;

      if (newStatus === EnrollmentStatus.CONFIRMED) {
        enrollment.confirmedAt = new Date();
      }

      if (newStatus === EnrollmentStatus.CANCELLED) {
        enrollment.cancelledAt = new Date();
      }

      const saved = await enrollmentRepo.save(enrollment);

      await historyRepo.save(
        historyRepo.create({
          enrollmentId: enrollment.id,
          oldStatus,
          newStatus,
          changedBy: actorUserId,
          reason: reason ?? null,
        }),
      );

      const action =
        newStatus === EnrollmentStatus.CONFIRMED
          ? 'enrollment.confirmed'
          : newStatus === EnrollmentStatus.ACTIVE
            ? 'enrollment.activated'
            : newStatus === EnrollmentStatus.COMPLETED
              ? 'enrollment.completed'
              : 'enrollment.cancelled';

      await this.auditLogsService.record(
        {
          actorUserId,
          action,
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: `Enrollment status changed from ${oldStatus} to ${newStatus}.`,
          oldValues: this.snapshotEnrollment({
            ...enrollment,
            status: oldStatus,
          }),
          newValues: this.snapshotEnrollment(saved),
          metadata: { reason: reason ?? null },
          ...requestInfo,
        },
        manager,
      );

      // Cancelling an unpaid, still-pending enrollment releases its reserved
      // promotion slot in the same transaction. Already confirmed/active
      // enrollments (and rows payment marked APPLIED) are never released as
      // unpaid; refund/reversal policy stays separate.
      if (
        newStatus === EnrollmentStatus.CANCELLED &&
        oldStatus === EnrollmentStatus.PENDING
      ) {
        await this.promotionUsageService.release(
          manager,
          enrollment.id,
        );
      }

      return saved;
    });
  }

  /**
   * Expires pending, unpaid enrollments whose payment window has passed.
   * Each enrollment is locked and updated in its own transaction together with
   * its promotion usage release, so concurrent runs cannot expire twice and a
   * failure on one row does not roll back the others.
   */
  async expireUnpaidEnrollments(
    now: Date = new Date(),
    timeoutHours = 24,
  ): Promise<{ expired: number }> {
    const cutoff = new Date(
      now.getTime() - Math.max(timeoutHours, 0) * 60 * 60 * 1000,
    );

    const candidates = await this.enrollmentRepository.find({
      where: {
        status: EnrollmentStatus.PENDING,
        createdAt: LessThan(cutoff),
      },
      select: { id: true },
    });

    let expired = 0;

    for (const candidate of candidates) {
      const didExpire = await this.dataSource.transaction(
        async (manager) => {
          const enrollmentRepo = manager.getRepository(Enrollment);
          const historyRepo = manager.getRepository(
            EnrollmentStatusHistory,
          );

          const enrollment = await enrollmentRepo.findOne({
            where: { id: candidate.id },
            lock: { mode: 'pessimistic_write' },
          });

          // Re-check under the lock: another run or a payment/status change
          // may have moved this enrollment already.
          if (
            !enrollment ||
            enrollment.status !== EnrollmentStatus.PENDING ||
            enrollment.createdAt >= cutoff
          ) {
            return false;
          }

          enrollment.status = EnrollmentStatus.CANCELLED;
          enrollment.cancelledAt = new Date();
          enrollment.updatedBy = null;

          const saved = await enrollmentRepo.save(enrollment);

          await historyRepo.save(
            historyRepo.create({
              enrollmentId: enrollment.id,
              oldStatus: EnrollmentStatus.PENDING,
              newStatus: EnrollmentStatus.CANCELLED,
              changedBy: null,
              reason: 'Enrollment expired unpaid.',
            }),
          );

          await this.promotionUsageService.release(
            manager,
            enrollment.id,
          );

          await this.auditLogsService.record(
            {
              actorUserId: null,
              action: 'enrollment.expired',
              entityType: AUDIT_ENTITY_TYPE,
              entityId: enrollment.id,
              description: `Unpaid enrollment ${enrollment.enrollmentNumber} expired and was cancelled.`,
              oldValues: { status: EnrollmentStatus.PENDING },
              newValues: { status: saved.status },
            },
            manager,
          );

          return true;
        },
      );

      if (didExpire) {
        expired += 1;
      }
    }

    return { expired };
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const enrollment = await manager
        .getRepository(Enrollment)
        .findOne({
          where: { id },
          relations: { student: true },
        });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'enrollments.delete',
        enrollment,
      );

      if (enrollment.status !== EnrollmentStatus.CANCELLED) {
        throw new BadRequestException(
          'Only cancelled enrollments can be soft-deleted.',
        );
      }

      const oldValues = this.snapshotEnrollment(enrollment);

      enrollment.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await manager.getRepository(Enrollment).save(enrollment);
      await manager.getRepository(Enrollment).softRemove(enrollment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'enrollment.deleted',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Enrollment soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );

      return { message: 'Enrollment deleted successfully.' };
    });
  }
}