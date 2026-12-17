import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { UsersService } from './users.service.js';
import { UsersRepository } from './repositories/users.repository.js';
import { User, UserStatus } from './entities/user.entity.js';

const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const OTHER_USER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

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
    lastLoginAt: null,
    emailVerificationCodeHash: null,
    emailVerificationExpiresAt: null,
    emailVerificationAttempts: 0,
    emailVerificationSentAt: null,
    googleId: null,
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
  };

  beforeEach(async () => {
    repository = {
      create: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      findByEmail: vi.fn(),
      update: vi.fn(),
      softDelete: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: UsersRepository, useValue: repository },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('create', () => {
    const dto = {
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'soklim@example.com',
    };

    it('creates a user when the email is free', async () => {
      const user = buildUser();
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockResolvedValue(user);

      await expect(service.create(dto)).resolves.toBe(user);
      expect(repository.findByEmail).toHaveBeenCalledWith(dto.email);
      expect(repository.create).toHaveBeenCalledWith(dto);
    });

    it('rejects an email that is already registered', async () => {
      repository.findByEmail.mockResolvedValue(buildUser());

      await expect(service.create(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rethrows unexpected repository errors', async () => {
      const error = new Error('connection lost');
      repository.findByEmail.mockResolvedValue(null);
      repository.create.mockRejectedValue(error);

      await expect(service.create(dto)).rejects.toBe(error);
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
    it('updates the user when the new email is free', async () => {
      const updated = buildUser({ firstName: 'Sok Lim' });
      repository.findById.mockResolvedValue(buildUser());
      repository.findByEmail.mockResolvedValue(null);
      repository.update.mockResolvedValue(updated);

      await expect(
        service.update(USER_ID, {
          firstName: 'Sok Lim',
          email: 'new@example.com',
        }),
      ).resolves.toBe(updated);
    });

    it('allows keeping the same email', async () => {
      const updated = buildUser();
      repository.findById.mockResolvedValue(buildUser());
      repository.findByEmail.mockResolvedValue(buildUser());
      repository.update.mockResolvedValue(updated);

      await expect(
        service.update(USER_ID, { email: 'soklim@example.com' }),
      ).resolves.toBe(updated);
    });

    it('rejects an email used by another user', async () => {
      repository.findById.mockResolvedValue(buildUser());
      repository.findByEmail.mockResolvedValue(
        buildUser({ id: OTHER_USER_ID, email: 'taken@example.com' }),
      );

      await expect(
        service.update(USER_ID, { email: 'taken@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the user does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(
        service.update(USER_ID, { firstName: 'Sok Lim' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      repository.findById.mockResolvedValue(buildUser());
      repository.findByEmail.mockResolvedValue(null);
      repository.update.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(USER_ID, { email: 'new@example.com' }),
      ).rejects.toBeInstanceOf(ConflictException);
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
