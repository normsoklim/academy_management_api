import { BadRequestException, ConflictException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { MembershipsService } from './memberships.service.js';
import { MembershipPlan } from './entities/membership-plan.entity.js';
import { StudentMembership } from './entities/student-membership.entity.js';
import { MembershipStatusHistory } from './entities/membership-status-history.entity.js';
import { MembershipStatus } from './enums/membership-status.enum.js';
import { MembershipDuration } from './enums/membership-duration.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

const STUDENT_ID = '2f1c2b4a-5d6e-4f70-8a91-b2c3d4e50501';
const USER_ID = '2f1c2b4a-5d6e-4f70-8a91-b2c3d4e50502';
const MEMBERSHIP_ID = '2f1c2b4a-5d6e-4f70-8a91-b2c3d4e50503';
const PLAN_ID = '2f1c2b4a-5d6e-4f70-8a91-b2c3d4e50504';
const INVOICE_ID = '2f1c2b4a-5d6e-4f70-8a91-b2c3d4e50505';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildMembership(
  overrides: Partial<StudentMembership> = {},
): StudentMembership {
  return {
    id: MEMBERSHIP_ID,
    membershipNumber: 'MEM-2026-000042',
    studentId: STUDENT_ID,
    planId: PLAN_ID,
    status: MembershipStatus.PENDING_PAYMENT,
    planName: 'Gold',
    durationType: MembershipDuration.MONTHLY,
    durationDays: null,
    price: '50.00',
    currency: 'USD',
    startDate: null,
    endDate: null,
    autoRenew: false,
    activatedAt: null,
    cancelledAt: null,
    cancelReason: null,
    createdBy: ACTOR_ID,
    ...overrides,
  } as StudentMembership;
}

function buildPlan(overrides: Partial<MembershipPlan> = {}): MembershipPlan {
  return {
    id: PLAN_ID,
    code: 'GOLD',
    name: 'Gold',
    description: 'Gold membership',
    durationType: MembershipDuration.MONTHLY,
    durationDays: null,
    price: '50.00',
    currency: 'USD',
    isActive: true,
    isPublic: true,
    sortOrder: 1,
    ...overrides,
  } as MembershipPlan;
}

function chainable(result: unknown) {
  const builder = {
    where: vi.fn(),
    andWhere: vi.fn(),
    setLock: vi.fn(),
    getOne: vi.fn().mockResolvedValue(result),
    getMany: vi.fn().mockResolvedValue(result),
  };

  builder.where.mockReturnValue(builder);
  builder.andWhere.mockReturnValue(builder);
  builder.setLock.mockReturnValue(builder);

  return builder;
}

function createRepository(overrides: Record<string, unknown> = {}) {
  return {
    findOne: vi.fn(),
    create: vi.fn((input: unknown) => input),
    save: vi.fn(async (entity: unknown) => entity),
    createQueryBuilder: vi.fn(),
    ...overrides,
  };
}

function createService(overrides?: {
  query?: ReturnType<typeof vi.fn>;
  repositories?: Map<unknown, ReturnType<typeof createRepository>>;
}) {
  const repositories = overrides?.repositories ?? new Map();
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      const repository = repositories.get(entity);

      if (!repository) {
        throw new Error('Repository not mocked');
      }

      return repository;
    }),
    query: overrides?.query ?? vi.fn().mockResolvedValue([]),
  };

  const dataSource = {
    transaction: vi.fn(
      async (work: (entityManager: EntityManager) => Promise<unknown>) =>
        work(manager as unknown as EntityManager),
    ),
    getRepository: vi.fn(),
  };

  const invoicesService = {
    createMembershipInvoice: vi.fn().mockResolvedValue({
      id: INVOICE_ID,
      invoiceNumber: 'INV-2026-000100',
    } as Invoice),
  };
  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };
  const dataScopeService = {
    requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
  };

  const service = new MembershipsService(
    dataSource as unknown as DataSource,
    invoicesService as unknown as InvoicesService,
    auditLogsService as unknown as AuditLogsService,
    dataScopeService as unknown as DataScopeService,
  );

  return {
    service,
    manager,
    dataSource,
    invoicesService,
    auditLogsService,
    dataScopeService,
  };
}

describe('MembershipsService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('purchaseForUser', () => {
    it('creates a pending membership with plan snapshots, history, and invoice in one transaction', async () => {
      const student = {
        id: STUDENT_ID,
        userId: USER_ID,
        firstName: 'Sok',
        lastName: 'Dara',
        email: 'sok@example.com',
        phone: null,
      } as Student;
      const plan = buildPlan();
      const planBuilder = chainable(plan);
      const activeBuilder = chainable(null);

      const studentRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(student),
      });
      const planRepo = createRepository({
        createQueryBuilder: vi.fn(() => planBuilder),
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(null),
        createQueryBuilder: vi.fn(() => activeBuilder),
      });
      membershipRepo.save.mockImplementation(async (entity: unknown) => ({
        ...(entity as StudentMembership),
        id: MEMBERSHIP_ID,
      }));
      const historyRepo = createRepository();
      const query = vi.fn(async (sql: string) => {
        if (sql.includes("nextval('membership_number_seq')")) {
          return [{ sequence: '42' }];
        }

        return [];
      });

      const { service, dataScopeService, invoicesService, auditLogsService } =
        createService({
          query,
          repositories: new Map<unknown, ReturnType<typeof createRepository>>([
            [Student, studentRepo],
            [MembershipPlan, planRepo],
            [StudentMembership, membershipRepo],
            [MembershipStatusHistory, historyRepo],
          ]),
        });
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      const result = await service.purchaseForUser(
        USER_ID,
        { planId: PLAN_ID },
      );

      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('pg_advisory_xact_lock'),
        [STUDENT_ID],
      );
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining("nextval('membership_number_seq')"),
      );
      expect(membershipRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          membershipNumber: 'MEM-2026-000042',
          studentId: STUDENT_ID,
          planId: PLAN_ID,
          status: MembershipStatus.PENDING_PAYMENT,
          planName: 'Gold',
          durationType: MembershipDuration.MONTHLY,
          price: '50.00',
          currency: 'USD',
        }),
      );
      expect(historyRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: null,
          newStatus: MembershipStatus.PENDING_PAYMENT,
        }),
      );
      expect(invoicesService.createMembershipInvoice).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          student,
          membership: expect.objectContaining({
            id: MEMBERSHIP_ID,
            membershipNumber: 'MEM-2026-000042',
          }),
          createdBy: USER_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'membership.purchased',
          entityId: MEMBERSHIP_ID,
        }),
        expect.anything(),
      );
      expect(result.membership.status).toBe(
        MembershipStatus.PENDING_PAYMENT,
      );
      expect(result.message).toContain('Complete payment');
    });

    it('rejects a second pending membership for the same student', async () => {
      const student = {
        id: STUDENT_ID,
        userId: USER_ID,
      } as Student;
      const planBuilder = chainable(buildPlan());
      const studentRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(student),
      });
      const planRepo = createRepository({
        createQueryBuilder: vi.fn(() => planBuilder),
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(buildMembership()),
      });
      const historyRepo = createRepository();
      const query = vi.fn().mockResolvedValue([]);

      const { service, dataScopeService } = createService({
        query,
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [Student, studentRepo],
          [MembershipPlan, planRepo],
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(
        service.purchaseForUser(USER_ID, { planId: PLAN_ID }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(membershipRepo.save).not.toHaveBeenCalled();
    });

    it('rejects an active overlapping membership unless this is a renewal', async () => {
      const student = { id: STUDENT_ID, userId: USER_ID } as Student;
      const planBuilder = chainable(buildPlan());
      const activeBuilder = chainable(
        buildMembership({ status: MembershipStatus.ACTIVE }),
      );
      const studentRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(student),
      });
      const planRepo = createRepository({
        createQueryBuilder: vi.fn(() => planBuilder),
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(null),
        createQueryBuilder: vi.fn(() => activeBuilder),
      });
      const historyRepo = createRepository();

      const { service, dataScopeService } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [Student, studentRepo],
          [MembershipPlan, planRepo],
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(
        service.purchaseForUser(USER_ID, { planId: PLAN_ID }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('activateAfterPayment', () => {
    it('activates a pending membership, computes dates, and writes history', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-03-15T05:00:00Z'));

      const membership = buildMembership();
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(membership),
      });
      membershipRepo.save.mockImplementation(
        async (entity: unknown) => entity,
      );
      const historyRepo = createRepository();
      const { service, manager, auditLogsService } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });

      const result = await service.activateAfterPayment(
        manager as unknown as EntityManager,
        MEMBERSHIP_ID,
        ACTOR_ID,
      );

      expect(result.status).toBe(MembershipStatus.ACTIVE);
      expect(result.startDate).toBe('2026-03-15');
      expect(result.endDate).toBe('2026-04-15');
      expect(result.activatedAt).toBeInstanceOf(Date);
      expect(historyRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          membershipId: MEMBERSHIP_ID,
          oldStatus: MembershipStatus.PENDING_PAYMENT,
          newStatus: MembershipStatus.ACTIVE,
          changedBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'membership.activated' }),
        manager,
      );
    });

    it('is idempotent for an already active membership', async () => {
      const membership = buildMembership({
        status: MembershipStatus.ACTIVE,
        startDate: '2026-03-01',
        endDate: '2026-04-01',
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(membership),
      });
      const historyRepo = createRepository();
      const { service, manager, auditLogsService } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });

      const result = await service.activateAfterPayment(
        manager as unknown as EntityManager,
        MEMBERSHIP_ID,
        ACTOR_ID,
      );

      expect(result).toBe(membership);
      expect(result.startDate).toBe('2026-03-01');
      expect(result.endDate).toBe('2026-04-01');
      expect(membershipRepo.save).not.toHaveBeenCalled();
      expect(historyRepo.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('refuses to activate a membership that is no longer pending payment', async () => {
      const membership = buildMembership({
        status: MembershipStatus.CANCELLED,
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(membership),
      });
      const historyRepo = createRepository();
      const { service, manager } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });

      await expect(
        service.activateAfterPayment(
          manager as unknown as EntityManager,
          MEMBERSHIP_ID,
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('cancel', () => {
    it('cancels an active membership and records history without refunding', async () => {
      const membership = buildMembership({
        status: MembershipStatus.ACTIVE,
        startDate: '2026-03-01',
        endDate: '2026-04-01',
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(membership),
      });
      const historyRepo = createRepository();
      const { service, auditLogsService, invoicesService } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });
      // Keep the invoice service referenced only to ensure cancellation does
      // not call any automatic refund/payment operation.
      Object.assign(invoicesService, {
        createMembershipInvoice: vi.fn(),
      });

      const result = await service.cancel(
        MEMBERSHIP_ID,
        'Student requested cancellation',
        ACTOR_ID,
      );

      expect(result.status).toBe(MembershipStatus.CANCELLED);
      expect(result.cancelledAt).toBeInstanceOf(Date);
      expect(result.cancelReason).toBe('Student requested cancellation');
      expect(result.startDate).toBe('2026-03-01');
      expect(result.endDate).toBe('2026-04-01');
      expect(historyRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: MembershipStatus.ACTIVE,
          newStatus: MembershipStatus.CANCELLED,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'membership.cancelled' }),
        expect.anything(),
      );
      expect(invoicesService.createMembershipInvoice).not.toHaveBeenCalled();
    });

    it('rejects an already expired membership', async () => {
      const membership = buildMembership({
        status: MembershipStatus.EXPIRED,
      });
      const membershipRepo = createRepository({
        findOne: vi.fn().mockResolvedValue(membership),
      });
      const historyRepo = createRepository();
      const { service, manager } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });

      await expect(
        service.cancel(
          MEMBERSHIP_ID,
          'Student requested cancellation',
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('expireDueMemberships', () => {
    it('expires only active past-due memberships and preserves their dates', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-01T05:00:00Z'));

      const dueMembership = buildMembership({
        status: MembershipStatus.ACTIVE,
        startDate: '2026-03-01',
        endDate: '2026-04-01',
      });
      const builder = chainable(null);
      builder.getMany
        .mockResolvedValueOnce([dueMembership])
        .mockResolvedValueOnce([]);
      const membershipRepo = createRepository({
        createQueryBuilder: vi.fn(() => builder),
      });
      membershipRepo.save.mockImplementation(
        async (entity: unknown) => entity,
      );
      const historyRepo = createRepository();
      const { service, manager, auditLogsService } = createService({
        repositories: new Map<unknown, ReturnType<typeof createRepository>>([
          [StudentMembership, membershipRepo],
          [MembershipStatusHistory, historyRepo],
        ]),
      });

      const first = await service.expireDueMemberships();
      const second = await service.expireDueMemberships();

      expect(first.expired).toBe(1);
      expect(second.expired).toBe(0);
      expect(dueMembership.status).toBe(MembershipStatus.EXPIRED);
      expect(dueMembership.startDate).toBe('2026-03-01');
      expect(dueMembership.endDate).toBe('2026-04-01');
      expect(historyRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          membershipId: MEMBERSHIP_ID,
          oldStatus: MembershipStatus.ACTIVE,
          newStatus: MembershipStatus.EXPIRED,
          changedBy: null,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'membership.expired' }),
        manager,
      );
      expect(builder.andWhere).toHaveBeenCalledWith(
        'membership.endDate < :today',
        { today: '2026-05-01' },
      );
    });
  });
});
