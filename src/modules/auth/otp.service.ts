import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'node:crypto';
import * as argon2 from 'argon2';

import { UsersService } from '../users/users.service.js';
import { MailService } from '../mail/mail.service.js';
import { User } from '../users/entities/user.entity.js';

@Injectable()
export class OtpService {
  constructor(
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Generates a code, stores its hash, and emails it to the user.
   * Silently returns when the email is unknown so the endpoint cannot be
   * used to enumerate accounts.
   */
  async requestVerification(email: string): Promise<void> {
    const user = await this.usersService.findByEmailForVerification(email);

    if (!user) {
      return;
    }

    const cooldownSeconds = this.configService.get<number>(
      'OTP_RESEND_COOLDOWN_SECONDS',
      60,
    );

    if (user.emailVerificationSentAt) {
      const elapsedMs = Date.now() - user.emailVerificationSentAt.getTime();
      const remainingMs = cooldownSeconds * 1000 - elapsedMs;

      if (remainingMs > 0) {
        throw new BadRequestException(
          `Please wait ${Math.ceil(remainingMs / 1000)} seconds before requesting a new code.`,
        );
      }
    }

    const otp = this.generateOtp();
    const codeHash = await argon2.hash(otp);
    const expiresMinutes = this.configService.get<number>(
      'OTP_EXPIRES_IN_MINUTES',
      10,
    );
    const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);

    await this.usersService.updateEmailVerification(user.id, {
      emailVerificationCodeHash: codeHash,
      emailVerificationExpiresAt: expiresAt,
      emailVerificationAttempts: 0,
      emailVerificationSentAt: new Date(),
    });

    await this.mailService.sendOtpEmail(user.email, otp, expiresMinutes);
  }

  async verifyEmail(email: string, otp: string): Promise<User> {
    const user = await this.usersService.findByEmailForVerification(email);

    if (!user) {
      throw new UnauthorizedException('Invalid email or verification code');
    }

    if (user.isEmailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    if (
      !user.emailVerificationCodeHash ||
      !user.emailVerificationExpiresAt
    ) {
      throw new BadRequestException(
        'No verification code requested. Please request a new one.',
      );
    }

    if (user.emailVerificationExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Verification code expired. Please request a new one.',
      );
    }

    const maxAttempts = this.configService.get<number>(
      'OTP_MAX_ATTEMPTS',
      5,
    );

    if (user.emailVerificationAttempts >= maxAttempts) {
      throw new BadRequestException(
        'Too many attempts. Please request a new code.',
      );
    }

    const isValid = await argon2.verify(
      user.emailVerificationCodeHash,
      otp,
    );

    if (!isValid) {
      const attempts = user.emailVerificationAttempts + 1;

      await this.usersService.updateEmailVerification(user.id, {
        emailVerificationAttempts: attempts,
      });

      if (attempts >= maxAttempts) {
        throw new BadRequestException(
          'Too many attempts. Please request a new code.',
        );
      }

      throw new UnauthorizedException('Invalid verification code');
    }

    const verified = await this.usersService.markEmailVerified(user.id);

    if (!verified) {
      throw new UnauthorizedException('Unable to verify email');
    }

    return verified;
  }

  private generateOtp(): string {
    const length = this.configService.get<number>('OTP_LENGTH', 6);
    const value = randomInt(0, 10 ** length);
    return value.toString().padStart(length, '0');
  }
}
