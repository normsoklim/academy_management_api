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
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionBillingCycle } from './entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatusHistory } from './entities/subscription-status-history.entity.js';
import { SubscriptionStatus } from './enums/subscription-status.enum.js';
import { BillingCycleStatus } from './enums/billing-cycle-status.enum.js';
import { SubscribeDto } from './dto/subscribe.dto.js';
import { QuerySubscriptionDto } from './dto/query-subscription.dto.js';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto.js';
import { RetryBillingDto } from './dto/retry-billing.dto.js';
import {
  calculateNextBillingDate,
  SubscriptionBillingService,
} from './subscription-billing.service.js';

const AUDIT_ENTITY_TYPE = 'SUBSCRIPTION';
const UNIQUE_VIOLATION = '23505';

const DUPLICATE_BLOCKING_STATUSES = [
  SubscriptionStatus.PENDING_PAYMENT,
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.PAST_DUE,
  SubscriptionStatus.PAUSED,
];

const UNPAID_CYCLE_STATUSES = [
  BillingCycleStatus.PENDING,
  BillingCycleStatus.INVOICED,
  BillingCycleStatus.FAILED,
];

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly invoicesService: InvoicesService,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly billingService: SubscriptionBillingService,
  ) {}

  private async generateSubscriptionNumber(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('subscription_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a subscription number.');
    }

    const year = getAcademyToday().slice(0, 4);

    return `SUB-${year}-${String(sequence).padStart(6, '0')}`;
  }

  private async requireReadListScope(
    actorUserId: string,
  ): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'subscriptions.read',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You do not have access to subscriptions.',
      );
    }

    return scope;
  }

  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    subscription: Subscription,
    studentUserId?: string | null,
  ): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return scope;
    }

    if (scope === DataScope.OWN) {
      const ownerUserId =
        studentUserId ?? subscription.student?.userId ?? null;

      if (ownerUserId && ownerUserId === actorUserId) {
        return scope;
      }

      throw new ForbiddenException(
        'You do not have access to this subscription.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this subscription.',
    );
  }

  private async assertOwnsSubscription(
    manager: EntityManager,
    subscription: Subscription,
    actorUserId: string,
  ): Promise<void> {
    const student = await manager.getRepository(Student).findOne({
      where: { id: subscription.studentId },
    });

    if (!student || student.userId !== actorUserId) {
      throw new ForbiddenException(
        'You do not have access to this subscription.',
      );
    }
  }

  /**
   * Creates the pending subscription, first billing cycle, invoice and status
   * history inside the caller's transaction. The per-student advisory lock
   * serializes concurrent purchases even when no row exists yet to lock.
   */
  private async createPurchase(
    manager: EntityManager,
    student: Student,
    dto: SubscribeDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo,
  ): Promise<{
    subscription: Subscription;
    billingCycle: SubscriptionBillingCycle;
    invoice: Invoice;
    message: string;
  }> {
    const plan = await manager
      .getRepository(SubscriptionPlan)
      .createQueryBuilder('plan')
      .where('plan.id = :planId', { planId: dto.planId })
      .andWhere('plan.isActive = :active', { active: true })
      .andWhere('plan.isPublic = :isPublic', { isPublic: true })
      .setLock('pessimistic_read')
      .getOne();

    if (!plan) {
      throw new NotFoundException('Subscription plan is unavailable.');
    }

    if (plan.trialDays > 0) {
      throw new BadRequestException(
        'Subscription plans with trial days are not supported yet.',
      );
    }

    // Serialize all purchases for this student. Transaction-scoped advisory
    // locks are released automatically on commit or rollback.
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext($1::text)::bigint)`,
      [student.id],
    );

    const subscriptionRepo = manager.getRepository(Subscription);

    const duplicate = await subscriptionRepo
      .createQueryBuilder('subscription')
      .where('subscription.studentId = :studentId', {
        studentId: student.id,
      })
      .andWhere('subscription.planId = :planId', { planId: plan.id })
      .andWhere('subscription.status IN (:...statuses)', {
        statuses: DUPLICATE_BLOCKING_STATUSES,
      })
      .getOne();

    if (duplicate) {
      throw new ConflictException(
        'This student already has a pending or active subscription for this plan.',
      );
    }

    const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
    const historyRepo = manager.getRepository(
      SubscriptionStatusHistory,
    );

    const subscriptionNumber =
      await this.generateSubscriptionNumber(manager);

    const periodStart = new Date();
    const periodEnd = calculateNextBillingDate(
      periodStart,
      plan.billingInterval,
      plan.intervalCount,
    );

    // Plan price, currency and interval are snapshotted at purchase time.
    const subscription = subscriptionRepo.create({
      subscriptionNumber,
      studentId: student.id,
      planId: plan.id,
      status: SubscriptionStatus.PENDING_PAYMENT,
      planName: plan.name,
      billingInterval: plan.billingInterval,
      intervalCount: plan.intervalCount,
      price: plan.price,
      currency: plan.currency,
      trialEndsAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      nextBillingAt: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      cancellationReason: null,
      createdBy: actorUserId,
    });

    const savedSubscription = await subscriptionRepo.save(subscription);

    const billingCycle = await cycleRepo.save(
      cycleRepo.create({
        subscriptionId: savedSubscription.id,
        invoiceId: null,
        periodStart,
        periodEnd,
        amount: savedSubscription.price,
        currency: savedSubscription.currency,
        status: BillingCycleStatus.PENDING,
        attemptCount: 0,
        lastAttemptAt: null,
        paidAt: null,
        failureReason: null,
      }),
    );

    const invoice = await this.invoicesService.createSubscriptionInvoice(
      manager,
      {
        student,
        subscription: savedSubscription,
        billingCycle,
        createdBy: actorUserId,
        notes: dto.notes ?? null,
        requestInfo,
      },
    );

    billingCycle.invoiceId = invoice.id;
    billingCycle.status = BillingCycleStatus.INVOICED;
    const savedCycle = await cycleRepo.save(billingCycle);

    await historyRepo.save(
      historyRepo.create({
        subscriptionId: savedSubscription.id,
        oldStatus: null,
        newStatus: SubscriptionStatus.PENDING_PAYMENT,
        changedBy: actorUserId,
        reason: 'Subscription purchased; awaiting payment.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'subscription.purchased',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: savedSubscription.id,
        description: `Subscription ${savedSubscription.subscriptionNumber} purchased for plan ${savedSubscription.planName}.`,
        newValues: {
          subscriptionNumber: savedSubscription.subscriptionNumber,
          studentId: savedSubscription.studentId,
          planId: savedSubscription.planId,
          status: savedSubscription.status,
          planName: savedSubscription.planName,
          billingInterval: savedSubscription.billingInterval,
          intervalCount: savedSubscription.intervalCount,
          price: savedSubscription.price,
          currency: savedSubscription.currency,
        },
        metadata: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          billingCycleId: savedCycle.id,
          periodStart: savedCycle.periodStart,
          periodEnd: savedCycle.periodEnd,
        },
        ...requestInfo,
      },
      manager,
    );

    return {
      subscription: savedSubscription,
      billingCycle: savedCycle,
      invoice,
      message:
        'Subscription created. Complete payment to activate it.',
    };
  }

  async subscribeForUser(
    userId: string,
    dto: SubscribeDto,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      userId,
      'subscriptions.create',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException('You cannot create subscriptions.');
    }

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const studentRepo = manager.getRepository(Student);
        let student: Student | null;

        if (scope === DataScope.ALL && dto.studentId) {
          student = await studentRepo.findOne({
            where: { id: dto.studentId },
          });
        } else {
          student = await studentRepo.findOne({
            where: { userId },
          });

          if (
            student &&
            dto.studentId &&
            dto.studentId !== student.id
          ) {
            throw new ForbiddenException(
              'You cannot subscribe on behalf of another student.',
            );
          }
        }

        if (!student) {
          throw new NotFoundException(
            'Student profile not found for this account.',
          );
        }

        return this.createPurchase(
          manager,
          student,
          dto,
          userId,
          requestInfo,
        );
      });

      // Include both the nested subscription and top-level subscription fields
      // so clients can read either shape from the purchase response.
      return Object.assign({}, result.subscription, result);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Duplicate subscription or invoice reference.',
        );
      }

      throw error;
    }
  }

  async findAll(query: QuerySubscriptionDto, actorUserId: string) {
    const scope = await this.requireReadListScope(actorUserId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const queryBuilder = this.dataSource
      .getRepository(Subscription)
      .createQueryBuilder('subscription')
      .leftJoinAndSelect('subscription.student', 'student')
      .leftJoinAndSelect('subscription.plan', 'plan')
      .where('subscription.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('student.userId = :actorUserId', {
        actorUserId,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('subscription.status = :status', {
        status: query.status,
      });
    }

    // OWN-scope callers can only ever see their own subscriptions; any
    // studentId filter they send is ignored so it cannot widen or probe scope.
    if (query.studentId && scope !== DataScope.OWN) {
      queryBuilder.andWhere('subscription.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    const [data, total] = await queryBuilder
      .orderBy('subscription.createdAt', 'DESC')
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
  ): Promise<Subscription> {
    const subscription = await this.dataSource
      .getRepository(Subscription)
      .findOne({
        where: { id },
        relations: {
          student: true,
          plan: {
            features: true,
          },
          statusHistory: true,
          billingCycles: {
            invoice: true,
          },
        },
      });

    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'subscriptions.read',
      subscription,
    );

    return subscription;
  }

  async findBillingCycles(
    id: string,
    actorUserId: string,
  ): Promise<SubscriptionBillingCycle[]> {
    const subscription = await this.dataSource
      .getRepository(Subscription)
      .findOne({
        where: { id },
        relations: { student: true },
      });

    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'subscriptions.read',
      subscription,
    );

    return this.dataSource
      .getRepository(SubscriptionBillingCycle)
      .find({
        where: { subscriptionId: id },
        relations: { invoice: true },
        order: { periodStart: 'DESC' },
      });
  }

  async cancel(
    id: string,
    dto: CancelSubscriptionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Subscription> {
    const reason = dto.reason.trim();

    if (reason.length < 5) {
      throw new BadRequestException(
        'Cancellation reason must be at least 5 characters.',
      );
    }

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'subscriptions.cancel',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot cancel this subscription.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const subscription = await subscriptionRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      if (scope === DataScope.OWN) {
        await this.assertOwnsSubscription(
          manager,
          subscription,
          actorUserId,
        );
      }

      if (
        subscription.status === SubscriptionStatus.CANCELLED ||
        subscription.status === SubscriptionStatus.EXPIRED
      ) {
        throw new BadRequestException(
          'Subscription cannot be cancelled from its current status.',
        );
      }

      const now = new Date();

      if (
        dto.cancelAtPeriodEnd === true &&
        subscription.status === SubscriptionStatus.ACTIVE &&
        subscription.currentPeriodEnd &&
        subscription.currentPeriodEnd.getTime() > now.getTime()
      ) {
        subscription.cancelAtPeriodEnd = true;
        subscription.cancellationReason = reason;

        const saved = await subscriptionRepo.save(subscription);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'subscription.cancellation_scheduled',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Subscription ${saved.subscriptionNumber} scheduled to cancel at period end.`,
            newValues: {
              status: saved.status,
              cancelAtPeriodEnd: true,
              cancellationReason: saved.cancellationReason,
              currentPeriodEnd: saved.currentPeriodEnd,
            },
            metadata: { reason },
            ...requestInfo,
          },
          manager,
        );

        return saved;
      }

      const oldStatus = subscription.status;

      subscription.status = SubscriptionStatus.CANCELLED;
      subscription.cancelAtPeriodEnd = false;
      subscription.cancelledAt = now;
      subscription.cancellationReason = reason;

      const saved = await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: saved.id,
          oldStatus,
          newStatus: SubscriptionStatus.CANCELLED,
          changedBy: actorUserId,
          reason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'subscription.cancelled',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Subscription ${saved.subscriptionNumber} cancelled immediately.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: saved.status,
            cancelledAt: saved.cancelledAt,
            cancellationReason: saved.cancellationReason,
          },
          metadata: { reason, automatic: false },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async pause(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Subscription> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'subscriptions.manage',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot pause this subscription.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const subscription = await subscriptionRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      if (scope === DataScope.OWN) {
        await this.assertOwnsSubscription(
          manager,
          subscription,
          actorUserId,
        );
      }

      if (subscription.status !== SubscriptionStatus.ACTIVE) {
        throw new BadRequestException(
          'Only active subscriptions can be paused.',
        );
      }

      const oldStatus = subscription.status;

      subscription.status = SubscriptionStatus.PAUSED;
      const saved = await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: saved.id,
          oldStatus,
          newStatus: SubscriptionStatus.PAUSED,
          changedBy: actorUserId,
          reason: 'Subscription paused.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'subscription.paused',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Subscription ${saved.subscriptionNumber} paused.`,
          oldValues: { status: oldStatus },
          newValues: { status: saved.status },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async resume(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Subscription> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'subscriptions.manage',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot resume this subscription.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const subscription = await subscriptionRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      if (scope === DataScope.OWN) {
        await this.assertOwnsSubscription(
          manager,
          subscription,
          actorUserId,
        );
      }

      if (subscription.status !== SubscriptionStatus.PAUSED) {
        throw new BadRequestException(
          'Only paused subscriptions can be resumed.',
        );
      }

      const oldStatus = subscription.status;

      subscription.status = SubscriptionStatus.ACTIVE;
      const saved = await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: saved.id,
          oldStatus,
          newStatus: SubscriptionStatus.ACTIVE,
          changedBy: actorUserId,
          reason: 'Subscription resumed.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'subscription.resumed',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Subscription ${saved.subscriptionNumber} resumed.`,
          oldValues: { status: oldStatus },
          newValues: { status: saved.status },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  /**
   * Prepares an unpaid billing cycle/invoice for another payment attempt via
   * the existing Payment workflow. Never creates a duplicate invoice for the
   * same period; payment attempts themselves stay recorded on Payment rows.
   */
  async retryPayment(
    id: string,
    dto: RetryBillingDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'subscriptions.retry_payment',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You cannot retry payment for this subscription.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
      const invoiceRepo = manager.getRepository(Invoice);

      const subscription = await subscriptionRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      if (scope === DataScope.OWN) {
        await this.assertOwnsSubscription(
          manager,
          subscription,
          actorUserId,
        );
      }

      if (
        ![
          SubscriptionStatus.PENDING_PAYMENT,
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
        ].includes(subscription.status)
      ) {
        throw new BadRequestException(
          'Payment can only be retried for pending, active, or past-due subscriptions.',
        );
      }

      const now = new Date();
      let cycle: SubscriptionBillingCycle | null = null;

      if (dto.billingCycleId) {
        cycle = await cycleRepo.findOne({
          where: {
            id: dto.billingCycleId,
            subscriptionId: subscription.id,
          },
          lock: { mode: 'pessimistic_write' },
        });

        if (!cycle) {
          throw new NotFoundException('Billing cycle not found.');
        }
      } else if (dto.invoiceId) {
        cycle = await cycleRepo.findOne({
          where: {
            invoiceId: dto.invoiceId,
            subscriptionId: subscription.id,
          },
          lock: { mode: 'pessimistic_write' },
        });

        if (!cycle) {
          throw new NotFoundException(
            'Billing cycle for this invoice was not found.',
          );
        }
      } else {
        cycle = await cycleRepo
          .createQueryBuilder('cycle')
          .where('cycle.subscriptionId = :subscriptionId', {
            subscriptionId: subscription.id,
          })
          .andWhere('cycle.status IN (:...statuses)', {
            statuses: UNPAID_CYCLE_STATUSES,
          })
          .orderBy('cycle.periodStart', 'DESC')
          .setLock('pessimistic_write')
          .getOne();
      }

      let renewalInvoice: Invoice | null = null;

      if (!cycle) {
        if (
          subscription.status === SubscriptionStatus.ACTIVE &&
          !subscription.cancelAtPeriodEnd &&
          subscription.nextBillingAt &&
          subscription.nextBillingAt.getTime() <= now.getTime()
        ) {
          const renewal =
            await this.billingService.createRenewalCycleInTransaction(
              manager,
              subscription,
              now,
              requestInfo,
            );

          cycle = renewal.billingCycle;
          renewalInvoice = renewal.invoice;
        } else {
          throw new BadRequestException(
            'No unpaid billing cycle was found for this subscription.',
          );
        }
      }

      if (cycle.status === BillingCycleStatus.PAID) {
        throw new BadRequestException(
          'This billing cycle is already paid.',
        );
      }

      let invoice: Invoice | null = renewalInvoice;

      if (!invoice && cycle.invoiceId) {
        invoice = await invoiceRepo.findOne({
          where: { id: cycle.invoiceId },
        });
      }

      if (invoice) {
        if (
          invoice.status === InvoiceStatus.VOID ||
          invoice.status === InvoiceStatus.DRAFT
        ) {
          throw new BadRequestException(
            'Cannot retry payment for a voided or draft invoice.',
          );
        }

        if (invoice.status === InvoiceStatus.PAID) {
          throw new BadRequestException(
            'This invoice is already paid.',
          );
        }
      } else {
        const student = await manager.getRepository(Student).findOne({
          where: { id: subscription.studentId },
        });

        if (!student) {
          throw new NotFoundException('Student not found.');
        }

        invoice = await this.invoicesService.createSubscriptionInvoice(
          manager,
          {
            student,
            subscription,
            billingCycle: cycle,
            createdBy: actorUserId,
            notes: 'Retry payment requested.',
            requestInfo,
          },
        );

        cycle.invoiceId = invoice.id;
        cycle.status = BillingCycleStatus.INVOICED;
      }

      if (
        cycle.status === BillingCycleStatus.PENDING ||
        cycle.status === BillingCycleStatus.FAILED
      ) {
        cycle.status = BillingCycleStatus.INVOICED;
        cycle.failureReason = null;
      }

      cycle.attemptCount = (cycle.attemptCount ?? 0) + 1;
      cycle.lastAttemptAt = now;

      const savedCycle = await cycleRepo.save(cycle);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'subscription.payment_retry_requested',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Payment retry prepared for subscription ${subscription.subscriptionNumber} invoice ${invoice.invoiceNumber}.`,
          newValues: {
            billingCycleId: savedCycle.id,
            invoiceId: invoice.id,
            attemptCount: savedCycle.attemptCount,
            lastAttemptAt: savedCycle.lastAttemptAt,
          },
          metadata: {
            invoiceNumber: invoice.invoiceNumber,
            subscriptionNumber: subscription.subscriptionNumber,
          },
          ...requestInfo,
        },
        manager,
      );

      return {
        subscription,
        billingCycle: savedCycle,
        invoice,
        message:
          'Retry payment prepared. Complete the payment using the existing payment workflow.',
      };
    });
  }

  /**
   * Settles a subscription billing cycle after its invoice becomes fully paid.
   * Must be called inside the payment verification transaction.
   *
   * Idempotent: repeated callbacks for an already-paid cycle are no-ops.
   */
  async settleBillingCycleAfterPayment(
    manager: EntityManager,
    subscriptionId: string,
    invoiceId: string,
    changedBy: string | null,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Subscription> {
    const subscriptionRepo = manager.getRepository(Subscription);
    const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
    const invoiceRepo = manager.getRepository(Invoice);
    const historyRepo = manager.getRepository(
      SubscriptionStatusHistory,
    );

    // Lock order: subscription, billing cycle, invoice.
    const subscription = await subscriptionRepo.findOne({
      where: { id: subscriptionId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }

    const cycle = await cycleRepo.findOne({
      where: { invoiceId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!cycle) {
      throw new NotFoundException(
        'Subscription billing cycle not found for this invoice.',
      );
    }

    if (cycle.subscriptionId !== subscription.id) {
      throw new BadRequestException(
        'Billing cycle does not belong to this subscription.',
      );
    }

    const invoice = await invoiceRepo.findOne({
      where: { id: invoiceId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    // Partial payments do not mark the cycle paid or advance the period.
    if (
      invoice.status !== InvoiceStatus.PAID ||
      invoice.subscriptionId !== subscription.id
    ) {
      return subscription;
    }

    // Idempotency: repeated verification/provider callbacks must not advance
    // the period or activate twice.
    if (cycle.status === BillingCycleStatus.PAID) {
      return subscription;
    }

    const now = new Date();
    const oldCycleStatus = cycle.status;

    cycle.status = BillingCycleStatus.PAID;
    cycle.paidAt = now;
    cycle.lastAttemptAt = cycle.lastAttemptAt ?? now;
    cycle.failureReason = null;
    await cycleRepo.save(cycle);

    const oldStatus = subscription.status;

    if (
      oldStatus === SubscriptionStatus.CANCELLED ||
      oldStatus === SubscriptionStatus.EXPIRED
    ) {
      await this.auditLogsService.record(
        {
          actorUserId: changedBy,
          action: 'subscription.payment_received_after_closure',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Payment received for closed subscription ${subscription.subscriptionNumber}.`,
          newValues: {
            billingCycleId: cycle.id,
            cycleStatus: cycle.status,
            paidAt: cycle.paidAt,
          },
          metadata: {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            oldCycleStatus,
          },
          ...requestInfo,
        },
        manager,
      );

      return subscription;
    }

    let newStatus = oldStatus;

    if (
      oldStatus === SubscriptionStatus.PENDING_PAYMENT ||
      oldStatus === SubscriptionStatus.PAST_DUE
    ) {
      newStatus = SubscriptionStatus.ACTIVE;
    }

    const isFirstActivation =
      oldStatus === SubscriptionStatus.PENDING_PAYMENT ||
      (subscription.currentPeriodStart === null &&
        subscription.currentPeriodEnd === null);

    if (
      isFirstActivation ||
      !subscription.currentPeriodEnd ||
      cycle.periodEnd.getTime() > subscription.currentPeriodEnd.getTime()
    ) {
      subscription.currentPeriodStart = cycle.periodStart;
      subscription.currentPeriodEnd = cycle.periodEnd;
      subscription.nextBillingAt = cycle.periodEnd;
    } else if (!subscription.nextBillingAt) {
      subscription.nextBillingAt = cycle.periodEnd;
    }

    subscription.status = newStatus;
    const saved = await subscriptionRepo.save(subscription);

    if (oldStatus !== newStatus) {
      await historyRepo.save(
        historyRepo.create({
          subscriptionId: saved.id,
          oldStatus,
          newStatus,
          changedBy,
          reason:
            oldStatus === SubscriptionStatus.PENDING_PAYMENT
              ? 'Subscription activated after successful payment.'
              : 'Subscription restored to active after successful payment.',
        }),
      );
    }

    const action =
      oldStatus === SubscriptionStatus.PENDING_PAYMENT
        ? 'subscription.activated'
        : oldStatus === SubscriptionStatus.PAST_DUE
          ? 'subscription.reactivated'
          : 'subscription.renewed';

    const description =
      action === 'subscription.activated'
        ? `Subscription ${saved.subscriptionNumber} activated after payment of invoice ${invoice.invoiceNumber}.`
        : action === 'subscription.reactivated'
          ? `Subscription ${saved.subscriptionNumber} restored to active after payment of invoice ${invoice.invoiceNumber}.`
          : `Subscription ${saved.subscriptionNumber} billing cycle paid; invoice ${invoice.invoiceNumber}.`;

    await this.auditLogsService.record(
      {
        actorUserId: changedBy,
        action,
        entityType: AUDIT_ENTITY_TYPE,
        entityId: saved.id,
        description,
        oldValues: {
          status: oldStatus,
          cycleStatus: oldCycleStatus,
        },
        newValues: {
          status: saved.status,
          currentPeriodStart: saved.currentPeriodStart,
          currentPeriodEnd: saved.currentPeriodEnd,
          nextBillingAt: saved.nextBillingAt,
          cycleStatus: cycle.status,
          paidAt: cycle.paidAt,
        },
        metadata: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          billingCycleId: cycle.id,
        },
        ...requestInfo,
      },
      manager,
    );

    return saved;
  }
}
