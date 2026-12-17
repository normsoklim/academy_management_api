import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Cron } from '@nestjs/schedule';

import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import {
  getAcademyTimezone,
} from '../batches/utils/academy-date.util.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionBillingCycle } from './entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatusHistory } from './entities/subscription-status-history.entity.js';
import { BillingInterval } from './enums/billing-interval.enum.js';
import { BillingCycleStatus } from './enums/billing-cycle-status.enum.js';
import { SubscriptionStatus } from './enums/subscription-status.enum.js';

/** Initial policy: subscription invoices are due 3 days after issue. */
export const SUBSCRIPTION_INVOICE_DUE_DAYS = 3;

/** Initial policy: 7 days of grace after an invoice due date. */
export const SUBSCRIPTION_GRACE_PERIOD_DAYS = 7;

const AUDIT_ENTITY_TYPE = 'SUBSCRIPTION';

function addMonthsUtcClamped(start: Date, months: number): Date {
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const day = start.getUTCDate();

  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const targetDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      targetDay,
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ),
  );
}

/**
 * Calculates the next billing date in UTC.
 *
 * Monthly/quarterly/yearly intervals preserve the original day of month and
 * clamp to the last valid day when the target month is shorter (for example
 * Jan 31 + 1 month = Feb 28/29, and Feb 29 + 1 year = Feb 28).
 */
export function calculateNextBillingDate(
  start: Date,
  interval: BillingInterval,
  intervalCount: number,
): Date {
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) {
    throw new BadRequestException('Invalid billing start date.');
  }

  if (!Number.isInteger(intervalCount) || intervalCount < 1) {
    throw new BadRequestException('Invalid billing interval count.');
  }

  switch (interval) {
    case BillingInterval.WEEKLY: {
      const result = new Date(start.getTime());
      result.setUTCDate(result.getUTCDate() + 7 * intervalCount);
      return result;
    }

    case BillingInterval.MONTHLY:
      return addMonthsUtcClamped(start, intervalCount);

    case BillingInterval.QUARTERLY:
      return addMonthsUtcClamped(start, 3 * intervalCount);

    case BillingInterval.YEARLY:
      return addMonthsUtcClamped(start, 12 * intervalCount);

    default:
      throw new BadRequestException('Unsupported billing interval.');
  }
}

export interface RenewalCycleResult {
  billingCycle: SubscriptionBillingCycle;
  invoice: Invoice;
  created: boolean;
}

@Injectable()
export class SubscriptionBillingService {
  private readonly logger = new Logger(SubscriptionBillingService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly invoicesService: InvoicesService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private getAcademyDate(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: getAcademyTimezone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const get = (type: 'year' | 'month' | 'day'): string =>
      parts.find((part) => part.type === type)?.value ?? '';

    return `${get('year')}-${get('month')}-${get('day')}`;
  }

  private addDays(dateString: string, days: number): string {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    date.setUTCDate(date.getUTCDate() + days);

    return date.toISOString().slice(0, 10);
  }

  /**
   * Creates the next billing cycle and its invoice for a locked subscription.
   * Idempotent: if a cycle already exists for the exact period it is reused and
   * an invoice is created only when the cycle has none.
   */
  async createRenewalCycleInTransaction(
    manager: EntityManager,
    subscription: Subscription,
    now: Date = new Date(),
    requestInfo: AuditRequestInfo = {},
  ): Promise<RenewalCycleResult> {
    const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
    const subscriptionRepo = manager.getRepository(Subscription);

    const periodStart = subscription.nextBillingAt ?? subscription.currentPeriodEnd;

    if (!periodStart) {
      throw new BadRequestException(
        'Subscription has no next billing date.',
      );
    }

    const periodEnd = calculateNextBillingDate(
      periodStart,
      subscription.billingInterval,
      subscription.intervalCount,
    );

    const existing = await cycleRepo.findOne({
      where: {
        subscriptionId: subscription.id,
        periodStart,
        periodEnd,
      },
      relations: { invoice: true },
    });

    if (existing?.invoiceId && existing.invoice) {
      return {
        billingCycle: existing,
        invoice: existing.invoice,
        created: false,
      };
    }

    const student = await manager.getRepository(Student).findOne({
      where: { id: subscription.studentId },
    });

    if (!student) {
      throw new NotFoundException('Student not found.');
    }

    let cycle = existing;

    if (!cycle) {
      cycle = await cycleRepo.save(
        cycleRepo.create({
          subscriptionId: subscription.id,
          invoiceId: null,
          periodStart,
          periodEnd,
          amount: subscription.price,
          currency: subscription.currency,
          status: BillingCycleStatus.PENDING,
          attemptCount: 0,
          lastAttemptAt: null,
          paidAt: null,
          failureReason: null,
        }),
      );
    }

    const invoice = await this.invoicesService.createSubscriptionInvoice(
      manager,
      {
        student,
        subscription,
        billingCycle: cycle,
        createdBy: null,
        notes: `Subscription renewal - ${subscription.planName}`,
        requestInfo,
      },
    );

    cycle.invoiceId = invoice.id;
    cycle.status = BillingCycleStatus.INVOICED;
    const savedCycle = await cycleRepo.save(cycle);

    subscription.nextBillingAt = periodEnd;
    await subscriptionRepo.save(subscription);

    await this.auditLogsService.record(
      {
        actorUserId: null,
        action: 'subscription.renewal_invoiced',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: subscription.id,
        description: `Renewal invoice ${invoice.invoiceNumber} generated for subscription ${subscription.subscriptionNumber}.`,
        newValues: {
          billingCycleId: savedCycle.id,
          invoiceId: invoice.id,
          periodStart: savedCycle.periodStart,
          periodEnd: savedCycle.periodEnd,
          amount: savedCycle.amount,
          currency: savedCycle.currency,
          nextBillingAt: subscription.nextBillingAt,
        },
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          subscriptionNumber: subscription.subscriptionNumber,
          billingCycleId: savedCycle.id,
          generatedAt: now,
        },
        ...requestInfo,
      },
      manager,
    );

    return {
      billingCycle: savedCycle,
      invoice,
      created: !existing,
    };
  }

  /**
   * Renews one subscription inside its own transaction with a row lock.
   * Safe to call more than once for the same billing date.
   */
  async createRenewalForSubscription(
    subscriptionId: string,
    now: Date = new Date(),
    requestInfo: AuditRequestInfo = {},
  ): Promise<
    | ({ created: boolean; reason?: string } & Partial<RenewalCycleResult>)
  > {
    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);

      const subscription = await subscriptionRepo.findOne({
        where: { id: subscriptionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      if (subscription.status !== SubscriptionStatus.ACTIVE) {
        return { created: false, reason: `status_${subscription.status}` };
      }

      if (subscription.cancelAtPeriodEnd) {
        return { created: false, reason: 'cancel_at_period_end' };
      }

      if (
        !subscription.nextBillingAt ||
        subscription.nextBillingAt.getTime() > now.getTime()
      ) {
        return { created: false, reason: 'not_due' };
      }

      const result = await this.createRenewalCycleInTransaction(
        manager,
        subscription,
        now,
        requestInfo,
      );

      return {
        created: result.created,
        billingCycle: result.billingCycle,
        invoice: result.invoice,
      };
    });
  }

  /**
   * Processes all due active subscriptions in batches. Each subscription runs
   * in its own transaction so one failure cannot roll back the whole batch.
   */
  async processDueSubscriptions(
    now: Date = new Date(),
    batchSize = 100,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{
    processed: number;
    created: number;
    skipped: number;
    failed: number;
  }> {
    const repo = this.dataSource.getRepository(Subscription);
    const seenIds: string[] = [];
    let processed = 0;
    let created = 0;
    let skipped = 0;
    let failed = 0;

    while (true) {
      const query = repo
        .createQueryBuilder('subscription')
        .select('subscription.id', 'id')
        .where('subscription.status = :status', {
          status: SubscriptionStatus.ACTIVE,
        })
        .andWhere('subscription.cancelAtPeriodEnd = false')
        .andWhere('subscription.nextBillingAt IS NOT NULL')
        .andWhere('subscription.nextBillingAt <= :now', { now })
        .andWhere('subscription.deletedAt IS NULL');

      if (seenIds.length > 0) {
        query.andWhere('subscription.id NOT IN (:...seenIds)', { seenIds });
      }

      const candidates = await query
        .orderBy('subscription.nextBillingAt', 'ASC')
        .limit(batchSize)
        .getRawMany<{ id: string }>();

      if (candidates.length === 0) {
        break;
      }

      for (const candidate of candidates) {
        seenIds.push(candidate.id);
        processed += 1;

        try {
          const result = await this.createRenewalForSubscription(
            candidate.id,
            now,
            requestInfo,
          );

          if (result.created) {
            created += 1;
          } else {
            skipped += 1;
          }
        } catch (error) {
          failed += 1;
          this.logger.error(
            `Failed to create renewal for subscription ${candidate.id}.`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }

      if (candidates.length < batchSize) {
        break;
      }
    }

    return { processed, created, skipped, failed };
  }

  private async markCycleOverdue(
    cycleId: string,
    today: string,
    requestInfo: AuditRequestInfo,
  ): Promise<{ failedCycle: boolean; pastDue: boolean }> {
    return this.dataSource.transaction(async (manager) => {
      const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
      const subscriptionRepo = manager.getRepository(Subscription);
      const invoiceRepo = manager.getRepository(Invoice);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const initial = await cycleRepo.findOne({ where: { id: cycleId } });

      if (!initial) {
        return { failedCycle: false, pastDue: false };
      }

      // Lock order: subscription, billing cycle, invoice.
      const subscription = await subscriptionRepo.findOne({
        where: { id: initial.subscriptionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        return { failedCycle: false, pastDue: false };
      }

      const cycle = await cycleRepo.findOne({
        where: { id: cycleId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !cycle ||
        ![BillingCycleStatus.PENDING, BillingCycleStatus.INVOICED].includes(
          cycle.status,
        ) ||
        !cycle.invoiceId
      ) {
        return { failedCycle: false, pastDue: false };
      }

      const invoice = await invoiceRepo.findOne({
        where: { id: cycle.invoiceId },
      });

      if (
        !invoice ||
        !invoice.dueDate ||
        invoice.dueDate >= today ||
        [InvoiceStatus.PAID, InvoiceStatus.VOID, InvoiceStatus.DRAFT].includes(
          invoice.status,
        )
      ) {
        return { failedCycle: false, pastDue: false };
      }

      cycle.status = BillingCycleStatus.FAILED;
      cycle.failureReason = `Invoice ${invoice.invoiceNumber} is overdue.`;
      await cycleRepo.save(cycle);

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'subscription.billing_cycle_failed',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Billing cycle ${cycle.id} for subscription ${subscription.subscriptionNumber} failed: invoice ${invoice.invoiceNumber} is overdue.`,
          oldValues: { cycleStatus: BillingCycleStatus.INVOICED },
          newValues: {
            cycleStatus: cycle.status,
            failureReason: cycle.failureReason,
          },
          metadata: {
            billingCycleId: cycle.id,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            dueDate: invoice.dueDate,
          },
          ...requestInfo,
        },
        manager,
      );

      if (subscription.status !== SubscriptionStatus.ACTIVE) {
        return { failedCycle: true, pastDue: false };
      }

      const oldStatus = subscription.status;

      subscription.status = SubscriptionStatus.PAST_DUE;
      await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: subscription.id,
          oldStatus,
          newStatus: SubscriptionStatus.PAST_DUE,
          changedBy: null,
          reason: `Subscription invoice ${invoice.invoiceNumber} is overdue.`,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'subscription.past_due',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Subscription ${subscription.subscriptionNumber} became past due.`,
          oldValues: { status: oldStatus },
          newValues: { status: subscription.status },
          metadata: {
            billingCycleId: cycle.id,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
          },
          ...requestInfo,
        },
        manager,
      );

      return { failedCycle: true, pastDue: true };
    });
  }

  private async expireAfterGrace(
    subscriptionId: string,
    cutoffDate: string,
    requestInfo: AuditRequestInfo,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const cycleRepo = manager.getRepository(SubscriptionBillingCycle);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const subscription = await subscriptionRepo.findOne({
        where: { id: subscriptionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !subscription ||
        subscription.status !== SubscriptionStatus.PAST_DUE
      ) {
        return false;
      }

      const overdueCycle = await cycleRepo
        .createQueryBuilder('cycle')
        .innerJoin('cycle.invoice', 'invoice')
        .where('cycle.subscriptionId = :subscriptionId', {
          subscriptionId: subscription.id,
        })
        .andWhere('cycle.status = :failed', {
          failed: BillingCycleStatus.FAILED,
        })
        .andWhere('invoice.dueDate < :cutoffDate', { cutoffDate })
        .andWhere('invoice.status NOT IN (:...excluded)', {
          excluded: [
            InvoiceStatus.PAID,
            InvoiceStatus.VOID,
            InvoiceStatus.DRAFT,
          ],
        })
        .getOne();

      if (!overdueCycle) {
        return false;
      }

      const oldStatus = subscription.status;

      subscription.status = SubscriptionStatus.EXPIRED;
      await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: subscription.id,
          oldStatus,
          newStatus: SubscriptionStatus.EXPIRED,
          changedBy: null,
          reason: 'Subscription expired after the payment grace period.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'subscription.expired',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Subscription ${subscription.subscriptionNumber} expired after the grace period.`,
          oldValues: { status: oldStatus },
          newValues: { status: subscription.status },
          metadata: {
            billingCycleId: overdueCycle.id,
            invoiceId: overdueCycle.invoiceId,
          },
          ...requestInfo,
        },
        manager,
      );

      return true;
    });
  }

  /**
   * Marks overdue unpaid billing cycles FAILED, moves active subscriptions to
   * PAST_DUE and expires past-due subscriptions once the grace period ends.
   * Every step is idempotent and safe to run repeatedly.
   */
  async processOverdueSubscriptions(
    now: Date = new Date(),
    requestInfo: AuditRequestInfo = {},
  ): Promise<{
    failedCycles: number;
    pastDue: number;
    expired: number;
  }> {
    const today = this.getAcademyDate(now);
    const cutoffDate = this.addDays(
      today,
      -SUBSCRIPTION_GRACE_PERIOD_DAYS,
    );

    const cycleRepo = this.dataSource.getRepository(
      SubscriptionBillingCycle,
    );
    const dueCycles = await cycleRepo
      .createQueryBuilder('cycle')
      .innerJoinAndSelect('cycle.invoice', 'invoice')
      .where('cycle.status IN (:...statuses)', {
        statuses: [
          BillingCycleStatus.PENDING,
          BillingCycleStatus.INVOICED,
        ],
      })
      .andWhere('invoice.dueDate IS NOT NULL')
      .andWhere('invoice.dueDate < :today', { today })
      .andWhere('invoice.status NOT IN (:...excluded)', {
        excluded: [
          InvoiceStatus.PAID,
          InvoiceStatus.VOID,
          InvoiceStatus.DRAFT,
        ],
      })
      .getMany();

    let failedCycles = 0;
    let pastDue = 0;

    for (const cycle of dueCycles) {
      try {
        const result = await this.markCycleOverdue(
          cycle.id,
          today,
          requestInfo,
        );

        if (result.failedCycle) {
          failedCycles += 1;
        }

        if (result.pastDue) {
          pastDue += 1;
        }
      } catch (error) {
        this.logger.error(
          `Failed to process overdue billing cycle ${cycle.id}.`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    const subscriptionRepo = this.dataSource.getRepository(Subscription);
    const expiredCandidates = await subscriptionRepo
      .createQueryBuilder('subscription')
      .innerJoin('subscription.billingCycles', 'cycle')
      .innerJoin('cycle.invoice', 'invoice')
      .select('subscription.id', 'id')
      .distinct(true)
      .where('subscription.status = :status', {
        status: SubscriptionStatus.PAST_DUE,
      })
      .andWhere('cycle.status = :failed', {
        failed: BillingCycleStatus.FAILED,
      })
      .andWhere('invoice.dueDate IS NOT NULL')
      .andWhere('invoice.dueDate < :cutoffDate', { cutoffDate })
      .andWhere('invoice.status NOT IN (:...excluded)', {
        excluded: [
          InvoiceStatus.PAID,
          InvoiceStatus.VOID,
          InvoiceStatus.DRAFT,
        ],
      })
      .getRawMany<{ id: string }>();

    let expired = 0;

    for (const candidate of expiredCandidates) {
      try {
        const didExpire = await this.expireAfterGrace(
          candidate.id,
          cutoffDate,
          requestInfo,
        );

        if (didExpire) {
          expired += 1;
        }
      } catch (error) {
        this.logger.error(
          `Failed to expire subscription ${candidate.id}.`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    return { failedCycles, pastDue, expired };
  }

  private async cancelScheduledSubscription(
    subscriptionId: string,
    now: Date,
    requestInfo: AuditRequestInfo,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const subscriptionRepo = manager.getRepository(Subscription);
      const historyRepo = manager.getRepository(
        SubscriptionStatusHistory,
      );

      const subscription = await subscriptionRepo.findOne({
        where: { id: subscriptionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !subscription ||
        !subscription.cancelAtPeriodEnd ||
        !subscription.currentPeriodEnd ||
        subscription.currentPeriodEnd.getTime() > now.getTime() ||
        ![
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
          SubscriptionStatus.PAUSED,
        ].includes(subscription.status)
      ) {
        return false;
      }

      const oldStatus = subscription.status;
      const reason =
        subscription.cancellationReason ??
        'Cancelled at the end of the billing period.';

      subscription.status = SubscriptionStatus.CANCELLED;
      subscription.cancelledAt = now;
      subscription.cancellationReason = reason;
      subscription.cancelAtPeriodEnd = false;
      await subscriptionRepo.save(subscription);

      await historyRepo.save(
        historyRepo.create({
          subscriptionId: subscription.id,
          oldStatus,
          newStatus: SubscriptionStatus.CANCELLED,
          changedBy: null,
          reason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'subscription.cancelled',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: subscription.id,
          description: `Subscription ${subscription.subscriptionNumber} cancelled at the end of its billing period.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: subscription.status,
            cancelledAt: subscription.cancelledAt,
            cancellationReason: subscription.cancellationReason,
          },
          metadata: { automatic: true },
          ...requestInfo,
        },
        manager,
      );

      return true;
    });
  }

  /**
   * Concludes subscriptions that were marked cancelAtPeriodEnd once their paid
   * period has ended. Does not create any new billing cycle.
   */
  async processScheduledCancellations(
    now: Date = new Date(),
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ cancelled: number }> {
    const repo = this.dataSource.getRepository(Subscription);
    const candidates = await repo
      .createQueryBuilder('subscription')
      .select('subscription.id', 'id')
      .where('subscription.cancelAtPeriodEnd = true')
      .andWhere('subscription.currentPeriodEnd IS NOT NULL')
      .andWhere('subscription.currentPeriodEnd <= :now', { now })
      .andWhere('subscription.status IN (:...statuses)', {
        statuses: [
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.PAST_DUE,
          SubscriptionStatus.PAUSED,
        ],
      })
      .andWhere('subscription.deletedAt IS NULL')
      .getRawMany<{ id: string }>();

    let cancelled = 0;

    for (const candidate of candidates) {
      try {
        const didCancel = await this.cancelScheduledSubscription(
          candidate.id,
          now,
          requestInfo,
        );

        if (didCancel) {
          cancelled += 1;
        }
      } catch (error) {
        this.logger.error(
          `Failed to cancel subscription ${candidate.id}.`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    return { cancelled };
  }

  /**
   * Daily scheduler. Each underlying operation is transactional/idempotent so
   * repeated or overlapping runs cannot duplicate billing cycles or invoices.
   * For multiple app instances use a distributed lock or database-backed queue.
   */
  @Cron('0 3 * * *', { timeZone: getAcademyTimezone() })
  async handleScheduledBilling(): Promise<void> {
    const now = new Date();

    try {
      const cancellations = await this.processScheduledCancellations(now);

      if (cancellations.cancelled > 0) {
        this.logger.log(
          `Cancelled ${cancellations.cancelled} subscription(s) at period end.`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Failed to process scheduled subscription cancellations.',
        error instanceof Error ? error.stack : undefined,
      );
    }

    try {
      const overdue = await this.processOverdueSubscriptions(now);

      if (overdue.failedCycles > 0 || overdue.expired > 0) {
        this.logger.log(
          `Overdue processing: ${overdue.failedCycles} failed cycle(s), ${overdue.pastDue} past due, ${overdue.expired} expired.`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Failed to process overdue subscriptions.',
        error instanceof Error ? error.stack : undefined,
      );
    }

    try {
      const due = await this.processDueSubscriptions(now);

      if (due.created > 0) {
        this.logger.log(
          `Generated ${due.created} subscription renewal invoice(s).`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Failed to process due subscriptions.',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
