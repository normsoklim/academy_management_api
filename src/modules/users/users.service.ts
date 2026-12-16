import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import {
  CreateOAuthUserData,
  CreateUserWithPasswordData,
  EmailVerificationUpdate,
  UsersRepository,
} from './repositories/users.repository.js';
import { User, UserStatus } from './entities/user.entity.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async create(data: CreateUserDto): Promise<User> {
    const existingUser = await this.usersRepository.findByEmail(data.email);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    try {
      return await this.usersRepository.create(data);
    } catch (error) {
      // Two requests could register the same email at nearly the same time.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  async findAll(): Promise<User[]> {
    return this.usersRepository.findAll();
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findById(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async update(id: string, data: UpdateUserDto): Promise<User> {
    await this.findOne(id);

    if (data.email) {
      const existingUser = await this.usersRepository.findByEmail(data.email);

      if (existingUser && existingUser.id !== id) {
        throw new ConflictException('Email is already registered');
      }
    }

    try {
      const updatedUser = await this.usersRepository.update(id, data);

      if (!updatedUser) {
        throw new NotFoundException('User not found');
      }

      return updatedUser;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.usersRepository.softDelete(id);
  }

  /**
   * Finds a user by email without loading the password hash.
   * Used to check whether an email is already registered.
   */
  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findByEmail(email.toLowerCase().trim());
  }

  /**
   * Finds a user by email including the password hash.
   * Only authentication should call this.
   */
  async findByEmailForAuth(email: string): Promise<User | null> {
    return this.usersRepository.findByEmailForAuth(email);
  }

  /**
   * Creates an account for the registration flow. The caller supplies an
   * already-hashed password; the client can never choose a privileged role.
   */
  async createUser(data: CreateUserWithPasswordData): Promise<User> {
    try {
      return await this.usersRepository.createWithPassword(data);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  /**
   * Creates an account for a new Google sign-in. The client cannot choose a
   * role or a password; Google has already proven ownership of the email.
   */
  async createOAuthUser(data: CreateOAuthUserData): Promise<User> {
    try {
      return await this.usersRepository.createOAuthUser(data);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  /**
   * Links an existing account to a Google identity and activates/verifies it.
   */
  async linkGoogleAccount(
    id: string,
    googleId: string,
  ): Promise<User | null> {
    return this.usersRepository.linkGoogleAccount(id, googleId);
  }

  /**
   * Finds a user by their Google subject id, including the hidden id column.
   */
  async findByGoogleId(googleId: string): Promise<User | null> {
    return this.usersRepository.findByGoogleId(googleId);
  }

  /**
   * Finds a user by id without throwing when it is missing.
   * Used by the JWT strategy to validate the token subject.
   */
  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findById(id);
  }

  async updateLastLogin(id: string, lastLoginAt: Date): Promise<void> {
    await this.usersRepository.updateLastLogin(id, lastLoginAt);
  }

  /**
   * Finds a user by email including the email-verification code hash.
   * Only the verification flow should call this.
   */
  async findByEmailForVerification(email: string): Promise<User | null> {
    return this.usersRepository.findByEmailForVerification(email);
  }

  async updateEmailVerification(
    id: string,
    data: EmailVerificationUpdate,
  ): Promise<User | null> {
    return this.usersRepository.updateEmailVerification(id, data);
  }

  /**
   * Marks the account as verified, activates it, and clears any pending code.
   */
  async markEmailVerified(id: string): Promise<User | null> {
    return this.usersRepository.updateEmailVerification(id, {
      emailVerificationCodeHash: null,
      emailVerificationExpiresAt: null,
      emailVerificationAttempts: 0,
      emailVerificationSentAt: null,
      isEmailVerified: true,
      status: UserStatus.ACTIVE,
    });
  }
}
