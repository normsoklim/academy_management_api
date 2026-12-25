import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { AllowPasswordChangeRequired } from './decorators/allow-password-change-required.decorator.js';
import { GoogleAuthGuard } from './guards/google-auth.guard.js';
import { MicrosoftAuthGuard } from './guards/microsoft-auth.guard.js';
import type { OAuthFailureRequest } from './guards/google-auth.guard.js';
import { describeOAuthError } from './oauth-error.js';
import { GoogleProfile } from './strategies/google.strategy.js';
import { MicrosoftProfile } from './strategies/microsoft.strategy.js';
import type { AuthenticatedUser } from './strategies/jwt.strategy.js';
import { getRequestInfo } from '../../common/request-info.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { SkipResponseTransform } from '../../common/decorators/skip-response-transform.decorator.js';

interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ResponseMessage('Account registered successfully. Please verify your email.')
  @ApiOperation({ summary: 'Register a new account' })
  @ApiResponse({ status: 201, description: 'Account created; verify your email' })
  @ApiResponse({ status: 409, description: 'Email is already registered' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Email verified successfully.')
  @ApiOperation({ summary: 'Verify an email address with its OTP code' })
  @ApiResponse({ status: 200, description: 'Email verified; token issued' })
  @ApiResponse({ status: 400, description: 'Invalid, expired, or used code' })
  @ApiResponse({ status: 401, description: 'Invalid code' })
  verifyEmail(@Body() dto: VerifyEmailDto, @Req() request: Request) {
    return this.authService.verifyEmail(dto, getRequestInfo(request));
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(
    'If an account exists and is unverified, a new code has been sent.',
  )
  @ApiOperation({ summary: 'Request a new verification code' })
  @ApiResponse({ status: 200, description: 'Code sent (if applicable)' })
  @ApiResponse({ status: 400, description: 'Resend cooldown active' })
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(
    'If an account exists, a password reset code has been sent to your email.',
  )
  @ApiOperation({ summary: 'Request a password reset OTP code' })
  @ApiResponse({ status: 200, description: 'Reset code sent (if applicable)' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password reset successfully.')
  @ApiOperation({ summary: 'Reset a password using an OTP code' })
  @ApiResponse({ status: 200, description: 'Password reset successfully' })
  @ApiResponse({ status: 400, description: 'Invalid, expired, or used code' })
  @ApiResponse({ status: 401, description: 'Invalid code or inactive account' })
  resetPassword(@Body() dto: ResetPasswordDto, @Req() request: Request) {
    return this.authService.resetPassword(dto, getRequestInfo(request));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Login successful.')
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  login(@Body() dto: LoginDto, @Req() request: Request) {
    return this.authService.login(dto, getRequestInfo(request));
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @AllowPasswordChangeRequired()
  @ResponseMessage('Password changed successfully.')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the authenticated user password' })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({ status: 400, description: 'New password matches current password' })
  @ApiResponse({ status: 401, description: 'Missing token or wrong current password' })
  changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.authService.changePassword(
      request.user.id,
      dto,
      getRequestInfo(request),
    );
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Token refreshed successfully.')
  @ApiOperation({ summary: 'Exchange a refresh token for a new token pair' })
  @ApiResponse({ status: 200, description: 'New access and refresh tokens issued' })
  @ApiResponse({ status: 401, description: 'Invalid, expired, or revoked token' })
  refresh(@Body() dto: RefreshTokenDto, @Req() request: Request) {
    return this.authService.refreshTokens(dto.refreshToken, getRequestInfo(request));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Logged out successfully.')
  @ApiOperation({ summary: 'Revoke a refresh token' })
  @ApiResponse({ status: 200, description: 'Refresh token revoked' })
  logout(@Body() dto: RefreshTokenDto, @Req() request: Request) {
    return this.authService.logout(dto.refreshToken, getRequestInfo(request));
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @AllowPasswordChangeRequired()
  @ResponseMessage('Profile retrieved successfully.')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user' })
  @ApiResponse({ status: 200, description: 'Current user profile' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  getProfile(@Req() request: AuthenticatedRequest): AuthenticatedUser {
    return request.user;
  }

  @Get('google')
  @SkipResponseTransform()
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({
    summary: 'Start Google OAuth sign-in',
    description:
      'Redirects the browser to Google. Open this URL directly in a browser tab (or navigate to it from the frontend). It cannot be called with fetch or Swagger "Try it out", because it performs a cross-site redirect to accounts.google.com.',
  })
  googleAuth(): void {
    // Passport redirects to Google's consent page.
  }

  @Get('microsoft')
  @SkipResponseTransform()
  @UseGuards(MicrosoftAuthGuard)
  @ApiOperation({
    summary: 'Start Microsoft OAuth sign-in',
    description:
      'Redirects the browser to Microsoft (Entra ID) to sign in with a work or school account in the configured tenant. Mounted at /auth/microsoft (no API prefix) to match MICROSOFT_CALLBACK_URL.',
  })
  microsoftAuth(): void {
    // Passport redirects to Microsoft's consent page.
  }

  @Get('microsoft/callback')
  @SkipResponseTransform()
  @UseGuards(MicrosoftAuthGuard)
  @ApiOperation({ summary: 'Handle the Microsoft OAuth callback' })
  async microsoftCallback(
    @Req() request: Request & OAuthFailureRequest & { user?: MicrosoftProfile },
    @Res() response: Response,
  ): Promise<void> {
    const frontendUrl = this.configService.get<string>('FRONTEND_URL');

    if (request.authError || !request.user) {
      this.logger.warn(
        `Microsoft sign-in failed: ${describeOAuthError(request.authError, 'Microsoft')}`,
      );
      response.redirect(
        `${frontendUrl}/auth/callback` +
          `?error=${encodeURIComponent(describeOAuthError(request.authError, 'Microsoft'))}`,
      );
      return;
    }

    try {
      const authResponse = await this.authService.microsoftLogin(
        request.user,
        getRequestInfo(request),
      );

      response.redirect(
        `${frontendUrl}/auth/callback` +
          `?token=${encodeURIComponent(authResponse.accessToken)}` +
          `&expiresIn=${encodeURIComponent(authResponse.expiresIn)}` +
          `&refreshToken=${encodeURIComponent(authResponse.refreshToken)}` +
          `&refreshExpiresIn=${encodeURIComponent(authResponse.refreshExpiresIn)}`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Microsoft sign-in failed.';
      this.logger.warn(`Microsoft sign-in rejected: ${message}`);
      response.redirect(
        `${frontendUrl}/auth/callback?error=${encodeURIComponent(message)}`,
      );
    }
  }

  @Get('google/callback')
  @SkipResponseTransform()
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({ summary: 'Handle the Google OAuth callback' })
  async googleCallback(
    @Req() request: Request & OAuthFailureRequest & { user?: GoogleProfile },
    @Res() response: Response,
  ): Promise<void> {
    const frontendUrl = this.configService.get<string>('FRONTEND_URL');

    // The guard records OAuth failures instead of throwing, so the browser is
    // always sent back to the UI with a readable reason rather than a raw 500.
    if (request.authError || !request.user) {
      this.logger.warn(
        `Google sign-in failed: ${describeOAuthError(request.authError)}`,
      );
      response.redirect(
        `${frontendUrl}/auth/callback` +
          `?error=${encodeURIComponent(describeOAuthError(request.authError))}`,
      );
      return;
    }

    try {
      const authResponse = await this.authService.googleLogin(
        request.user,
        getRequestInfo(request),
      );

      // NOTE: the token travels in the query string for this first integration.
      // A production setup should prefer an HttpOnly cookie or a one-time code
      // exchanged by the frontend instead.
      response.redirect(
        `${frontendUrl}/auth/callback` +
          `?token=${encodeURIComponent(authResponse.accessToken)}` +
          `&expiresIn=${encodeURIComponent(authResponse.expiresIn)}` +
          `&refreshToken=${encodeURIComponent(authResponse.refreshToken)}` +
          `&refreshExpiresIn=${encodeURIComponent(authResponse.refreshExpiresIn)}`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Google sign-in failed.';
      this.logger.warn(`Google sign-in rejected: ${message}`);
      response.redirect(
        `${frontendUrl}/auth/callback?error=${encodeURIComponent(message)}`,
      );
    }
  }
}
