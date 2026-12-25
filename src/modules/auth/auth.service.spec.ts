import {
  BadRequestException,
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
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository.js';
import { UsersService } from '../users/users.service.js';
import { MailService } from '../mail/mail.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { GoogleProfile } from './strategies/google.strategy.js';
import { MicrosoftProfile } from './strategies/microsoft.strategy.js';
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
    findByEmailForPasswordReset: ReturnType<typeof vi.fn>;
    updatePasswordReset: ReturnType<typeof vi.fn>;
    completePasswordReset: ReturnType<typeof vi.fn>;
    findByGoogleId: ReturnType<typeof vi.fn>;
    findByMicrosoftId: ReturnType<typeof vi.fn>;
    createOAuthUser: ReturnType<typeof vi.fn>;
    linkGoogleAccount: ReturnType<typeof vi.fn>;
    linkMicrosoftAccount: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByIdForAuth: ReturnType<typeof vi.fn>;
    changePassword: ReturnType<typeof vi.fn>;
  };
  let otpService: {
    requestVerification: ReturnType<typeof vi.fn>;
    verifyEmail: ReturnType<typeof vi.fn>;
    requestPasswordReset: ReturnType<typeof vi.fn>;
    verifyPasswordResetCode: ReturnType<typeof vi.fn>;
  };
  let jwtService: {
    signAsync: ReturnType<typeof vi.fn>;
    verifyAsync: ReturnType<typeof vi.fn>;
    decode: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let refreshTokensRepository: {
    create: ReturnType<typeof vi.fn>;
    findByTokenHash: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
    revokeAllForUser: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersService = {
      findByEmail: vi.fn(),
      findByEmailForAuth: vi.fn(),
      createUser: vi.fn(),
      updateLastLogin: vi.fn(),
      findByEmailForVerification: vi.fn(),
      updateEmailVerification: vi.fn(),
      markEmailVerified: vi.fn(),
      findByEmailForPasswordReset: vi.fn(),
      updatePasswordReset: vi.fn(),
      completePasswordReset: vi.fn(),
      findByGoogleId: vi.fn(),
      findByMicrosoftId: vi.fn(),
      createOAuthUser: vi.fn(),
      linkGoogleAccount: vi.fn(),
      linkMicrosoftAccount: vi.fn(),
      findById: vi.fn(),
      findByIdForAuth: vi.fn(),
      changePassword: vi.fn(),
    };
    otpService = {
      requestVerification: vi.fn().mockResolvedValue(undefined),
      verifyEmail: vi.fn(),
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
      verifyPasswordResetCode: vi.fn(),
    };
    jwtService = {
      signAsync: vi
        .fn()
        .mockImplementation(
          async (_payload: unknown, options?: { secret?: string }) =>
            options?.secret ? 'signed-refresh-token' : 'signed-token',
        ),
      verifyAsync: vi.fn(),
      decode: vi.fn().mockReturnValue({
        exp: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60,
      }),
    };
    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };
    refreshTokensRepository = {
      create: vi.fn().mockResolvedValue({ id: 'refresh-token-id' }),
      findByTokenHash: vi.fn(),
      revoke: vi.fn().mockResolvedValue(undefined),
      revokeAllForUser: vi.fn().mockResolvedValue(undefined),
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
            get: vi.fn((key: string, fallback?: string) => {
              if (key === 'JWT_ACCESS_EXPIRES_IN') return '15m';
              if (key === 'JWT_REFRESH_SECRET') return 'refresh-secret';
              if (key === 'JWT_REFRESH_EXPIRES_IN') return '7d';
              return fallback;
            }),
          },
        },
        { provide: MailService, useValue: {} },
        { provide: AuditLogsService, useValue: auditLogsService },
        {
          provide: RefreshTokensRepository,
          useValue: refreshTokensRepository,
        },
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
        mustChangePassword: false,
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
      expect(result.refreshToken).toBe('signed-refresh-token');
      expect(result.refreshExpiresIn).toBe('7d');
      expect(refreshTokensRepository.create).toHaveBeenCalledWith({
        userId: USER_ID,
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
        userAgent: 'vitest-agent',
        ipAddress: '203.0.113.10',
      });
      expect(result.user.status).toBe(UserStatus.ACTIVE);
      expect(result.user.mustChangePassword).toBe(false);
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

  describe('login with temporary password', () => {
    const dto = { email: 'test@example.com', password: PASSWORD };

    it('reports that the user must change their password', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByEmailForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
          mustChangePassword: true,
        }),
      );
      usersService.updateLastLogin.mockResolvedValue(undefined);

      const result = await service.login(dto);

      expect(result.accessToken).toBe('signed-token');
      expect(result.user.mustChangePassword).toBe(true);
    });
  });

  describe('changePassword', () => {
    const dto = {
      currentPassword: PASSWORD,
      newPassword: 'NewStrongPassword123',
    };

    it('hashes the new password, clears the flag, revokes sessions, and audits', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByIdForAuth.mockResolvedValue(
        buildUser({
          passwordHash,
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
          mustChangePassword: true,
        }),
      );
      usersService.changePassword.mockImplementation(
        async (_id: string, newPasswordHash: string) =>
          buildUser({
            passwordHash: newPasswordHash,
            status: UserStatus.ACTIVE,
            isEmailVerified: true,
            mustChangePassword: false,
          }),
      );

      const result = await service.changePassword(USER_ID, dto, {
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });

      const changeArgs = usersService.changePassword.mock.calls[0] as [
        string,
        string,
      ];
      expect(changeArgs[0]).toBe(USER_ID);
      expect(changeArgs[1]).not.toBe(dto.newPassword);
      await expect(
        argon2.verify(changeArgs[1], dto.newPassword),
      ).resolves.toBe(true);
      expect(refreshTokensRepository.revokeAllForUser).toHaveBeenCalledWith(
        USER_ID,
      );
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: USER_ID,
        action: 'PASSWORD_CHANGED',
        entityType: 'AUTHENTICATION',
        entityId: USER_ID,
        description: 'User changed their password.',
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });
      expect(result.message).toContain('Password changed successfully');
    });

    it('rejects an incorrect current password', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByIdForAuth.mockResolvedValue(
        buildUser({ passwordHash }),
      );

      await expect(
        service.changePassword(USER_ID, {
          ...dto,
          currentPassword: 'WrongPassword123',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(usersService.changePassword).not.toHaveBeenCalled();
      expect(refreshTokensRepository.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('rejects reusing the current password as the new password', async () => {
      const passwordHash = await argon2.hash(PASSWORD);
      usersService.findByIdForAuth.mockResolvedValue(
        buildUser({ passwordHash }),
      );

      await expect(
        service.changePassword(USER_ID, {
          currentPassword: PASSWORD,
          newPassword: PASSWORD,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(usersService.changePassword).not.toHaveBeenCalled();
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

  describe('forgotPassword', () => {
    it('always returns a neutral message', async () => {
      const result = await service.forgotPassword({
        email: 'test@example.com',
      });

      expect(otpService.requestPasswordReset).toHaveBeenCalledWith(
        'test@example.com',
      );
      expect(result.message).toContain('If an account exists');
    });
  });

  describe('resetPassword', () => {
    const dto = {
      email: 'test@example.com',
      code: '483920',
      newPassword: 'NewStrongPassword123',
    };

    it('hashes the new password, clears the reset code, and records an audit event', async () => {
      otpService.verifyPasswordResetCode.mockResolvedValue(
        buildUser({ status: UserStatus.ACTIVE, isEmailVerified: true }),
      );
      usersService.completePasswordReset.mockImplementation(
        async (_id: string, passwordHash: string) =>
          buildUser({ passwordHash, status: UserStatus.ACTIVE }),
      );

      const result = await service.resetPassword(dto, {
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });

      expect(otpService.verifyPasswordResetCode).toHaveBeenCalledWith(
        'test@example.com',
        '483920',
      );
      const completeArgs = usersService.completePasswordReset.mock.calls[0] as [
        string,
        string,
      ];
      expect(completeArgs[0]).toBe(USER_ID);
      expect(completeArgs[1]).not.toBe(dto.newPassword);
      await expect(
        argon2.verify(completeArgs[1], dto.newPassword),
      ).resolves.toBe(true);
      expect(result.message).toContain('Password reset successfully');
      expect(refreshTokensRepository.revokeAllForUser).toHaveBeenCalledWith(
        USER_ID,
      );
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: USER_ID,
        action: 'PASSWORD_RESET',
        entityType: 'AUTHENTICATION',
        entityId: USER_ID,
        description: 'User reset their password using an OTP code.',
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });
    });

    it('rejects a suspended account', async () => {
      otpService.verifyPasswordResetCode.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(service.resetPassword(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.completePasswordReset).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('propagates an invalid reset code without changing the password', async () => {
      otpService.verifyPasswordResetCode.mockRejectedValue(
        new UnauthorizedException('Invalid password reset code'),
      );

      await expect(service.resetPassword(dto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.completePasswordReset).not.toHaveBeenCalled();
    });
  });

  describe('microsoftLogin', () => {
    const profile: MicrosoftProfile = {
      microsoftId: 'microsoft-sub-123',
      email: 'microsoft@example.com',
      emailVerified: true,
      firstName: 'Microsoft',
      lastName: 'User',
    };

    it('creates a new active verified account on first sign-in', async () => {
      usersService.findByMicrosoftId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(null);
      usersService.createOAuthUser.mockResolvedValue(
        buildUser({
          email: 'microsoft@example.com',
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      const result = await service.microsoftLogin(profile);

      expect(usersService.createOAuthUser).toHaveBeenCalledWith({
        firstName: 'Microsoft',
        lastName: 'User',
        email: 'microsoft@example.com',
        microsoftId: 'microsoft-sub-123',
      });
      expect(usersService.linkGoogleAccount).not.toHaveBeenCalled();
      expect(result.accessToken).toBe('signed-token');
      expect(result.user.email).toBe('microsoft@example.com');
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: result.user.id,
          action: 'LOGIN_SUCCESS',
          entityType: 'AUTHENTICATION',
          metadata: { provider: 'microsoft' },
        }),
      );
    });

    it('links an existing account instead of creating a duplicate', async () => {
      usersService.findByMicrosoftId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(
        buildUser({ email: 'microsoft@example.com' }),
      );
      usersService.linkMicrosoftAccount.mockResolvedValue(
        buildUser({
          email: 'microsoft@example.com',
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
        }),
      );

      const result = await service.microsoftLogin(profile);

      expect(usersService.linkMicrosoftAccount).toHaveBeenCalledWith(
        USER_ID,
        'microsoft-sub-123',
      );
      expect(usersService.createOAuthUser).not.toHaveBeenCalled();
      expect(result.accessToken).toBe('signed-token');
    });

    it('rejects a suspended account', async () => {
      usersService.findByMicrosoftId.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(service.microsoftLogin(profile)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(usersService.linkMicrosoftAccount).not.toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          action: 'LOGIN_FAILED',
          metadata: {
            reason: 'ACCOUNT_INACTIVE',
            provider: 'microsoft',
          },
        }),
      );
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

  describe('refreshTokens', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const storedToken = {
      id: 'old-token-id',
      userId: USER_ID,
      revokedAt: null as Date | null,
      expiresAt: future,
    };

    it('rotates the refresh token and issues a new token pair', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
      });
      refreshTokensRepository.findByTokenHash.mockResolvedValue(storedToken);
      usersService.findById.mockResolvedValue(
        buildUser({ status: UserStatus.ACTIVE, isEmailVerified: true }),
      );
      refreshTokensRepository.create.mockResolvedValue({
        id: 'new-token-id',
      });

      const result = await service.refreshTokens('old-refresh-token', {
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });

      expect(jwtService.verifyAsync).toHaveBeenCalledWith(
        'old-refresh-token',
        { secret: 'refresh-secret' },
      );
      expect(result.accessToken).toBe('signed-token');
      expect(result.refreshToken).toBe('signed-refresh-token');
      expect(refreshTokensRepository.revoke).toHaveBeenCalledWith(
        'old-token-id',
        'new-token-id',
      );
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: USER_ID,
        action: 'TOKEN_REFRESHED',
        entityType: 'AUTHENTICATION',
        entityId: USER_ID,
        description: 'User refreshed their access token.',
        ipAddress: '203.0.113.10',
        userAgent: 'vitest-agent',
        requestId: 'request-1',
      });
    });

    it('rejects a token that fails verification', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(
        service.refreshTokens('bad-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokensRepository.findByTokenHash).not.toHaveBeenCalled();
    });

    it('rejects a token that is not a refresh token', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'access',
      });

      await expect(
        service.refreshTokens('access-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokensRepository.findByTokenHash).not.toHaveBeenCalled();
    });

    it('rejects a token that is not stored', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
      });
      refreshTokensRepository.findByTokenHash.mockResolvedValue(null);

      await expect(
        service.refreshTokens('unknown-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('revokes every session when a rotated token is reused', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
      });
      refreshTokensRepository.findByTokenHash.mockResolvedValue({
        ...storedToken,
        revokedAt: new Date(),
      });

      await expect(
        service.refreshTokens('reused-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokensRepository.revokeAllForUser).toHaveBeenCalledWith(
        USER_ID,
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: USER_ID,
          action: 'REFRESH_TOKEN_REUSE_DETECTED',
        }),
      );
      expect(refreshTokensRepository.create).not.toHaveBeenCalled();
    });

    it('rejects an expired stored token', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
      });
      refreshTokensRepository.findByTokenHash.mockResolvedValue({
        ...storedToken,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(
        service.refreshTokens('expired-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokensRepository.revoke).not.toHaveBeenCalled();
    });

    it('rejects an inactive user and revokes the token', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
      });
      refreshTokensRepository.findByTokenHash.mockResolvedValue(storedToken);
      usersService.findById.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(
        service.refreshTokens('old-refresh-token'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(refreshTokensRepository.revoke).toHaveBeenCalledWith(
        'old-token-id',
      );
      expect(refreshTokensRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the presented refresh token and records an audit event', async () => {
      refreshTokensRepository.findByTokenHash.mockResolvedValue({
        id: 'token-id',
        userId: USER_ID,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });

      const result = await service.logout('refresh-token', {
        ipAddress: '203.0.113.10',
      });

      expect(refreshTokensRepository.revoke).toHaveBeenCalledWith('token-id');
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: USER_ID,
        action: 'LOGOUT',
        entityType: 'AUTHENTICATION',
        entityId: USER_ID,
        description: 'User logged out.',
        ipAddress: '203.0.113.10',
      });
      expect(result.message).toBe('Logged out successfully.');
    });

    it('succeeds without revoking when the token is unknown', async () => {
      refreshTokensRepository.findByTokenHash.mockResolvedValue(null);

      const result = await service.logout('unknown-token');

      expect(refreshTokensRepository.revoke).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
      expect(result.message).toBe('Logged out successfully.');
    });
  });
});
