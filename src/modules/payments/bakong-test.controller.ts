import {
  Body,
  Controller,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { BakongTestService } from './bakong-test.service.js';
import { BakongQrService } from './bakong-qr.service.js';
import { SimulateBakongWebhookDto } from './bakong-test.dto.js';
import { GenerateBakongQrDto } from './dto/generate-bakong-qr.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

/**
 * Test-only Bakong webhook simulation endpoint.
 *
 * This is NOT part of the production payment flow. It exists so the UI (and
 * manual QA) can exercise the real Bakong webhook pipeline — HMAC signature
 * verification, event parsing, transaction lookup, and the confirm/fail state
 * transition — without a live Bakong account. The endpoint is hard-disabled
 * when `NODE_ENV=production` and requires the `payments.read` and
 * `payments.verify` permissions.
 */
@ApiTags('Payments (test)')
@ApiBearerAuth()
@Controller('payments/bakong')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BakongTestController {
  constructor(
    private readonly bakongTestService: BakongTestService,
    private readonly bakongQrService: BakongQrService,
  ) {}

  @Post('simulate-webhook')
  @RequirePermissions('payments.read', 'payments.verify')
  @ResponseMessage('Bakong webhook simulated successfully.')
  @ApiOperation({
    summary: 'Test-only: simulate a signed Bakong webhook for a payment.',
    description:
      'Signs a provider-shaped payload with BAKONG_WEBHOOK_SECRET and feeds it through the real webhook pipeline. Disabled in production.',
  })
  @ApiResponse({ status: 200, description: 'Webhook simulated and payment updated.' })
  @ApiResponse({ status: 400, description: 'Invalid payment, event type, or Bakong not configured.' })
  @ApiResponse({ status: 403, description: 'Disabled in production or insufficient permissions.' })
  @ApiResponse({ status: 404, description: 'Payment not found.' })
  simulateWebhook(
    @Body() dto: SimulateBakongWebhookDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.bakongTestService.simulate(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('qr')
  @RequirePermissions('payments.read')
  @ResponseMessage('KHQR code generated successfully.')
  @ApiOperation({
    summary: 'Test-only: generate a KHQR code for a pending Bakong payment.',
    description:
      'Builds a KHQR-style payload for the payment and renders it as a QR image (data URL). Disabled in production.',
  })
  @ApiResponse({ status: 200, description: 'KHQR code generated' })
  @ApiResponse({ status: 400, description: 'Payment is not a pending Bakong payment.' })
  @ApiResponse({ status: 403, description: 'Disabled in production.' })
  @ApiResponse({ status: 404, description: 'Payment not found.' })
  generateQr(
    @Body() dto: GenerateBakongQrDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.bakongQrService.generate(
      dto.paymentId,
      request.user.id,
      getRequestInfo(request),
    );
  }
}