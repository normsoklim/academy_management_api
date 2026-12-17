import {
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';

import { AuthService } from './auth.service.js';
import { OtpService } from './otp.service.js';
import { UsersService } from '../users/users.service.js';
import { MailService } from '../mail/mail.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { GoogleProfile } from './strategies/google.strategy.js';
import { User, UserStatus } from '../users/entities/user.entity.js';

const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const PASSWORD = 'StrongPassword123';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    firstName: 'Sok',
    lastName: 'Lim',
    email: 'test@example.com',
    passwordHash: null,
    phone: null,
    status: UserStatus.INACTIVE,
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

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByEmail: ReturnType<typeof vi.fn>;
    findByEmailForAuth: ReturnType<typeof vi.fn>;
    createUser: ReturnType<typeof vi.fn>;
    updateLastLogin: ReturnType<typeof vi.fn>;
    findByEmailForVerification: ReturnType<typeof vi.fn>;
    updateEmailVerification: ReturnType<typeof vi.fn>;
    markEmailVerified: ReturnType<typeof vi.fn>;
    findByGoogleId: ReturnType<typeof vi.fn>;
    createOAuthUser: ReturnType<typeof vi.fn>;
    linkGoogleAccount: ReturnType<typeof vi.fn>;
  };
  let otpService: {
    requestVerification: ReturnType<typeof vi.fn>;
    verifyEmail: ReturnType<typeof vi.fn>;
  };
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    usersService = {
      findByEmail: vi.fn(),
      findByEmailForAuth: vi.fn(),
      createUser: vi.fn(),
      updateLastLogin: vi.fn(),
      findByEmailForVerification: vi.fn(),
      updateEmailVerification: vi.fn(),
      markEmailVerified: vi.fn(),
      findByGoogleId: vi.fn(),
      createOAuthUser: vi.fn(),
      linkGoogleAccount: vi.fn(),
    };
    otpService = {
      requestVerification: vi.fn().mockResolvedValue(undefined),
      verifyEmail: vi.fn(),
    };
    jwtService = { signAsync: vi.fn().mockResolvedValue('signed-token') };
    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: OtpService, useValue: otpService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string, fallback?: string) =>
              key === 'JWT_ACCESS_EXPIRES_IN' ? '15m' : fallback,
            ),
          },
        },
        { provide: MailService, useValue: {} },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    const dto = {
      firstName: 'Sok',
      lastName: 'Lim',
      email: 'test@example.com',
      password: PASSWORD,
    };

    it('hashes the password, creates an unverified account, and sends an OTP', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      usersService.createUser.mockImplementation(
        async (data: { passwordHash: string }) =>
          buildUser({
            passwordHash: data.passwordHash,
            status: UserStatus.INACTIVE,
            isEmailVerified: false,
          }),
      );

      const result = await service.register(dto);

      const createArgs = usersService.createUser.mock.calls[0][0] as {
        passwordHash: string;
      };
      expect(createArgs.passwordHash).not.toBe(PASSWORD);
      await expect(
        argon2.verify(createArgs.passwordHash, PASSWORD),
      ).resolves.toBe(true);

      expect(otpService.requestVerification).toHaveBeenCalledWith(
        dto.email,
      );
      expect(result).not.toHaveProperty('accessToken');
      expect(result.message).toContain('verify your account');
      expect(result.user).toEqual({
        id: USER_ID,
        firstName: 'Sok',
        lastName: 'Lim',
        email: 'test@example.com',
        status: UserStatus.INACTIVE,
      });
    });

    it('rejects an email that is already registered', async () => {
      usersService.findByEmail.mockResolvedValue(buildUser());

      await expect(service.register(dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(usersService.createUser).not.toHaveBeenCalled();
      expect(otpService.requestVerification).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    const dto = { email: 'test@example.com', password: PASSWORD };

    it('returns an access token for verified active credentials', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );
      usersService.updateLastLogin.mockResolvedValue(undefined);

      const result = await service.login(dto, {
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });

      expect(usersService.updateLastLogin).toHaveBeenCalledWith(
        USER_ID,
        expect.any(Date),
      );
      expect(result.accessToken).toBe('signed-token');
      expect(result.user.status).toBe(UserStatus.ACTIVE);
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: USER_ID,
        action: 'LOGIN_SUCCESS',
        entityType: 'AUTHENTICATION',
        entityId: USER_ID,
        description: 'User logged in successfully.',
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });
    });

    it('rejects an unknown email', async () => {
      usersService.findByEmailForAuth.mockResolvedValue(null);

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.updateLastLogin).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: null,
        action: 'LOGIN_FAILED',
        entityType: 'AUTHENTICATION',
        description: 'Failed login attempt.',
        metadata: {
          reason: 'INVALID_CREDENTIALS',
        },
      });
    });

    it('does not turn a failed login into a server error when audit logging fails', async () => {
      const errorSpy = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      usersService.findByEmailForAuth.mockResolvedValue(null);
      auditLogsService.record.mockRejectedValue(
        new Error('audit database unavailable'),
      );

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('rejects a user without a password hash', async () => {
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({ passwordHash: null }),
      );

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects an incorrect password', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      await expect(
        service.login({ ...dto, password: 'WrongPassword123' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(usersService.updateLastLogin).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          action: 'LOGIN_FAILED',
          metadata: { reason: 'INVALID_CREDENTIALS' },
        }),
      );
    });

    it('rejects an unverified account with a verification prompt', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.INACTIVE,
          isEmailVerified: false,
        }),
      );

      await expect(service.login(dto)).rejects.toThrow(
        'Please verify your email address',
      );
      expect(usersService.updateLastLogin).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOGIN_FAILED',
          metadata: { reason: 'EMAIL_NOT_VERIFIED' },
        }),
      );
    });

    it('rejects a suspended account', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.SUSPENDED,
          isEmailVerified: true,
        }),
      );

      await expect(service.login(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.updateLastLogin).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOGIN_FAILED',
          metadata: { reason: 'ACCOUNT_INACTIVE' },
        }),
      );
    });
  });

  describe('verifyEmail', () => {
    it('returns a token when the OTP is valid', async () => {
      otpService.verifyEmail.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      const result = await service.verifyEmail({
        email: 'test@example.com',
        code: '483920',
      });

      expect(otpService.verifyEmail).toHaveBeenCalledWith(
        'test@example.com',
        '483920',
      );
      expect(result.accessToken).toBe('signed-token');
    });
  });

  describe('resendVerification', () => {
    it('always returns a neutral message', async () => {
      const result = await service.resendVerification({
        email: 'test@example.com',
      });

      expect(otpService.requestVerification).toHaveBeenCalledWith(
        'test@example.com',
      );
      expect(result.message).toContain('If an account exists');
    });
  });

  describe('googleLogin', () => {
    const profile: GoogleProfile = {
      googleId: 'google-sub-123',
      email: 'google@example.com',
      emailVerified: true,
      firstName: 'Google',
      lastName: 'User',
    };

    it('creates a new active verified account on first sign-in', async () => {
      usersService.findByGoogleId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(null);
      usersService.createOAuthUser.mockResolvedValue(
        buildUser({
          email: 'google@example.com',
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      const result = await service.googleLogin(profile);

      expect(usersService.createOAuthUser).toHaveBeenCalledWith({
        firstName: 'Google',
        lastName: 'User',
        email: 'google@example.com',
        googleId: 'google-sub-123',
      });
      expect(result.accessToken).toBe('signed-token');
      expect(result.user.email).toBe('google@example.com');
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: result.user.id,
          action: 'LOGIN_SUCCESS',
          entityType: 'AUTHENTICATION',
          metadata: { provider: 'google' },
        }),
      );
    });

    it('links an existing account instead of creating a duplicate', async () => {
      usersService.findByGoogleId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(
        buildUser({ email: 'google@example.com' }),
      );
      usersService.linkGoogleAccount.mockResolvedValue(
        buildUser({
          email: 'google@example.com',
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      const result = await service.googleLogin(profile);

      expect(usersService.linkGoogleAccount).toHaveBeenCalledWith(
        USER_ID,
        'google-sub-123',
      );
      expect(usersService.createOAuthUser).not.toHaveBeenCalled();
      expect(result.accessToken).toBe('signed-token');
    });

    it('rejects a suspended account', async () => {
      usersService.findByGoogleId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(service.googleLogin(profile)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.linkGoogleAccount).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: null,
        action: 'LOGIN_FAILED',
        entityType: 'AUTHENTICATION',
        description: 'Failed login attempt.',
        metadata: {
          reason: 'ACCOUNT_INACTIVE',
          provider: 'google',
        },
      });
    });

    it('requests verification when Google did not confirm the email', async () => {
      usersService.findByGoogleId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(null);
      usersService.createOAuthUser.mockResolvedValue(
        buildUser({
          email: 'google@example.com',
          status: UserStatus.INACTIVE,
          isEmailVerified: false,
        }),
      );

      await expect(service.googleLogin(profile)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(otpService.requestVerification).toHaveBeenCalledWith(
        'google@example.com',
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          action: 'LOGIN_FAILED',
          metadata: {
            reason: 'EMAIL_NOT_VERIFIED',
            provider: 'google',
          },
        }),
      );
    });

    it('rejects a suspended linked account', async () => {
      usersService.findByGoogleId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(service.googleLogin(profile)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
});
