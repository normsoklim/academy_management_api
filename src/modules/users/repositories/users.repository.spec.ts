import { Repository } from 'typeorm';

import { UsersRepository } from './users.repository.js';
import { User, UserStatus } from '../entities/user.entity.js';

describe('UsersRepository', () => {
  it('creates active, verified users flagged to change the temporary password', async () => {
    const savedUser = {
      id: 'user-id',
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'soklim@example.com',
      phone: null,
      status: UserStatus.ACTIVE,
      passwordHash: null,
      isEmailVerified: true,
      mustChangePassword: true,
    } as unknown as User;
    const repository = {
      create: vi.fn((data: Partial<User>) => data),
      save: vi.fn(async (data: Partial<User>) => ({ ...data, id: 'user-id' })),
      findOne: vi.fn().mockResolvedValue(savedUser),
      update: vi.fn(),
    };
    const usersRepository = new UsersRepository(
      repository as unknown as Repository<User>,
    );

    const result = await usersRepository.create({
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'SokLim@Example.com',
      passwordHash: 'hashed-password',
    });

    expect(repository.create).toHaveBeenCalledWith({
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'soklim@example.com',
      phone: null,
      status: UserStatus.ACTIVE,
      passwordHash: 'hashed-password',
      isEmailVerified: true,
      mustChangePassword: true,
    });
    expect(result).toBe(savedUser);
  });

  it('clears the forced password-change flag when completing a password change', async () => {
    const repository = {
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      findOne: vi.fn().mockResolvedValue({
        id: 'user-id',
        mustChangePassword: false,
      }),
    };
    const usersRepository = new UsersRepository(
      repository as unknown as Repository<User>,
    );

    await usersRepository.completePasswordChange('user-id', 'new-hash');

    expect(repository.update).toHaveBeenCalledWith('user-id', {
      passwordHash: 'new-hash',
      mustChangePassword: false,
      passwordResetCodeHash: null,
      passwordResetExpiresAt: null,
      passwordResetAttempts: 0,
      passwordResetSentAt: null,
    });
  });
});
