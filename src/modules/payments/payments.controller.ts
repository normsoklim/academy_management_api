import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { createHmac } from 'node:crypto';

import { PaymentsService } from './payments.service.js';
import { BakongQrService } from './bakong-qr.service.js';
import { PaymentWebhookService } from './webhooks/payment-webhook.service.js';
import { CreatePaymentDto } from './dto/create-payment.dto.js';
import { QueryPaymentDto } from './dto/query-payment.dto.js';
import { VerifyPaymentDto } from './dto/verify-payment.dto.js';
import { RejectPaymentDto } from './dto/reject-payment.dto.js';
import { GenerateBakongQrDto } from './dto/generate-bakong-qr.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';
import { PaymentStatus } from './enums/payment-status.enum.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly bakongQrService: BakongQrService,
    private readonly webhookService: PaymentWebhookService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  @RequirePermissions('payments.create')
  @ResponseMessage('Payment recorded successfully.')
  @ApiOperation({ summary: 'Record a payment against an enrollment' })
  @ApiResponse({ status: 201, description: 'Payment recorded successfully' })
  @ApiResponse({ status: 400, description: 'Invalid amount, enrollment, or overpayment' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 409, description: 'Duplicate idempotency key or transaction reference' })
  create(
    @Body() dto: CreatePaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('payments.read')
  @ResponseMessage('Payments retrieved successfully.')
  @ApiOperation({ summary: 'List payments with pagination, search, and filters' })
  @ApiResponse({ status: 200, description: 'List of payments' })
  findAll(
    @Query() query: QueryPaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.findAll(
      query,
      request.user.id,
    );
  }

  @Get('balance/:enrollmentId')
  @RequirePermissions('payments.read')
  @ResponseMessage('Enrollment balance calculated successfully.')
  @ApiOperation({ summary: 'Calculate the outstanding balance for an enrollment from transactions' })
  @ApiResponse({ status: 200, description: 'Balance summary' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  getBalance(
    @Param('enrollmentId', ParseUUIDPipe) enrollmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.getBalance(
      enrollmentId,
      request.user.id,
    );
  }

  @Get(':id')
  @RequirePermissions('payments.read')
  @ResponseMessage('Payment retrieved successfully.')
  @ApiOperation({ summary: 'Get a payment by ID with history and refunds' })
  @ApiResponse({ status: 200, description: 'Payment found' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.findOne(
      id,
      request.user.id,
    );
  }

  @Patch(':id/verify')
  @RequirePermissions('payments.verify')
  @ResponseMessage('Payment verified successfully.')
  @ApiOperation({ summary: 'Verify a pending or processing payment and issue a receipt' })
  @ApiResponse({ status: 200, description: 'Payment verified successfully' })
  @ApiResponse({ status: 400, description: 'Payment is not pending or processing' })
  @ApiResponse({ status: 403, description: 'Caller cannot verify their own payment' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  @ApiResponse({ status: 409, description: 'Enrollment balance requires reconciliation' })
  verify(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyPaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.verify(
      id,
      request.user.id,
      dto.reason,
      getRequestInfo(request),
    );
  }

  @Patch(':id/reject')
  @RequirePermissions('payments.verify')
  @ResponseMessage('Payment rejected successfully.')
  @ApiOperation({ summary: 'Reject a pending or processing payment' })
  @ApiResponse({ status: 200, description: 'Payment rejected successfully' })
  @ApiResponse({ status: 400, description: 'Payment is not pending or processing' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectPaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentsService.reject(
      id,
      request.user.id,
      dto.reason,
      getRequestInfo(request),
    );
  }

  @Post('bakong/qr')
  @RequirePermissions('payments.create')
  @ResponseMessage('Bakong KHQR generated successfully.')
  @ApiOperation({ summary: 'Generate a Bakong KHQR code for a pending Bakong payment' })
  @ApiResponse({ status: 201, description: 'KHQR generated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid payment or payment not eligible for QR generation' })
  @ApiResponse({ status: 403, description: 'Bakong QR generation is disabled in production' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  generateBakongQr(
    @Body() dto: GenerateBakongQrDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.bakongQrService.generate(
      dto.paymentId,
      request.user.id,
      getRequestInfo(request),
    );
  }

  /**
   * Simulates a Bakong webhook callback for development/testing.
   *
   * Builds a Bakong-shaped webhook payload, signs it with HMAC-SHA256 using
   * BAKONG_WEBHOOK_SECRET, and routes it through the same webhook pipeline
   * that production Bakong callbacks use. This lets you verify a payment
   * without waiting for a real Bakong callback.
   *
   * Requires BAKONG_WEBHOOK_SECRET to be set in .env.
   */
  @Post('bakong/simulate-webhook')
  @RequirePermissions('payments.create')
  @ResponseMessage('Bakong webhook simulated successfully.')
  @ApiOperation({ summary: 'Simulate a Bakong webhook callback (dev/test only)' })
  @ApiResponse({ status: 200, description: 'Webhook simulated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid payment or webhook secret not configured' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  async simulateBakongWebhook(
    @Body() body: { paymentId: string; eventType?: string },
    @Req() request: AuthenticatedRequest,
  ) {
    const payment = await this.paymentsService.findOne(
      body.paymentId,
      request.user.id,
    );

    if (!payment.transactionReference) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} has no transaction reference; cannot simulate webhook.`,
      );
    }

    const secret =
      this.configService.get<string>('BAKONG_WEBHOOK_SECRET') ??
      this.configService.get<string>('PAYMENT_WEBHOOK_SECRET');

    if (!secret) {
      throw new BadRequestException(
        'BAKONG_WEBHOOK_SECRET (or PAYMENT_WEBHOOK_SECRET) is not configured.',
      );
    }

    const eventType = body.eventType ?? 'payment.succeeded';

    const payload = {
      provider: 'bakong',
      providerEventId: `sim-${Date.now()}`,
      eventType,
      transactionReference: payment.transactionReference,
      amount: payment.amount,
      currency: payment.currency,
      occurredAt: new Date().toISOString(),
    };

    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');

    return this.webhookService.processWebhook(
      'bakong',
      rawBody,
      signature,
      payload,
    );
  }

  /**
   * Returns the current status of a payment for frontend polling.
   *
   * The frontend should poll this endpoint while displaying the QR code and
   * stop polling when the status becomes PAID, FAILED, EXPIRED, or CANCELLED.
   * The backend is the only source of truth; the frontend never verifies
   * payments directly with Bakong.
   */
  @Get(':id/status')
  @RequirePermissions('payments.read')
  @ResponseMessage('Payment status retrieved successfully.')
  @ApiOperation({ summary: 'Get payment status for frontend polling' })
  @ApiResponse({ status: 200, description: 'Payment status' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  async getPaymentStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const payment = await this.paymentsService.findOne(id, request.user.id);

    return {
      success: true,
      data: {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        paidAt: payment.paidAt ?? null,
        provider: payment.provider,
      },
    };
  }

  /**
   * Checks a Bakong payment status by MD5 using Bakong's
   * check_transaction_by_md5 API. This enables automatic real-time
   * verification without waiting for a webhook callback.
   *
   * Requires BAKONG_WEBHOOK_SECRET or BAKONG_API_KEY to be configured.
   */
  @Get('bakong/:paymentId/check-status')
  @RequirePermissions('payments.read')
  @ResponseMessage('Bakong payment status checked.')
  @ApiOperation({ summary: 'Check Bakong payment status by MD5 (auto-verification)' })
  @ApiResponse({ status: 200, description: 'Payment status checked successfully' })
  @ApiResponse({ status: 400, description: 'Payment not eligible for MD5 check or API not configured' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  async checkBakongStatus(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const payment = await this.paymentsService.findOne(
      paymentId,
      request.user.id,
    );

    if (payment.provider !== PaymentProvider.BAKONG) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} is not a Bakong payment.`,
      );
    }

    if (!payment.bakongMd5) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} has no Bakong MD5; generate a QR first.`,
      );
    }

    if (payment.status === PaymentStatus.SUCCEEDED) {
      return {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        status: payment.status,
        message: 'Payment already succeeded.',
      };
    }

    const result = await this.bakongQrService.checkTransactionByMd5(
      payment.bakongMd5,
    );

    // If Bakong reports success, confirm the payment via the webhook pipeline.
    if (result.status === 'success' && payment.transactionReference) {
      const confirmed = await this.paymentsService.confirmProviderPayment(
        payment.id,
        PaymentProvider.BAKONG,
        result.transactionId ?? payment.transactionReference,
        payment.transactionReference,
        result.amount ?? payment.amount,
        result.currency ?? payment.currency,
      );

      return {
        paymentId: confirmed.id,
        paymentNumber: confirmed.paymentNumber,
        status: confirmed.status,
        md5Check: result,
        message: 'Payment confirmed via Bakong MD5 check.',
      };
    }

    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      status: payment.status,
      md5Check: result,
      message: `Bakong MD5 check returned status: ${result.status}.`,
    };
  }
}
