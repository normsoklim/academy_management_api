import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User, UserStatus } from '../entities/user.entity.js';
import { CreateUserDto } from '../dto/create-user.dto.js';
import { UpdateUserDto } from '../dto/update-user.dto.js';

export interface CreateUserWithPasswordData {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
}

export interface CreateOAuthUserData {
  firstName: string;
  lastName: string;
  email: string;
  googleId: string;
}

export interface EmailVerificationUpdate {
  emailVerificationCodeHash?: string | null;
  emailVerificationExpiresAt?: Date | null;
  emailVerificationAttempts?: number;
  emailVerificationSentAt?: Date | null;
  isEmailVerified?: boolean;
  status?: UserStatus;
}

export interface PasswordResetUpdate {
  passwordResetCodeHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  passwordResetAttempts?: number;
  passwordResetSentAt?: Date | null;
}

@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async create(data: CreateUserDto): Promise<User> {
    const user = this.userRepository.create(data);
    return this.userRepository.save(user);
  }

  async createWithPassword(
    data: CreateUserWithPasswordData,
  ): Promise<User> {
    const user = this.userRepository.create({
      ...data,
      email: data.email.toLowerCase().trim(),
      status: UserStatus.INACTIVE,
      isEmailVerified: false,
    });

    return this.userRepository.save(user);
  }

  /**
   * Creates an account that authenticated through Google. Google has already
   * verified the email, so the account is active and verified with no password.
   */
  async createOAuthUser(data: CreateOAuthUserData): Promise<User> {
    const user = this.userRepository.create({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email.toLowerCase().trim(),
      googleId: data.googleId,
      passwordHash: null,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
    });

    return this.userRepository.save(user);
  }

  /**
   * Links an existing account to a Google identity and marks it verified and
   * active. The caller must ensure the account is not suspended.
   */
  async linkGoogleAccount(
    id: string,
    googleId: string,
  ): Promise<User | null> {
    await this.userRepository.update(id, {
      googleId,
      isEmailVerified: true,
      status: UserStatus.ACTIVE,
    });
    return this.findById(id);
  }

  async findAll(): Promise<User[]> {
    return this.userRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { email },
    });
  }

  /**
   * Loads a user including the password hash, which the entity hides from
   * ordinary queries via `select: false`. Only authentication should use this.
   */
  async findByEmailForAuth(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', {
        email: email.toLowerCase().trim(),
      })
      .getOne();
  }

  async updateLastLogin(id: string, lastLoginAt: Date): Promise<void> {
    await this.userRepository.update(id, { lastLoginAt });
  }

  /**
   * Loads a user including the email-verification code hash, which the entity
   * hides from ordinary queries via `select: false`.
   */
  async findByEmailForVerification(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.emailVerificationCodeHash')
      .where('user.email = :email', {
        email: email.toLowerCase().trim(),
      })
      .getOne();
  }

  async updateEmailVerification(
    id: string,
    data: EmailVerificationUpdate,
  ): Promise<User | null> {
    await this.userRepository.update(id, data);
    return this.findById(id);
  }

  /**
   * Loads a user including the password-reset code hash, which the entity
   * hides from ordinary queries via `select: false`.
   */
  async findByEmailForPasswordReset(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordResetCodeHash')
      .where('user.email = :email', {
        email: email.toLowerCase().trim(),
      })
      .getOne();
  }

  async updatePasswordReset(
    id: string,
    data: PasswordResetUpdate,
  ): Promise<User | null> {
    await this.userRepository.update(id, data);
    return this.findById(id);
  }

  /**
   * Sets the new password hash and clears any pending reset code so it cannot
   * be replayed.
   */
  async completePasswordReset(
    id: string,
    passwordHash: string,
  ): Promise<User | null> {
    await this.userRepository.update(id, {
      passwordHash,
      passwordResetCodeHash: null,
      passwordResetExpiresAt: null,
      passwordResetAttempts: 0,
      passwordResetSentAt: null,
    });
    return this.findById(id);
  }

  /**
   * Loads a user including the Google subject id, which the entity hides from
   * ordinary queries via `select: false`.
   */
  async findByGoogleId(googleId: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.googleId')
      .where('user.googleId = :googleId', { googleId })
      .getOne();
  }

  async update(id: string, data: UpdateUserDto): Promise<User | null> {
    await this.userRepository.update(id, data);
    return this.findById(id);
  }

  async softDelete(id: string): Promise<void> {
    await this.userRepository.softDelete(id);
  }
}
