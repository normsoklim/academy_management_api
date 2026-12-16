import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';

import { UsersService } from '../users/users.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { OtpService } from './otp.service.js';
import { GoogleProfile } from './strategies/google.strategy.js';
import { User, UserStatus } from '../users/entities/user.entity.js';

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    status: UserStatus;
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
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly otpService: OtpService,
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

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.usersService.findByEmailForAuth(dto.email);

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await argon2.verify(
      user.passwordHash,
      dto.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isEmailVerified) {
      throw new UnauthorizedException(
        'Please verify your email address before logging in.',
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Your account is not active');
    }

    const lastLoginAt = new Date();
    await this.usersService.updateLastLogin(user.id, lastLoginAt);
    user.lastLoginAt = lastLoginAt;

    return this.createAuthResponse(user);
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<AuthResponse> {
    const user = await this.otpService.verifyEmail(dto.email, dto.code);

    return this.createAuthResponse(user);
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

  /**
   * Handles a Google OAuth login. Creates the account on first sign-in and
   * links the Google identity to an existing email-matched account.
   */
  async googleLogin(profile: GoogleProfile): Promise<AuthResponse> {
    const email = profile.email.toLowerCase().trim();

    let user = await this.usersService.findByGoogleId(profile.googleId);

    if (!user) {
      const existing = await this.usersService.findByEmail(email);

      if (existing) {
        if (existing.status === UserStatus.SUSPENDED) {
          throw new UnauthorizedException('Your account is not active');
        }

        user = await this.usersService.linkGoogleAccount(
          existing.id,
          profile.googleId,
        );
      } else {
        user = await this.usersService.createOAuthUser({
          firstName: profile.firstName,
          lastName: profile.lastName,
          email: profile.email,
          googleId: profile.googleId,
        });
      }
    }

    if (!user) {
      throw new UnauthorizedException('Unable to sign in with Google');
    }

    if (!user.isEmailVerified) {
      // Google did not confirm the address; require OTP verification.
      await this.otpService.requestVerification(user.email);

      throw new UnauthorizedException(
        'Please verify your email address before logging in.',
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Your account is not active');
    }

    return this.createAuthResponse(user);
  }

  private toPublicUser(user: User): RegisterResponse['user'] {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: user.status,
    };
  }

  private async createAuthResponse(user: User): Promise<AuthResponse> {
    const payload = {
      sub: user.id,
      email: user.email,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.configService.get<string>(
        'JWT_ACCESS_EXPIRES_IN',
        '15m',
      ),
      user: this.toPublicUser(user),
    };
  }
}
