import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';

import { AuditLog } from './entities/audit-log.entity.js';
import { AuditLogsService } from './audit-logs.service.js';

describe('AuditLogsService', () => {
  let service: AuditLogsService;
  let repository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    repository = {
      create: vi.fn((value: Partial<AuditLog>) => value),
      save: vi.fn(async (value: Partial<AuditLog>) => ({
        id: 'audit-1',
        ...value,
      })),
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditLogsService,
        {
          provide: getRepositoryToken(AuditLog),
          useValue: repository,
        },
      ],
    }).compile();

    service = module.get<AuditLogsService>(AuditLogsService);
  });

  describe('record', () => {
    it('saves an audit event with null defaults', async () => {
      const result = await service.record({
        action: 'LOGIN_FAILED',
        entityType: 'AUTHENTICATION',
      });

      expect(repository.create).toHaveBeenCalledWith({
        actorUserId: null,
        action: 'LOGIN_FAILED',
        entityType: 'AUTHENTICATION',
        entityId: null,
        description: null,
        oldValues: null,
        newValues: null,
        metadata: null,
        ipAddress: null,
        userAgent: null,
        requestId: null,
      });
      expect(repository.create.mock.calls[0][0]).not.toHaveProperty('id');
      expect(repository.save).toHaveBeenCalledWith({
        actorUserId: null,
        action: 'LOGIN_FAILED',
        entityType: 'AUTHENTICATION',
        entityId: null,
        description: null,
        oldValues: null,
        newValues: null,
        metadata: null,
        ipAddress: null,
        userAgent: null,
        requestId: null,
      });
      expect(result).toMatchObject({
        id: 'audit-1',
        action: 'LOGIN_FAILED',
      });
    });

    it('uses the transaction entity manager when provided', async () => {
      const managerRepository = {
        create: vi.fn((value: Partial<AuditLog>) => value),
        save: vi.fn(async (value: Partial<AuditLog>) => ({
          id: 'audit-2',
          ...value,
        })),
      };
      const getRepository = vi.fn(() => managerRepository);
      const manager = {
        getRepository,
      } as unknown as EntityManager;

      const result = await service.record(
        {
          actorUserId: 'user-1',
          action: 'ROLE_ASSIGNED',
          entityType: 'USER_ROLE',
          entityId: 'assignment-1',
          description: 'Role assigned to user.',
          newValues: {
            userId: 'user-2',
            roleId: 'role-1',
            roleCode: 'TRAINER',
          },
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-1',
        },
        manager,
      );

      expect(getRepository).toHaveBeenCalledWith(AuditLog);
      expect(managerRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: 'user-1',
          action: 'ROLE_ASSIGNED',
          entityType: 'USER_ROLE',
          entityId: 'assignment-1',
          newValues: {
            userId: 'user-2',
            roleId: 'role-1',
            roleCode: 'TRAINER',
          },
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-1',
        }),
      );
      expect(managerRepository.save).toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
      expect(result).toMatchObject({ id: 'audit-2' });
    });

    it('redacts sensitive values without mutating the input', async () => {
      const oldValues = {
        password: 'PlainPassword123',
        nested: {
          accessToken: 'access-token-value',
          kept: 'visible',
          list: [{ refreshToken: 'refresh-token-value' }],
        },
      };
      const metadata = {
        otpCode: '123456',
        emailVerificationCodeHash: 'code-hash',
        cardNumber: '4242424242424242',
        cvv: '123',
        reason: 'INVALID_CREDENTIALS',
      };
      const newValues = {
        firstName: 'Dara',
        phone: '+85512345678',
      };

      await service.record({
        action: 'TEST_ACTION',
        entityType: 'TEST',
        oldValues,
        newValues,
        metadata,
      });

      const created = repository.create.mock.calls[0][0] as Partial<AuditLog>;

      expect(created.oldValues).toEqual({
        password: '[REDACTED]',
        nested: {
          accessToken: '[REDACTED]',
          kept: 'visible',
          list: [{ refreshToken: '[REDACTED]' }],
        },
      });
      expect(created.metadata).toEqual({
        otpCode: '[REDACTED]',
        emailVerificationCodeHash: '[REDACTED]',
        cardNumber: '[REDACTED]',
        cvv: '[REDACTED]',
        reason: 'INVALID_CREDENTIALS',
      });
      expect(created.newValues).toEqual(newValues);
      expect(oldValues.password).toBe('PlainPassword123');
    });
  });

  describe('findAll', () => {
    function createQueryBuilder() {
      const queryBuilder = {
        leftJoin: vi.fn(),
        addSelect: vi.fn(),
        andWhere: vi.fn(),
        orderBy: vi.fn(),
        skip: vi.fn(),
        take: vi.fn(),
        getManyAndCount: vi.fn(),
      };

      queryBuilder.leftJoin.mockReturnValue(queryBuilder);
      queryBuilder.addSelect.mockReturnValue(queryBuilder);
      queryBuilder.andWhere.mockReturnValue(queryBuilder);
      queryBuilder.orderBy.mockReturnValue(queryBuilder);
      queryBuilder.skip.mockReturnValue(queryBuilder);
      queryBuilder.take.mockReturnValue(queryBuilder);

      return queryBuilder;
    }

    it('applies every filter and paginates newest first', async () => {
      const queryBuilder = createQueryBuilder();
      queryBuilder.getManyAndCount.mockResolvedValue([
        [{ id: 'audit-1' }],
        45,
      ]);
      repository.createQueryBuilder.mockReturnValue(queryBuilder);

      const result = await service.findAll({
        page: 2,
        limit: 20,
        actorUserId: 'user-1',
        action: 'STUDENT_UPDATED',
        entityType: 'STUDENT',
        entityId: 'student-1',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-18T00:00:00.000Z',
      });

      expect(repository.createQueryBuilder).toHaveBeenCalledWith('audit');
      expect(queryBuilder.leftJoin).toHaveBeenCalledWith(
        'audit.actor',
        'actor',
      );
      expect(queryBuilder.addSelect).toHaveBeenCalledWith([
        'actor.id',
        'actor.firstName',
        'actor.lastName',
        'actor.email',
      ]);
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        1,
        'audit.actorUserId = :actorUserId',
        { actorUserId: 'user-1' },
      );
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        2,
        'audit.action = :action',
        { action: 'STUDENT_UPDATED' },
      );
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        3,
        'audit.entityType = :entityType',
        { entityType: 'STUDENT' },
      );
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        4,
        'audit.entityId = :entityId',
        { entityId: 'student-1' },
      );
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        5,
        'audit.createdAt >= :startDate',
        { startDate: new Date('2026-12-01T00:00:00.000Z') },
      );
      expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
        6,
        'audit.createdAt < :endDate',
        { endDate: new Date('2026-12-18T00:00:00.000Z') },
      );
      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'audit.createdAt',
        'DESC',
      );
      expect(queryBuilder.skip).toHaveBeenCalledWith(20);
      expect(queryBuilder.take).toHaveBeenCalledWith(20);
      expect(result).toEqual({
        data: [{ id: 'audit-1' }],
        pagination: {
          page: 2,
          limit: 20,
          total: 45,
          totalPages: 3,
        },
      });
    });

    it('returns an unfiltered first page when no filters are given', async () => {
      const queryBuilder = createQueryBuilder();
      queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      repository.createQueryBuilder.mockReturnValue(queryBuilder);

      const result = await service.findAll({ page: 1, limit: 20 });

      expect(queryBuilder.andWhere).not.toHaveBeenCalled();
      expect(queryBuilder.skip).toHaveBeenCalledWith(0);
      expect(queryBuilder.take).toHaveBeenCalledWith(20);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      });
    });
  });

  describe('findById', () => {
    it('loads the actor relation with the audit record', async () => {
      const auditLog = {
        id: 'audit-1',
        action: 'ROLE_ASSIGNED',
        actor: { id: 'user-1', email: 'admin@example.com' },
      };
      repository.findOne.mockResolvedValue(auditLog);

      await expect(service.findById('audit-1')).resolves.toBe(auditLog);
      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id: 'audit-1' },
        relations: {
          actor: true,
        },
      });
    });
  });
});
