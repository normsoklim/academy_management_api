import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { MembershipPlan } from './entities/membership-plan.entity.js';
import { StudentMembership } from './entities/student-membership.entity.js';
import { MembershipStatusHistory } from './entities/membership-status-history.entity.js';
import { MembershipStatus } from './enums/membership-status.enum.js';
import { MembershipDuration } from './enums/membership-duration.enum.js';
import { PurchaseMembershipDto } from './dto/purchase-membership.dto.js';
import { AdminPurchaseMembershipDto } from './dto/admin-purchase-membership.dto.js';
import { QueryMembershipDto } from './dto/query-membership.dto.js';

const AUDIT_ENTITY_TYPE = 'STUDENT_MEMBERSHIP';

interface PurchaseOptions {
  requirePublic: boolean;
  allowActiveMembership?: boolean;
  startDate?: string | null;
  notes?: string | null;
  requestInfo?: AuditRequestInfo;
}

@Injectable()
export class MembershipsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly invoicesService: InvoicesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
  ) {}

  private addDays(dateString: string, days: number): string {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    date.setUTCDate(date.getUTCDate() + days);

    return date.toISOString().slice(0, 10);
  }

  private addDuration(
    startDate: string,
    durationType: MembershipDuration,
    customDays?: number | null,
  ): string | null {
    const [year, month, day] = startDate.split('-').map(Number);
    const end = new Date(Date.UTC(year, month - 1, day));

    switch (durationType) {
      case MembershipDuration.MONTHLY:
        end.setUTCMonth(end.getUTCMonth() + 1);
        return end.toISOString().slice(0, 10);

      case MembershipDuration.QUARTERLY:
        end.setUTCMonth(end.getUTCMonth() + 3);
        return end.toISOString().slice(0, 10);

      case MembershipDuration.YEARLY:
        end.setUTCFullYear(end.getUTCFullYear() + 1);
        return end.toISOString().slice(0, 10);

      case MembershipDuration.CUSTOM:
        if (!customDays || customDays < 1) {
          throw new BadRequestException(
            'Invalid custom membership duration.',
          );
        }

        end.setUTCDate(end.getUTCDate() + customDays);
        return end.toISOString().slice(0, 10);

      case MembershipDuration.LIFETIME:
        return null;

      default:
        throw new BadRequestException(
          'Unsupported membership duration.',
        );
    }
  }

  private async generateMembershipNumber(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('membership_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a membership number.');
    }

    const year = getAcademyToday().slice(0, 4);

    return `MEM-${year}-${String(sequence).padStart(6, '0')}`;
  }

  private async requireListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You do not have access to memberships.',
      );
    }

    return scope;
  }

  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    membership: StudentMembership,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (
      scope === DataScope.OWN &&
      membership.student?.userId === actorUserId
    ) {
      return;
    }

    throw new ForbiddenException(
      'You do not have access to this membership.',
    );
  }

  /**
   * Creates the pending membership, its status history row and the membership
   * invoice inside the caller's transaction.
   *
   * The per-student advisory lock serializes concurrent purchases even when
   * no membership row exists yet to lock.
   */
  private async createPurchase(
    manager: EntityManager,
    student: Student,
    planId: string,
    actorUserId: string,
    options: PurchaseOptions,
  ): Promise<{ membership: StudentMembership; invoice: Invoice; message: string }> {
    const planQuery = manager
      .getRepository(MembershipPlan)
      .createQueryBuilder('plan')
      .where('plan.id = :planId', { planId })
      .andWhere('plan.isActive = :active', { active: true });

    if (options.requirePublic) {
      planQuery.andWhere('plan.isPublic = :isPublic', {
        isPublic: true,
      });
    }

    const plan = await planQuery
      .setLock('pessimistic_read')
      .getOne();

    if (!plan) {
      throw new NotFoundException('Membership plan is unavailable.');
    }

    // Serialize all purchases for this student. Transaction-scoped advisory
    // locks are released automatically on commit or rollback.
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext($1::text)::bigint)`,
      [student.id],
    );

    const membershipRepo = manager.getRepository(StudentMembership);
    const historyRepo = manager.getRepository(
      MembershipStatusHistory,
    );

    const pendingMembership = await membershipRepo.findOne({
      where: {
        studentId: student.id,
        status: MembershipStatus.PENDING_PAYMENT,
      },
    });

    if (pendingMembership) {
      throw new ConflictException(
        'This student already has a pending membership payment.',
      );
    }

    if (!options.allowActiveMembership) {
      const today = getAcademyToday();

      const activeMembership = await membershipRepo
        .createQueryBuilder('membership')
        .where('membership.studentId = :studentId', {
          studentId: student.id,
        })
        .andWhere('membership.status = :status', {
          status: MembershipStatus.ACTIVE,
        })
        .andWhere(
          '(membership.endDate IS NULL OR membership.endDate >= :today)',
          { today },
        )
        .getOne();

      if (activeMembership) {
        throw new ConflictException(
          'This student already has an active membership.',
        );
      }
    }

    const membershipNumber = await this.generateMembershipNumber(manager);

    const membership = membershipRepo.create({
      membershipNumber,
      studentId: student.id,
      planId: plan.id,
      status: MembershipStatus.PENDING_PAYMENT,
      planName: plan.name,
      durationType: plan.durationType,
      durationDays: plan.durationDays,
      price: plan.price,
      currency: plan.currency,
      startDate: options.startDate ?? null,
      endDate: null,
      autoRenew: false,
      activatedAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdBy: actorUserId,
    });

    const savedMembership = await membershipRepo.save(membership);

    await historyRepo.save(
      historyRepo.create({
        membershipId: savedMembership.id,
        oldStatus: null,
        newStatus: MembershipStatus.PENDING_PAYMENT,
        changedBy: actorUserId,
        reason: 'Membership purchased; awaiting payment.',
      }),
    );

    const invoice = await this.invoicesService.createMembershipInvoice(
      manager,
      {
        student,
        membership: savedMembership,
        createdBy: actorUserId,
        notes: options.notes ?? null,
        requestInfo: options.requestInfo,
      },
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'membership.purchased',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: savedMembership.id,
        description: `Membership ${savedMembership.membershipNumber} purchased for plan ${savedMembership.planName}.`,
        newValues: {
          membershipNumber: savedMembership.membershipNumber,
          studentId: savedMembership.studentId,
          planId: savedMembership.planId,
          status: savedMembership.status,
          planName: savedMembership.planName,
          durationType: savedMembership.durationType,
          durationDays: savedMembership.durationDays,
          price: savedMembership.price,
          currency: savedMembership.currency,
        },
        metadata: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
        },
        ...(options.requestInfo ?? {}),
      },
      manager,
    );

    return {
      membership: savedMembership,
      invoice,
      message:
        'Membership created. Complete payment to activate it.',
    };
  }

  async purchaseForUser(
    userId: string,
    dto: PurchaseMembershipDto,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      userId,
      'memberships.purchase',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot purchase a membership.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const student = await manager.getRepository(Student).findOne({
        where: { userId },
      });

      if (!student) {
        throw new NotFoundException(
          'Student profile not found for this account.',
        );
      }

      return this.createPurchase(manager, student, dto.planId, userId, {
        requirePublic: true,
        notes: dto.notes ?? null,
        requestInfo,
      });
    });
  }

  async purchaseForStudent(
    actorUserId: string,
    dto: AdminPurchaseMembershipDto,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'memberships.purchase',
    );

    if (scope !== DataScope.ALL) {
      throw new ForbiddenException(
        'Only administrators can purchase memberships on behalf of a student.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const student = await manager.getRepository(Student).findOne({
        where: { id: dto.studentId },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      return this.createPurchase(
        manager,
        student,
        dto.planId,
        actorUserId,
        {
          requirePublic: false,
          notes: dto.notes ?? null,
          requestInfo,
        },
      );
    });
  }

  async findAll(query: QueryMembershipDto, actorUserId: string) {
    const scope = await this.requireListScope(
      actorUserId,
      'memberships.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.dataSource
      .getRepository(StudentMembership)
      .createQueryBuilder('membership')
      .leftJoinAndSelect('membership.student', 'student')
      .leftJoinAndSelect('membership.plan', 'plan')
      .where('membership.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('student.userId = :actorUserId', {
        actorUserId,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('membership.status = :status', {
        status: query.status,
      });
    }

    if (query.planId) {
      queryBuilder.andWhere('membership.planId = :planId', {
        planId: query.planId,
      });
    }

    if (query.studentId) {
      queryBuilder.andWhere('membership.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          membership.membershipNumber ILIKE :search OR
          membership.planName ILIKE :search OR
          student.firstName ILIKE :search OR
          student.lastName ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.dateFrom) {
      queryBuilder.andWhere('membership.createdAt >= :dateFrom', {
        dateFrom: query.dateFrom,
      });
    }

    if (query.dateTo) {
      queryBuilder.andWhere(
        `membership.createdAt < (:dateTo::date + INTERVAL '1 day')`,
        { dateTo: query.dateTo },
      );
    }

    const [data, total] = await queryBuilder
      .orderBy('membership.createdAt', 'DESC')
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

  async findOne(
    id: string,
    actorUserId: string,
  ): Promise<StudentMembership> {
    const membership = await this.dataSource
      .getRepository(StudentMembership)
      .findOne({
        where: { id },
        relations: {
          student: true,
          plan: true,
          statusHistory: true,
        },
      });

    if (!membership) {
      throw new NotFoundException('Membership not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'memberships.read',
      membership,
    );

    return membership;
  }

  async cancel(
    id: string,
    reason: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<StudentMembership> {
    const trimmedReason = reason.trim();

    if (trimmedReason.length < 5) {
      throw new BadRequestException(
        'Cancellation reason must be at least 5 characters.',
      );
    }

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'memberships.cancel',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot cancel this membership.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(StudentMembership);
      const historyRepo = manager.getRepository(
        MembershipStatusHistory,
      );

      const membership = await membershipRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!membership) {
        throw new NotFoundException('Membership not found.');
      }

      if (scope === DataScope.OWN) {
        const student = await manager.getRepository(Student).findOne({
          where: { id: membership.studentId },
        });

        if (!student || student.userId !== actorUserId) {
          throw new ForbiddenException(
            'You do not have access to this membership.',
          );
        }
      }

      if (
        membership.status !== MembershipStatus.PENDING_PAYMENT &&
        membership.status !== MembershipStatus.ACTIVE
      ) {
        throw new BadRequestException(
          'Membership cannot be cancelled from its current status.',
        );
      }

      const oldStatus = membership.status;

      membership.status = MembershipStatus.CANCELLED;
      membership.cancelledAt = new Date();
      membership.cancelReason = trimmedReason;

      const saved = await membershipRepo.save(membership);

      await historyRepo.save(
        historyRepo.create({
          membershipId: saved.id,
          oldStatus,
          newStatus: MembershipStatus.CANCELLED,
          changedBy: actorUserId,
          reason: trimmedReason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'membership.cancelled',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Membership ${saved.membershipNumber} cancelled.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: saved.status,
            cancelledAt: saved.cancelledAt,
            cancelReason: saved.cancelReason,
          },
          metadata: { reason: trimmedReason },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async renew(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'memberships.renew',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot renew this membership.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(StudentMembership);
      const studentRepo = manager.getRepository(Student);
      const planRepo = manager.getRepository(MembershipPlan);

      const source = await membershipRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!source) {
        throw new NotFoundException('Membership not found.');
      }

      const student = await studentRepo.findOne({
        where: { id: source.studentId },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      if (scope === DataScope.OWN && student.userId !== actorUserId) {
        throw new ForbiddenException(
          'You do not have access to this membership.',
        );
      }

      if (
        source.status !== MembershipStatus.ACTIVE &&
        source.status !== MembershipStatus.EXPIRED
      ) {
        throw new BadRequestException(
          'Only active or expired memberships can be renewed.',
        );
      }

      const plan = await planRepo.findOne({
        where: { id: source.planId, isActive: true },
      });

      if (!plan) {
        throw new BadRequestException(
          'The membership plan is no longer available for renewal.',
        );
      }

      const today = getAcademyToday();
      let startDate: string | null = null;

      if (
        source.status === MembershipStatus.ACTIVE &&
        source.endDate &&
        source.endDate >= today
      ) {
        startDate = this.addDays(source.endDate, 1);
      }

      return this.createPurchase(
        manager,
        student,
        plan.id,
        actorUserId,
        {
          requirePublic: false,
          allowActiveMembership: true,
          startDate,
          notes: `Renewal of ${source.membershipNumber}`,
          requestInfo,
        },
      );
    });
  }

  /**
   * Activates a pending membership once its invoice payment succeeds.
   *
   * Must be called inside the payment verification transaction so payment,
   * receipt, invoice status and membership activation commit or roll back
   * together. Idempotent for repeated callbacks.
   */
  async activateAfterPayment(
    manager: EntityManager,
    membershipId: string,
    changedBy: string | null,
    requestInfo: AuditRequestInfo = {},
  ): Promise<StudentMembership> {
    const membershipRepo = manager.getRepository(StudentMembership);
    const historyRepo = manager.getRepository(
      MembershipStatusHistory,
    );

    const membership = await membershipRepo.findOne({
      where: { id: membershipId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!membership) {
      throw new NotFoundException('Membership not found.');
    }

    // Idempotency: repeated payment callbacks must not extend membership twice.
    if (membership.status === MembershipStatus.ACTIVE) {
      return membership;
    }

    if (membership.status !== MembershipStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        'Membership cannot be activated from its current status.',
      );
    }

    const oldStatus = membership.status;
    const startDate = membership.startDate ?? getAcademyToday();
    const endDate = this.addDuration(
      startDate,
      membership.durationType,
      membership.durationDays,
    );

    membership.startDate = startDate;
    membership.endDate = endDate;
    membership.status = MembershipStatus.ACTIVE;
    membership.activatedAt = new Date();

    const saved = await membershipRepo.save(membership);

    await historyRepo.save(
      historyRepo.create({
        membershipId: saved.id,
        oldStatus,
        newStatus: MembershipStatus.ACTIVE,
        changedBy,
        reason: 'Membership activated after successful payment.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId: changedBy,
        action: 'membership.activated',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: saved.id,
        description: `Membership ${saved.membershipNumber} activated.`,
        oldValues: { status: oldStatus },
        newValues: {
          status: saved.status,
          startDate: saved.startDate,
          endDate: saved.endDate,
          activatedAt: saved.activatedAt,
        },
        ...requestInfo,
      },
      manager,
    );

    return saved;
  }

  /**
   * Expires active memberships whose end date is before today (academy date).
   * Idempotent and safe to run repeatedly.
   */
  async expireDueMemberships(
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ expired: number }> {
    return this.dataSource.transaction(async (manager) => {
      const today = getAcademyToday();
      const membershipRepo = manager.getRepository(StudentMembership);
      const historyRepo = manager.getRepository(
        MembershipStatusHistory,
      );

      const dueMemberships = await membershipRepo
        .createQueryBuilder('membership')
        .setLock('pessimistic_write')
        .where('membership.status = :status', {
          status: MembershipStatus.ACTIVE,
        })
        .andWhere('membership.endDate IS NOT NULL')
        .andWhere('membership.endDate < :today', { today })
        .getMany();

      for (const membership of dueMemberships) {
        const oldStatus = membership.status;

        membership.status = MembershipStatus.EXPIRED;

        await membershipRepo.save(membership);

        await historyRepo.save(
          historyRepo.create({
            membershipId: membership.id,
            oldStatus,
            newStatus: MembershipStatus.EXPIRED,
            changedBy: null,
            reason: 'Membership expired automatically.',
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId: null,
            action: 'membership.expired',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: membership.id,
            description: `Membership ${membership.membershipNumber} expired.`,
            oldValues: { status: oldStatus },
            newValues: { status: membership.status },
            ...requestInfo,
          },
          manager,
        );
      }

      return { expired: dueMemberships.length };
    });
  }
}
