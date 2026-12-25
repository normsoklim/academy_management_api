import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';

import { UsersService } from '../users/users.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { OtpService } from './otp.service.js';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository.js';
import { GoogleProfile } from './strategies/google.strategy.js';
import { MicrosoftProfile } from './strategies/microsoft.strategy.js';
import { User, UserStatus } from '../users/entities/user.entity.js';
import {
  AuditLogsService,
  type CreateAuditLogInput,
} from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

/** Fallback lifetime used when a refresh token has no readable `exp` claim. */
const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  refreshExpiresIn: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    status: UserStatus;
    mustChangePassword: boolean;
  };
}

export interface RegisterResponse {
  message: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    status: UserStatus;
    mustChangePassword: boolean;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly otpService: OtpService,
    private readonly auditLogsService: AuditLogsService,
    private readonly refreshTokensRepository: RefreshTokensRepository,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const existingUser = await this.usersService.findByEmail(dto.email);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await argon2.hash(dto.password);

    const user = await this.usersService.createUser({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      passwordHash,
    });

    // The account is created unverified and receives no token yet.
    await this.otpService.requestVerification(user.email);

    return {
      message:
        'Registration successful. Please check your email to verify your account.',
      user: this.toPublicUser(user),
    };
  }

  async login(
    dto: LoginDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    const user = await this.usersService.findByEmailForAuth(dto.email);

    if (!user || !user.passwordHash) {
      await this.recordFailedLogin('INVALID_CREDENTIALS', requestInfo);
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await argon2.verify(
      user.passwordHash,
      dto.password,
    );

    if (!isPasswordValid) {
      await this.recordFailedLogin('INVALID_CREDENTIALS', requestInfo);
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isEmailVerified) {
      await this.recordFailedLogin('EMAIL_NOT_VERIFIED', requestInfo);
      throw new UnauthorizedException(
        'Please verify your email address before logging in.',
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this.recordFailedLogin('ACCOUNT_INACTIVE', requestInfo);
      throw new UnauthorizedException('Your account is not active');
    }

    const lastLoginAt = new Date();
    await this.usersService.updateLastLogin(user.id, lastLoginAt);
    user.lastLoginAt = lastLoginAt;

    await this.recordAuthenticationEvent({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTHENTICATION',
      entityId: user.id,
      description: 'User logged in successfully.',
      ...requestInfo,
    });

    return this.createAuthResponse(user, requestInfo);
  }

  /**
   * Records a failed login attempt without letting an audit failure change the
   * authentication result. Audit problems are surfaced in the application log
   * instead of turning a rejected login into a server error.
   */
  private async recordFailedLogin(
    reason: string,
    requestInfo: AuditRequestInfo,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.recordAuthenticationEvent({
      actorUserId: null,
      action: 'LOGIN_FAILED',
      entityType: 'AUTHENTICATION',
      description: 'Failed login attempt.',
      metadata: {
        reason,
        ...metadata,
      },
      ...requestInfo,
    });
  }

  /**
   * Authentication events define an availability-first failure policy: the
   * audit write is attempted, and a failure is logged but does not block or
   * alter the authentication response.
   */
  private async recordAuthenticationEvent(
    input: CreateAuditLogInput,
  ): Promise<void> {
    try {
      await this.auditLogsService.record(input);
    } catch (error) {
      this.logger.error(
        `Failed to record audit event ${input.action}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async verifyEmail(
    dto: VerifyEmailDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    const user = await this.otpService.verifyEmail(dto.email, dto.code);

    return this.createAuthResponse(user, requestInfo);
  }

  async resendVerification(
    dto: ResendVerificationDto,
  ): Promise<{ message: string }> {
    await this.otpService.requestVerification(dto.email);

    return {
      message:
        'If an account exists and is unverified, a new code has been sent.',
    };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    await this.otpService.requestPasswordReset(dto.email);

    return {
      message:
        'If an account exists, a password reset code has been sent to your email.',
    };
  }

  async resetPassword(
    dto: ResetPasswordDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    const user = await this.otpService.verifyPasswordResetCode(
      dto.email,
      dto.code,
    );

    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException('Your account is not active');
    }

    const passwordHash = await argon2.hash(dto.newPassword);
    const updated = await this.usersService.completePasswordReset(
      user.id,
      passwordHash,
    );

    if (!updated) {
      throw new UnauthorizedException('Unable to reset password');
    }

    // A password reset invalidates every existing session.
    try {
      await this.refreshTokensRepository.revokeAllForUser(user.id);
    } catch (error) {
      this.logger.error(
        `Failed to revoke refresh tokens for user ${user.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }

    await this.recordAuthenticationEvent({
      actorUserId: user.id,
      action: 'PASSWORD_RESET',
      entityType: 'AUTHENTICATION',
      entityId: user.id,
      description: 'User reset their password using an OTP code.',
      ...requestInfo,
    });

    return {
      message:
        'Password reset successfully. You can now log in with your new password.',
    };
  }

  /**
   * Changes the authenticated user's password. Used both for voluntary
   * changes and for the mandatory change after logging in with a temporary
   * password supplied by a Super Admin.
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    const user = await this.usersService.findByIdForAuth(userId);

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Unable to change password');
    }

    const isCurrentPasswordValid = await argon2.verify(
      user.passwordHash,
      dto.currentPassword,
    );

    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const passwordHash = await argon2.hash(dto.newPassword);
    const updated = await this.usersService.changePassword(
      userId,
      passwordHash,
    );

    if (!updated) {
      throw new UnauthorizedException('Unable to change password');
    }

    try {
      await this.refreshTokensRepository.revokeAllForUser(userId);
    } catch (error) {
      this.logger.error(
        `Failed to revoke refresh tokens for user ${userId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }

    await this.recordAuthenticationEvent({
      actorUserId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'AUTHENTICATION',
      entityId: userId,
      description: 'User changed their password.',
      ...requestInfo,
    });

    return {
      message:
        'Password changed successfully. Please log in again with your new password.',
    };
  }

  /**
   * Handles a Google OAuth login. Creates the account on first sign-in and
   * links the Google identity to an existing email-matched account.
   */
  async googleLogin(
    profile: GoogleProfile,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    return this.oauthLogin(
      'google',
      {
        providerId: profile.googleId,
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
      },
      requestInfo,
    );
  }

  /**
   * Handles a Microsoft OAuth login (Microsoft identity platform / Entra ID).
   * Creates the account on first sign-in and links the Microsoft identity to
   * an existing email-matched account.
   */
  async microsoftLogin(
    profile: MicrosoftProfile,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    return this.oauthLogin(
      'microsoft',
      {
        providerId: profile.microsoftId,
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
      },
      requestInfo,
    );
  }

  private async oauthLogin(
    provider: 'google' | 'microsoft',
    identity: {
      providerId: string;
      email: string;
      firstName: string;
      lastName: string;
    },
    requestInfo: AuditRequestInfo,
  ): Promise<AuthResponse> {
    const providerName = provider === 'google' ? 'Google' : 'Microsoft';
    const email = identity.email.toLowerCase().trim();

    let user =
      provider === 'google'
        ? await this.usersService.findByGoogleId(identity.providerId)
        : await this.usersService.findByMicrosoftId(identity.providerId);

    if (!user) {
      const existing = await this.usersService.findByEmail(email);

      if (existing) {
        if (existing.status === UserStatus.SUSPENDED) {
          await this.recordFailedLogin('ACCOUNT_INACTIVE', requestInfo, {
            provider,
          });
          throw new UnauthorizedException('Your account is not active');
        }

        user =
          provider === 'google'
            ? await this.usersService.linkGoogleAccount(
                existing.id,
                identity.providerId,
              )
            : await this.usersService.linkMicrosoftAccount(
                existing.id,
                identity.providerId,
              );
      } else {
        user = await this.usersService.createOAuthUser({
          firstName: identity.firstName,
          lastName: identity.lastName,
          email: identity.email,
          ...(provider === 'google'
            ? { googleId: identity.providerId }
            : { microsoftId: identity.providerId }),
        });
      }
    }

    if (!user) {
      await this.recordFailedLogin('INVALID_CREDENTIALS', requestInfo, {
        provider,
      });
      throw new UnauthorizedException(`Unable to sign in with ${providerName}`);
    }

    if (!user.isEmailVerified) {
      // The provider did not confirm the address; require OTP verification.
      await this.otpService.requestVerification(user.email);
      await this.recordFailedLogin('EMAIL_NOT_VERIFIED', requestInfo, {
        provider,
      });

      throw new UnauthorizedException(
        'Please verify your email address before logging in.',
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this.recordFailedLogin('ACCOUNT_INACTIVE', requestInfo, {
        provider,
      });
      throw new UnauthorizedException('Your account is not active');
    }

    await this.recordAuthenticationEvent({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTHENTICATION',
      entityId: user.id,
      description: 'User logged in successfully.',
      metadata: {
        provider,
      },
      ...requestInfo,
    });

    return this.createAuthResponse(user, requestInfo);
  }

  /**
   * Exchanges a valid refresh token for a new access/refresh token pair.
   * Refresh tokens are single-use: the presented token is revoked and linked
   * to its replacement. Presenting an already-revoked token is treated as
   * reuse and revokes every active session for the user.
   */
  async refreshTokens(
    refreshToken: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    let payload: { sub?: string; type?: string };

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.getRefreshSecret(),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (!payload?.sub || payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const stored = await this.refreshTokensRepository.findByTokenHash(
      this.hashToken(refreshToken),
    );

    if (!stored) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (stored.revokedAt) {
      await this.refreshTokensRepository.revokeAllForUser(stored.userId);
      await this.recordAuthenticationEvent({
        actorUserId: stored.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        entityType: 'AUTHENTICATION',
        entityId: stored.userId,
        description:
          'A revoked refresh token was presented again; all sessions were revoked.',
        ...requestInfo,
      });
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (new Date(stored.expiresAt).getTime() <= Date.now()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findById(stored.userId);

    if (!user || user.status !== UserStatus.ACTIVE) {
      await this.refreshTokensRepository.revoke(stored.id);
      throw new UnauthorizedException('Your account is not active');
    }

    const { response, refreshTokenId } = await this.issueTokens(
      user,
      requestInfo,
    );
    await this.refreshTokensRepository.revoke(stored.id, refreshTokenId);

    await this.recordAuthenticationEvent({
      actorUserId: user.id,
      action: 'TOKEN_REFRESHED',
      entityType: 'AUTHENTICATION',
      entityId: user.id,
      description: 'User refreshed their access token.',
      ...requestInfo,
    });

    return response;
  }

  /**
   * Revokes the presented refresh token. Always succeeds so a client can
   * clear its local session even if the token was already invalid.
   */
  async logout(
    refreshToken: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    const stored = await this.refreshTokensRepository.findByTokenHash(
      this.hashToken(refreshToken),
    );

    if (stored && !stored.revokedAt) {
      await this.refreshTokensRepository.revoke(stored.id);
      await this.recordAuthenticationEvent({
        actorUserId: stored.userId,
        action: 'LOGOUT',
        entityType: 'AUTHENTICATION',
        entityId: stored.userId,
        description: 'User logged out.',
        ...requestInfo,
      });
    }

    return { message: 'Logged out successfully.' };
  }

  private toPublicUser(user: User): RegisterResponse['user'] {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private getRefreshSecret(): string {
    const secret = this.configService.get<string>('JWT_REFRESH_SECRET');

    if (!secret) {
      throw new Error('JWT_REFRESH_SECRET is not configured');
    }

    return secret;
  }

  private getRefreshExpiresIn(): string {
    return this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');
  }

  private async issueTokens(
    user: User,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ response: AuthResponse; refreshTokenId: string }> {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });

    const refreshExpiresIn = this.getRefreshExpiresIn();
    const refreshToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        jti: randomUUID(),
        type: 'refresh',
      },
      {
        secret: this.getRefreshSecret(),
        expiresIn: refreshExpiresIn as JwtSignOptions['expiresIn'],
      },
    );

    const decoded = this.jwtService.decode(refreshToken) as {
      exp?: number;
    } | null;
    const expiresAt = decoded?.exp
      ? new Date(decoded.exp * 1000)
      : new Date(Date.now() + DEFAULT_REFRESH_TTL_MS);

    const stored = await this.refreshTokensRepository.create({
      userId: user.id,
      tokenHash: this.hashToken(refreshToken),
      expiresAt,
      userAgent: requestInfo.userAgent ?? null,
      ipAddress: requestInfo.ipAddress ?? null,
    });

    return {
      response: {
        accessToken,
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: this.configService.get<string>(
          'JWT_ACCESS_EXPIRES_IN',
          '15m',
        ),
        refreshExpiresIn,
        user: this.toPublicUser(user),
      },
      refreshTokenId: stored.id,
    };
  }

  private async createAuthResponse(
    user: User,
    requestInfo: AuditRequestInfo = {},
  ): Promise<AuthResponse> {
    const { response } = await this.issueTokens(user, requestInfo);

    return response;
  }
}
