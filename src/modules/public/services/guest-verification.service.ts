import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomInt, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

import { MailService } from '../../mail/mail.service.js';
import { EnrollmentsService } from '../../enrollments/enrollments.service.js';

const GUEST_PURPOSE = 'GUEST_ENROLLMENT';
const GUEST_TOKEN_TTL = '15m';
const OTP_LENGTH = 6;
const OTP_EXPIRES_IN_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 60;

interface GuestOtpRecord {
  email: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  sentAt: Date;
}

@Injectable()
export class GuestVerificationService {
  private readonly otpStore = new Map<string, GuestOtpRecord>();

  constructor(
    private readonly mailService: MailService,
    private readonly enrollmentsService: EnrollmentsService,
    private readonly jwtService: JwtService,
  ) {}

  async requestVerification(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();

    const now = Date.now();
    const existing = this.otpStore.get(normalizedEmail);

    if (existing) {
      const elapsedMs = now - existing.sentAt.getTime();
      const remainingMs = OTP_RESEND_COOLDOWN_SECONDS * 1000 - elapsedMs;

      if (remainingMs > 0) {
        throw new BadRequestException(
          `Please wait ${Math.ceil(remainingMs / 1000)} seconds before requesting a new code.`,
        );
      }
    }

    const otp = this.generateOtp();
    const codeHash = await argon2.hash(otp);
    const expiresAt = new Date(now + OTP_EXPIRES_IN_MINUTES * 60 * 1000);

    this.otpStore.set(normalizedEmail, {
      email: normalizedEmail,
      codeHash,
      expiresAt,
      attempts: 0,
      sentAt: new Date(),
    });

    await this.mailService.sendOtpEmail(
      normalizedEmail,
      otp,
      OTP_EXPIRES_IN_MINUTES,
    );
  }

  async verifyAndIssueToken(
    email: string,
    otp: string,
    guestReference: string,
  ): Promise<{ accessToken: string; expiresIn: string; enrollmentId: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const record = this.otpStore.get(normalizedEmail);

    if (!record) {
      throw new UnauthorizedException(
        'Invalid email or verification code.',
      );
    }

    if (record.expiresAt.getTime() < Date.now()) {
      this.otpStore.delete(normalizedEmail);
      throw new BadRequestException(
        'Verification code expired. Please request a new one.',
      );
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException(
        'Too many attempts. Please request a new code.',
      );
    }

    const isValid = await argon2.verify(record.codeHash, otp);

    if (!isValid) {
      record.attempts += 1;
      this.otpStore.set(normalizedEmail, record);

      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        throw new BadRequestException(
          'Too many attempts. Please request a new code.',
        );
      }

      throw new UnauthorizedException('Invalid verification code');
    }

    // Invalidate the OTP after successful verification.
    this.otpStore.delete(normalizedEmail);

    // Find the enrollment by guest reference. The student email on the
    // enrollment must match the verified email; do not reveal whether it
    // does by returning a generic error either way.
    const enrollment =
      await this.enrollmentsService.findByPublicReference(guestReference);

    if (
      !enrollment ||
      !enrollment.student ||
      enrollment.student.email?.toLowerCase() !== normalizedEmail
    ) {
      throw new UnauthorizedException(
        'Invalid email or verification code.',
      );
    }

    const payload = {
      sub: guestReference,
      enrollmentId: enrollment.id,
      purpose: GUEST_PURPOSE,
      type: 'guest',
      jti: randomUUID(),
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: GUEST_TOKEN_TTL,
    });

    return {
      accessToken,
      expiresIn: GUEST_TOKEN_TTL,
      enrollmentId: enrollment.id,
    };
  }

  private generateOtp(): string {
    const value = randomInt(0, 10 ** OTP_LENGTH);
    return value.toString().padStart(OTP_LENGTH, '0');
  }
}
