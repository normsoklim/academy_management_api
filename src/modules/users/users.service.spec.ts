import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { DataSource } from 'typeorm';

import { UsersService } from './users.service.js';
import { UsersRepository } from './repositories/users.repository.js';
import { User, UserStatus } from './entities/user.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const OTHER_USER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    firstName: 'Sok',
    lastName: 'Lim',
    email: 'soklim@example.com',
    passwordHash: null,
    phone: '+85512345678',
    status: UserStatus.ACTIVE,
    isEmailVerified: false,
    mustChangePassword: false,
    lastLoginAt: null,
    emailVerificationCodeHash: null,
    emailVerificationExpiresAt: null,
    emailVerificationAttempts: 0,
    emailVerificationSentAt: null,
    passwordResetCodeHash: null,
    passwordResetExpiresAt: null,
    passwordResetAttempts: 0,
    passwordResetSentAt: null,
    googleId: null,
    microsoftId: null,
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    deletedAt: null,
    userRoles: [],
    ...overrides,
  };
}

describe('UsersService', () => {
  let service: UsersService;
  let repository: {
    create: ReturnType<typeof vi.fn>;
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDelete: ReturnType<typeof vi.fn>;
    findByIdForAuth: ReturnType<typeof vi.fn>;
    completePasswordChange: ReturnType<typeof vi.fn>;
  };
  let userRepository: {
    findOne: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let userRoleRepository: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    repository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      findByEmail: vi.fn(),
      update: vi.fn(),
      softDelete: vi.fn(),
      findByIdForAuth: vi.fn(),
      completePasswordChange: vi.fn(),
    };
    userRepository = {
      findOne: vi.fn(),
      update: vi.fn(),
    };
    userRoleRepository = {
      findOne: vi.fn(),
    };
    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    const manager = {
      getRepository: vi.fn(() => userRepository),
    };
    const dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: UsersRepository, useValue: repository },
        { provide: getRepositoryToken(UserRole), useValue: userRoleRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('create', () => {
    const dto = {
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'soklim@example.com',
      password: 'TemporaryPass123',
    };

    beforeEach(() => {
      userRoleRepository.findOne.mockResolvedValue({
        id: 'super-admin-assignment',
      });
    });

    it('creates a user when called by a Super Admin', async () => {
      const user = buildUser({ mustChangePassword: true });
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockResolvedValue(user);

      await expect(service.create(dto, ACTOR_ID)).resolves.toBe(user);
      expect(userRoleRepository.findOne).toHaveBeenCalledWith({
        where: {
          userId: ACTOR_ID,
          role: { code: 'SUPER_ADMIN', isActive: true },
        },
      });
      expect(repository.findByEmail).toHaveBeenCalledWith(dto.email);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          passwordHash: expect.any(String),
        }),
      );

      const createArgs = repository.create.mock.calls[0][0] as {
        passwordHash: string;
      };
      expect(createArgs.passwordHash).not.toBe(dto.password);
      await expect(
        argon2.verify(createArgs.passwordHash, dto.password),
      ).resolves.toBe(true);
    });

    it('rejects users who are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repository.findByEmail).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects an email that is already registered', async () => {
      repository.findByEmail.mockResolvedValue(buildUser());

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rethrows unexpected repository errors', async () => {
      const error = new Error('connection lost');
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockRejectedValue(error);

      await expect(service.create(dto, ACTOR_ID)).rejects.toBe(error);
    });
  });

  describe('findAll', () => {
    it('returns the users from the repository', async () => {
      const users = [buildUser()];
      repository.findAll.mockResolvedValue(users);

      await expect(service.findAll()).resolves.toBe(users);
    });
  });

  describe('findOne', () => {
    it('returns the user when it exists', async () => {
      const user = buildUser();
      repository.findById.mockResolvedValue(user);

      await expect(service.findOne(USER_ID)).resolves.toBe(user);
      expect(repository.findById).toHaveBeenCalledWith(USER_ID);
    });

    it('throws NotFoundException when the user does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.findOne(USER_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates the user and records before-and-after audit values', async () => {
      const oldUser = buildUser();
      const updated = buildUser({
        firstName: 'Sok Lim',
        email: 'new@example.com',
      });
      userRepository.findOne
        .mockResolvedValueOnce(oldUser)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(updated);
      userRepository.update.mockResolvedValue({ affected: 1 });

      await expect(
        service.update(
          USER_ID,
          {
            firstName: 'Sok Lim',
            email: 'new@example.com',
          },
          ACTOR_ID,
          {
            ipAddress: '127.0.0.1',
            userAgent: 'vitest-agent',
            requestId: 'request-1',
          },
        ),
      ).resolves.toBe(updated);

      expect(userRepository.update).toHaveBeenCalledWith(USER_ID, {
        firstName: 'Sok Lim',
        email: 'new@example.com',
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'USER_UPDATED',
          entityType: 'USER',
          entityId: USER_ID,
          description: 'User information updated.',
          oldValues: {
            firstName: 'Sok',
            lastName: 'Lim',
            email: 'soklim@example.com',
            phone: '+85512345678',
            status: UserStatus.ACTIVE,
          },
          newValues: {
            firstName: 'Sok Lim',
            lastName: 'Lim',
            email: 'new@example.com',
            phone: '+85512345678',
            status: UserStatus.ACTIVE,
          },
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-1',
        }),
        expect.anything(),
      );

      const auditInput = auditLogsService.record.mock.calls[0][0] as {
        oldValues: Record<string, unknown>;
        newValues: Record<string, unknown>;
      };
      expect(auditInput.oldValues).not.toHaveProperty('passwordHash');
      expect(auditInput.newValues).not.toHaveProperty('passwordHash');
    });

    it('allows keeping the same email', async () => {
      const updated = buildUser();
      userRepository.findOne
        .mockResolvedValueOnce(buildUser())
        .mockResolvedValueOnce(buildUser())
        .mockResolvedValueOnce(updated);
      userRepository.update.mockResolvedValue({ affected: 1 });

      await expect(
        service.update(USER_ID, { email: 'soklim@example.com' }),
      ).resolves.toBe(updated);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          action: 'USER_UPDATED',
          entityType: 'USER',
          entityId: USER_ID,
        }),
        expect.anything(),
      );
    });

    it('rejects an email used by another user', async () => {
      userRepository.findOne
        .mockResolvedValueOnce(buildUser())
        .mockResolvedValueOnce(
          buildUser({ id: OTHER_USER_ID, email: 'taken@example.com' }),
        );

      await expect(
        service.update(USER_ID, { email: 'taken@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(userRepository.update).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the user does not exist', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(USER_ID, { firstName: 'Sok Lim' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      userRepository.findOne
        .mockResolvedValueOnce(buildUser())
        .mockResolvedValueOnce(null);
      userRepository.update.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(USER_ID, { email: 'new@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft-deletes an existing user', async () => {
      repository.findById.mockResolvedValue(buildUser());
      repository.softDelete.mockResolvedValue(undefined);

      await expect(service.remove(USER_ID)).resolves.toBeUndefined();
      expect(repository.softDelete).toHaveBeenCalledWith(USER_ID);
    });

    it('throws NotFoundException and does not delete a missing user', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.remove(USER_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.softDelete).not.toHaveBeenCalled();
    });
  });
});
