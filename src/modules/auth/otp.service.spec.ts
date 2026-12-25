import {
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';

import { OtpService } from './otp.service.js';
import { UsersService } from '../users/users.service.js';
import { MailService } from '../mail/mail.service.js';
import { User, UserStatus } from '../users/entities/user.entity.js';

const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const EMAIL = 'test@example.com';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    firstName: 'Sok',
    lastName: 'Lim',
    email: EMAIL,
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

describe('OtpService', () => {
  let service: OtpService;
  let usersService: {
    findByEmailForVerification: ReturnType<typeof vi.fn>;
    updateEmailVerification: ReturnType<typeof vi.fn>;
    markEmailVerified: ReturnType<typeof vi.fn>;
    findByEmailForPasswordReset: ReturnType<typeof vi.fn>;
    updatePasswordReset: ReturnType<typeof vi.fn>;
  };
  let mailService: {
    sendOtpEmail: ReturnType<typeof vi.fn>;
    sendPasswordResetEmail: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    usersService = {
      findByEmailForVerification: vi.fn(),
      updateEmailVerification: vi.fn(),
      markEmailVerified: vi.fn(),
      findByEmailForPasswordReset: vi.fn(),
      updatePasswordReset: vi.fn(),
    };
    mailService = {
      sendOtpEmail: vi.fn().mockResolvedValue(undefined),
      sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: UsersService, useValue: usersService },
        { provide: MailService, useValue: mailService },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string, fallback?: number) => {
              const values: Record<string, number> = {
                OTP_LENGTH: 6,
                OTP_EXPIRES_IN_MINUTES: 10,
                OTP_MAX_ATTEMPTS: 5,
                OTP_RESEND_COOLDOWN_SECONDS: 60,
              };
              return values[key] ?? fallback;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<OtpService>(OtpService);
  });

  describe('requestVerification', () => {
    it('stores a hashed code and emails it', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser(),
      );
      usersService.updateEmailVerification.mockImplementation(
        async (_id: string, data: { emailVerificationCodeHash: string }) =>
          buildUser({ emailVerificationCodeHash: data.emailVerificationCodeHash }),
      );

      await service.requestVerification(EMAIL);

      const stored = usersService.updateEmailVerification.mock.calls[0][1] as {
        emailVerificationCodeHash: string;
        emailVerificationAttempts: number;
        emailVerificationExpiresAt: Date;
      };
      expect(stored.emailVerificationAttempts).toBe(0);
      expect(stored.emailVerificationExpiresAt.getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(stored.emailVerificationCodeHash).not.toMatch(/^\d{6}$/);

      expect(mailService.sendOtpEmail).toHaveBeenCalledWith(
        EMAIL,
        expect.stringMatching(/^\d{6}$/),
        10,
      );
    });

    it('does nothing when the email is unknown', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(null);

      await expect(
        service.requestVerification('nobody@example.com'),
      ).resolves.toBeUndefined();
      expect(mailService.sendOtpEmail).not.toHaveBeenCalled();
    });

    it('enforces the resend cooldown', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({
          emailVerificationSentAt: new Date(Date.now() - 5000),
        }),
      );

      await expect(service.requestVerification(EMAIL)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(usersService.updateEmailVerification).not.toHaveBeenCalled();
    });

    it('allows a new code after the cooldown has passed', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({
          emailVerificationSentAt: new Date(Date.now() - 120000),
        }),
      );
      usersService.updateEmailVerification.mockResolvedValue(buildUser());

      await service.requestVerification(EMAIL);

      expect(mailService.sendOtpEmail).toHaveBeenCalled();
    });
  });

  describe('verifyEmail', () => {
    async function setupWithCode(code: string, otp: string) {
      const codeHash = await argon2.hash(otp);
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({
          emailVerificationCodeHash: codeHash,
          emailVerificationExpiresAt: new Date(Date.now() + 600000),
          emailVerificationAttempts: 0,
        }),
      );
      usersService.markEmailVerified.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          isEmailVerified: true,
          emailVerificationCodeHash: null,
        }),
      );
      return codeHash;
    }

    it('verifies a correct code and activates the account', async () => {
      await setupWithCode('483920', '483920');

      const result = await service.verifyEmail(EMAIL, '483920');

      expect(result.isEmailVerified).toBe(true);
      expect(result.status).toBe(UserStatus.ACTIVE);
      expect(usersService.markEmailVerified).toHaveBeenCalledWith(USER_ID);
    });

    it('rejects an incorrect code and increments the attempt counter', async () => {
      await setupWithCode('483920', '483920');

      await expect(
        service.verifyEmail(EMAIL, '000000'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(usersService.updateEmailVerification).toHaveBeenCalledWith(
        USER_ID,
        { emailVerificationAttempts: 1 },
      );
      expect(usersService.markEmailVerified).not.toHaveBeenCalled();
    });

    it('rejects an expired code', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({
          emailVerificationCodeHash: 'hash',
          emailVerificationExpiresAt: new Date(Date.now() - 1000),
          emailVerificationAttempts: 0,
        }),
      );

      await expect(
        service.verifyEmail(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(usersService.markEmailVerified).not.toHaveBeenCalled();
    });

    it('rejects when no code was requested', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser(),
      );

      await expect(
        service.verifyEmail(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an already verified email', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({ isEmailVerified: true }),
      );

      await expect(
        service.verifyEmail(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('blocks verification once the attempt limit is reached', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(
        buildUser({
          emailVerificationCodeHash: 'hash',
          emailVerificationExpiresAt: new Date(Date.now() + 600000),
          emailVerificationAttempts: 5,
        }),
      );

      await expect(
        service.verifyEmail(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(usersService.markEmailVerified).not.toHaveBeenCalled();
    });

    it('rejects an unknown email', async () => {
      usersService.findByEmailForVerification.mockResolvedValue(null);

      await expect(
        service.verifyEmail('nobody@example.com', '483920'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('requestPasswordReset', () => {
    it('stores a hashed code and emails it', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({ status: UserStatus.ACTIVE }),
      );
      usersService.updatePasswordReset.mockResolvedValue(buildUser());

      await service.requestPasswordReset(EMAIL);

      const stored = usersService.updatePasswordReset.mock.calls[0][1] as {
        passwordResetCodeHash: string;
        passwordResetAttempts: number;
        passwordResetExpiresAt: Date;
        passwordResetSentAt: Date;
      };
      expect(stored.passwordResetAttempts).toBe(0);
      expect(stored.passwordResetExpiresAt.getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(stored.passwordResetCodeHash).not.toMatch(/^\d{6}$/);

      expect(mailService.sendPasswordResetEmail).toHaveBeenCalledWith(
        EMAIL,
        expect.stringMatching(/^\d{6}$/),
        10,
      );
    });

    it('does nothing when the email is unknown', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(null);

      await expect(
        service.requestPasswordReset('nobody@example.com'),
      ).resolves.toBeUndefined();
      expect(mailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('does nothing for a suspended account', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({ status: UserStatus.SUSPENDED }),
      );

      await expect(service.requestPasswordReset(EMAIL)).resolves.toBeUndefined();
      expect(usersService.updatePasswordReset).not.toHaveBeenCalled();
      expect(mailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('silently ignores a request inside the resend cooldown', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          passwordResetSentAt: new Date(Date.now() - 5000),
        }),
      );

      await expect(service.requestPasswordReset(EMAIL)).resolves.toBeUndefined();
      expect(usersService.updatePasswordReset).not.toHaveBeenCalled();
      expect(mailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('allows a new code after the cooldown has passed', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          passwordResetSentAt: new Date(Date.now() - 120000),
        }),
      );
      usersService.updatePasswordReset.mockResolvedValue(buildUser());

      await service.requestPasswordReset(EMAIL);

      expect(mailService.sendPasswordResetEmail).toHaveBeenCalled();
    });
  });

  describe('verifyPasswordResetCode', () => {
    async function setupWithCode(otp: string) {
      const codeHash = await argon2.hash(otp);
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          passwordResetCodeHash: codeHash,
          passwordResetExpiresAt: new Date(Date.now() + 600000),
          passwordResetAttempts: 0,
        }),
      );
      return codeHash;
    }

    it('returns the user for a correct code', async () => {
      await setupWithCode('483920');

      const result = await service.verifyPasswordResetCode(EMAIL, '483920');

      expect(result.id).toBe(USER_ID);
      expect(usersService.updatePasswordReset).not.toHaveBeenCalled();
    });

    it('rejects an incorrect code and increments the attempt counter', async () => {
      await setupWithCode('483920');

      await expect(
        service.verifyPasswordResetCode(EMAIL, '000000'),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(usersService.updatePasswordReset).toHaveBeenCalledWith(USER_ID, {
        passwordResetAttempts: 1,
      });
    });

    it('rejects an expired code', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          passwordResetCodeHash: 'hash',
          passwordResetExpiresAt: new Date(Date.now() - 1000),
          passwordResetAttempts: 0,
        }),
      );

      await expect(
        service.verifyPasswordResetCode(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when no code was requested', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({ status: UserStatus.ACTIVE }),
      );

      await expect(
        service.verifyPasswordResetCode(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('blocks verification once the attempt limit is reached', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(
        buildUser({
          status: UserStatus.ACTIVE,
          passwordResetCodeHash: 'hash',
          passwordResetExpiresAt: new Date(Date.now() + 600000),
          passwordResetAttempts: 5,
        }),
      );

      await expect(
        service.verifyPasswordResetCode(EMAIL, '483920'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an unknown email', async () => {
      usersService.findByEmailForPasswordReset.mockResolvedValue(null);

      await expect(
        service.verifyPasswordResetCode('nobody@example.com', '483920'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
