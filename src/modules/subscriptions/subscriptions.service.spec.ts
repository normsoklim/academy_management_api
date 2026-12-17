import { ConflictException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { SubscriptionsService } from './subscriptions.service.js';
import { SubscriptionBillingService } from './subscription-billing.service.js';
import { Subscription } from './entities/subscription.entity.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { SubscriptionBillingCycle } from './entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatusHistory } from './entities/subscription-status-history.entity.js';
import { SubscriptionStatus } from './enums/subscription-status.enum.js';
import { BillingCycleStatus } from './enums/billing-cycle-status.enum.js';
import { BillingInterval } from './enums/billing-interval.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

const ACTOR_ID = '00000000-0000-4000-8000-000000000099';
const STUDENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50501';
const STUDENT_USER_ID = '00000000-0000-4000-8000-0000000000aa';
const PLAN_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50502';
const SUBSCRIPTION_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50503';
const CYCLE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50504';
const INVOICE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50505';

function createSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: SUBSCRIPTION_ID,
    subscriptionNumber: 'SUB-2026-000001',
    studentId: STUDENT_ID,
    planId: PLAN_ID,
    status: SubscriptionStatus.ACTIVE,
    planName: 'Gold',
    billingInterval: BillingInterval.MONTHLY,
    intervalCount: 1,
    price: '50.00',
    currency: 'USD',
    trialEndsAt: null,
    currentPeriodStart: new Date('2026-01-01T00:00:00.000Z'),
    currentPeriodEnd: new Date('2026-02-01T00:00:00.000Z'),
    nextBillingAt: new Date('2026-02-01T00:00:00.000Z'),
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    cancellationReason: null,
    createdBy: ACTOR_ID,
    ...overrides,
  } as Subscription;
}

function createService(options: {
  manager: EntityManager;
  scope?: DataScope;
  repository?: unknown;
}) {
  const dataSource = {
    transaction: vi.fn(
      async (work: (entityManager: EntityManager) => Promise<unknown>) =>
        work(options.manager),
    ),
    getRepository: vi.fn((entity: unknown) => {
      if (options.repository) return options.repository;
      throw new Error(`Repository not mocked for ${String(entity)}`);
    }),
  } as unknown as DataSource;

  const invoicesService = {
    createSubscriptionInvoice: vi.fn(),
  };
  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };
  const dataScopeService = {
    requireScope: vi
      .fn()
      .mockResolvedValue(options.scope ?? DataScope.ALL),
  };
  const billingService = {
    createRenewalCycleInTransaction: vi.fn(),
  };

  const service = new SubscriptionsService(
    dataSource,
    invoicesService as unknown as InvoicesService,
    auditLogsService as unknown as AuditLogsService,
    dataScopeService as unknown as DataScopeService,
    billingService as unknown as SubscriptionBillingService,
  );

  return {
    service,
    dataSource,
    invoicesService,
    auditLogsService,
    dataScopeService,
    billingService,
  };
}

describe('SubscriptionsService', () => {
  describe('subscribeForUser', () => {
    it('derives the student from the authenticated user in self-service and creates pending subscription, cycle, invoice and history', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-31T10:00:00.000Z'));

      try {
        const plan = {
          id: PLAN_ID,
          code: 'GOLD',
          name: 'Gold',
          billingInterval: BillingInterval.MONTHLY,
          intervalCount: 1,
          price: '50.00',
          currency: 'USD',
          trialDays: 0,
          isActive: true,
          isPublic: true,
        };
        const planQb = {
          where: vi.fn().mockReturnThis(),
          andWhere: vi.fn().mockReturnThis(),
          setLock: vi.fn().mockReturnThis(),
          getOne: vi.fn().mockResolvedValue(plan),
        };
        const duplicateQb = {
          where: vi.fn().mockReturnThis(),
          andWhere: vi.fn().mockReturnThis(),
          getOne: vi.fn().mockResolvedValue(null),
        };
        const subscriptionRepo = {
          createQueryBuilder: vi.fn(() => duplicateQb),
          create: vi.fn((input: Partial<Subscription>) => input),
          save: vi.fn(async (input: Subscription) =>
            Object.assign({}, input, { id: SUBSCRIPTION_ID }),
          ),
        };
        const cycleRepo = {
          create: vi.fn((input: Partial<SubscriptionBillingCycle>) => input),
          save: vi.fn(async (input: SubscriptionBillingCycle) =>
            Object.assign({}, input, { id: CYCLE_ID }),
          ),
        };
        const historyRepo = {
          create: vi.fn((input: Partial<SubscriptionStatusHistory>) => input),
          save: vi.fn(async (input: unknown) => input),
        };
        const studentRepo = {
          findOne: vi.fn(async () => ({
            id: STUDENT_ID,
            userId: STUDENT_USER_ID,
            firstName: 'Sok',
            lastName: 'Dara',
            email: 'sok@example.com',
            phone: '012345678',
          })),
        };
        const invoice = {
          id: INVOICE_ID,
          invoiceNumber: 'INV-2026-000001',
          status: InvoiceStatus.ISSUED,
        } as Invoice;

        const manager = {
          getRepository: vi.fn((entity: unknown) => {
            if (entity === SubscriptionPlan) {
              return { createQueryBuilder: vi.fn(() => planQb) };
            }
            if (entity === Subscription) return subscriptionRepo;
            if (entity === SubscriptionBillingCycle) return cycleRepo;
            if (entity === SubscriptionStatusHistory) return historyRepo;
            if (entity === Student) return studentRepo;
            throw new Error('Repository not mocked');
          }),
          query: vi.fn(async (sql: string) => {
            if (sql.includes('pg_advisory_xact_lock')) return [];
            if (sql.includes('subscription_number_seq')) {
              return [{ sequence: '7' }];
            }
            return [];
          }),
        } as unknown as EntityManager;

        const {
          service,
          invoicesService,
          auditLogsService,
        } = createService({ manager, scope: DataScope.OWN });
        invoicesService.createSubscriptionInvoice.mockResolvedValue(invoice);

        const result = await service.subscribeForUser(STUDENT_USER_ID, {
          planId: PLAN_ID,
        });

        expect(studentRepo.findOne).toHaveBeenCalledWith({
          where: { userId: STUDENT_USER_ID },
        });
        expect(subscriptionRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            subscriptionNumber: 'SUB-2026-000007',
            studentId: STUDENT_ID,
            planId: PLAN_ID,
            status: SubscriptionStatus.PENDING_PAYMENT,
            planName: 'Gold',
            price: '50.00',
            currency: 'USD',
            createdBy: STUDENT_USER_ID,
          }),
        );
        expect(cycleRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            subscriptionId: SUBSCRIPTION_ID,
            periodStart: new Date('2026-01-31T10:00:00.000Z'),
            periodEnd: new Date('2026-02-28T10:00:00.000Z'),
            status: BillingCycleStatus.PENDING,
          }),
        );
        expect(invoicesService.createSubscriptionInvoice).toHaveBeenCalledWith(
          manager,
          expect.objectContaining({
            subscription: expect.objectContaining({
              subscriptionNumber: 'SUB-2026-000007',
            }),
          }),
        );
        expect(historyRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            oldStatus: null,
            newStatus: SubscriptionStatus.PENDING_PAYMENT,
            changedBy: STUDENT_USER_ID,
          }),
        );
        expect(auditLogsService.record).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'subscription.purchased',
            entityId: SUBSCRIPTION_ID,
          }),
          manager,
        );
        expect(result.invoice.id).toBe(INVOICE_ID);
        expect(result.billingCycle.invoiceId).toBe(INVOICE_ID);
        expect(result.status).toBe(SubscriptionStatus.PENDING_PAYMENT);
      } finally {
        vi.useRealTimers();
      }
    });

    it('rejects a duplicate pending or active subscription for the same plan', async () => {
      const plan = {
        id: PLAN_ID,
        name: 'Gold',
        billingInterval: BillingInterval.MONTHLY,
        intervalCount: 1,
        price: '50.00',
        currency: 'USD',
        trialDays: 0,
        isActive: true,
        isPublic: true,
      };
      const planQb = {
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        setLock: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue(plan),
      };
      const duplicateQb = {
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ id: 'existing' }),
      };
      const subscriptionRepo = {
        createQueryBuilder: vi.fn(() => duplicateQb),
        save: vi.fn(),
      };
      const studentRepo = {
        findOne: vi.fn(async () => ({
          id: STUDENT_ID,
          userId: STUDENT_USER_ID,
        })),
      };
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === SubscriptionPlan) {
            return { createQueryBuilder: vi.fn(() => planQb) };
          }
          if (entity === Subscription) return subscriptionRepo;
          if (entity === Student) return studentRepo;
          throw new Error('Repository not mocked');
        }),
        query: vi.fn(async () => []),
      } as unknown as EntityManager;

      const { service, invoicesService } = createService({
        manager,
        scope: DataScope.OWN,
      });

      await expect(
        service.subscribeForUser(STUDENT_USER_ID, { planId: PLAN_ID }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(invoicesService.createSubscriptionInvoice).not.toHaveBeenCalled();
      expect(subscriptionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('ignores studentId for OWN scope so a student cannot query another student', async () => {
      const qb = {
        leftJoinAndSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        take: vi.fn().mockReturnThis(),
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[createSubscription()], 1]),
      };
      const repository = { createQueryBuilder: vi.fn(() => qb) };
      const { service } = createService({
        manager: {} as EntityManager,
        scope: DataScope.OWN,
        repository,
      });

      await service.findAll(
        { page: 1, limit: 20, studentId: 'another-student' },
        STUDENT_USER_ID,
      );

      expect(qb.andWhere).toHaveBeenCalledWith(
        'student.userId = :actorUserId',
        { actorUserId: STUDENT_USER_ID },
      );
      expect(
        qb.andWhere.mock.calls.some((call) =>
          String(call[0]).includes('subscription.studentId'),
        ),
      ).toBe(false);
    });
  });

  describe('cancel', () => {
    it('schedules cancellation at period end without cancelling access immediately', async () => {
      const subscription = createSubscription();
      const subscriptionRepo = {
        findOne: vi.fn().mockResolvedValue(subscription),
        save: vi.fn(async (entity: Subscription) => entity),
      };
      const historyRepo = {
        create: vi.fn(),
        save: vi.fn(),
      };
      const studentRepo = {
        findOne: vi.fn().mockResolvedValue({
          id: STUDENT_ID,
          userId: ACTOR_ID,
        }),
      };
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === Subscription) return subscriptionRepo;
          if (entity === SubscriptionStatusHistory) return historyRepo;
          if (entity === Student) return studentRepo;
          throw new Error('Repository not mocked');
        }),
      } as unknown as EntityManager;

      const { service, auditLogsService } = createService({
        manager,
        scope: DataScope.OWN,
      });

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-15T00:00:00.000Z'));

      try {
        const result = await service.cancel(
          SUBSCRIPTION_ID,
          { reason: 'Too expensive', cancelAtPeriodEnd: true },
          ACTOR_ID,
        );

        expect(result.status).toBe(SubscriptionStatus.ACTIVE);
        expect(result.cancelAtPeriodEnd).toBe(true);
        expect(result.cancelledAt).toBeNull();
        expect(result.cancellationReason).toBe('Too expensive');
        expect(historyRepo.save).not.toHaveBeenCalled();
        expect(auditLogsService.record).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'subscription.cancellation_scheduled',
          }),
          manager,
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('retryPayment', () => {
    it('reuses the existing failed-cycle invoice instead of duplicating it', async () => {
      const subscription = createSubscription();
      const cycle = {
        id: CYCLE_ID,
        subscriptionId: SUBSCRIPTION_ID,
        invoiceId: INVOICE_ID,
        periodStart: new Date('2026-01-01T00:00:00.000Z'),
        periodEnd: new Date('2026-02-01T00:00:00.000Z'),
        amount: '50.00',
        currency: 'USD',
        status: BillingCycleStatus.FAILED,
        attemptCount: 0,
        lastAttemptAt: null,
        paidAt: null,
        failureReason: 'Overdue',
      } as SubscriptionBillingCycle;
      const invoice = {
        id: INVOICE_ID,
        invoiceNumber: 'INV-2026-000010',
        subscriptionId: SUBSCRIPTION_ID,
        status: InvoiceStatus.ISSUED,
      } as Invoice;
      const subscriptionRepo = {
        findOne: vi.fn().mockResolvedValue(subscription),
      };
      const cycleRepo = {
        findOne: vi.fn().mockResolvedValue(cycle),
        save: vi.fn(async (entity: SubscriptionBillingCycle) => entity),
      };
      const invoiceRepo = {
        findOne: vi.fn().mockResolvedValue(invoice),
      };
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === Subscription) return subscriptionRepo;
          if (entity === SubscriptionBillingCycle) return cycleRepo;
          if (entity === Invoice) return invoiceRepo;
          throw new Error('Repository not mocked');
        }),
      } as unknown as EntityManager;

      const { service, invoicesService, auditLogsService } = createService({
        manager,
        scope: DataScope.ALL,
      });

      const result = await service.retryPayment(
        SUBSCRIPTION_ID,
        { billingCycleId: CYCLE_ID },
        ACTOR_ID,
      );

      expect(invoicesService.createSubscriptionInvoice).not.toHaveBeenCalled();
      expect(cycleRepo.save).toHaveBeenCalledTimes(1);
      expect(result.invoice.id).toBe(INVOICE_ID);
      expect(result.billingCycle.status).toBe(BillingCycleStatus.INVOICED);
      expect(result.billingCycle.failureReason).toBeNull();
      expect(result.billingCycle.attemptCount).toBe(1);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'subscription.payment_retry_requested',
        }),
        manager,
      );
    });
  });

  describe('settleBillingCycleAfterPayment', () => {
    it('activates a pending subscription and is idempotent on repeated calls', async () => {
      const subscription = createSubscription({
        status: SubscriptionStatus.PENDING_PAYMENT,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        nextBillingAt: null,
      });
      const cycle = {
        id: CYCLE_ID,
        subscriptionId: SUBSCRIPTION_ID,
        invoiceId: INVOICE_ID,
        periodStart: new Date('2026-01-31T10:00:00.000Z'),
        periodEnd: new Date('2026-02-28T10:00:00.000Z'),
        status: BillingCycleStatus.INVOICED,
        paidAt: null,
        lastAttemptAt: null,
        failureReason: null,
      } as SubscriptionBillingCycle;
      const invoice = {
        id: INVOICE_ID,
        invoiceNumber: 'INV-2026-000001',
        subscriptionId: SUBSCRIPTION_ID,
        status: InvoiceStatus.PAID,
      } as Invoice;
      const subscriptionRepo = {
        findOne: vi.fn().mockResolvedValue(subscription),
        save: vi.fn(async (entity: Subscription) => entity),
      };
      const cycleRepo = {
        findOne: vi.fn().mockResolvedValue(cycle),
        save: vi.fn(async (entity: SubscriptionBillingCycle) => entity),
      };
      const invoiceRepo = {
        findOne: vi.fn().mockResolvedValue(invoice),
      };
      const historyRepo = {
        create: vi.fn((input: Partial<SubscriptionStatusHistory>) => input),
        save: vi.fn(async (input: unknown) => input),
      };
      const manager = {
        getRepository: vi.fn((entity: unknown) => {
          if (entity === Subscription) return subscriptionRepo;
          if (entity === SubscriptionBillingCycle) return cycleRepo;
          if (entity === Invoice) return invoiceRepo;
          if (entity === SubscriptionStatusHistory) return historyRepo;
          throw new Error('Repository not mocked');
        }),
      } as unknown as EntityManager;

      const { service, auditLogsService } = createService({
        manager,
        scope: DataScope.ALL,
      });

      const first = await service.settleBillingCycleAfterPayment(
        manager,
        SUBSCRIPTION_ID,
        INVOICE_ID,
        ACTOR_ID,
      );

      expect(first.status).toBe(SubscriptionStatus.ACTIVE);
      expect(first.currentPeriodStart).toEqual(
        new Date('2026-01-31T10:00:00.000Z'),
      );
      expect(first.currentPeriodEnd).toEqual(
        new Date('2026-02-28T10:00:00.000Z'),
      );
      expect(first.nextBillingAt).toEqual(
        new Date('2026-02-28T10:00:00.000Z'),
      );
      expect(cycle.status).toBe(BillingCycleStatus.PAID);
      expect(historyRepo.save).toHaveBeenCalledTimes(1);
      expect(auditLogsService.record).toHaveBeenCalledTimes(1);

      await service.settleBillingCycleAfterPayment(
        manager,
        SUBSCRIPTION_ID,
        INVOICE_ID,
        ACTOR_ID,
      );

      expect(cycleRepo.save).toHaveBeenCalledTimes(1);
      expect(subscriptionRepo.save).toHaveBeenCalledTimes(1);
      expect(historyRepo.save).toHaveBeenCalledTimes(1);
      expect(auditLogsService.record).toHaveBeenCalledTimes(1);
    });
  });
});
