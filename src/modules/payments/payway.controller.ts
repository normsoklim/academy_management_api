import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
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

import { AbaPaywayGatewayService } from './providers/aba-payway.gateway.service.js';
import { PaywayVerificationService } from './providers/payway-verification.service.js';
import { PaywayCallbackService } from './providers/payway-callback.service.js';
import { InitiatePaywayDto } from './dto/initiate-payway.dto.js';
import { PaywayCallbackDto } from './dto/payway-callback.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { PaymentsService } from './payments.service.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';


interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

/**
 * Starts an ABA PayWay checkout for an enrollment.
 *
 * Flow:
 *   1. Create a PENDING payment (reserves part of the outstanding balance).
 *   2. Ask PayWay for a checkout URL and transaction reference.
 *   3. Attach the provider reference to the payment.
 *
 * The payment is only SUCCEEDED once PayWay's signed callback confirms it
 * (see PaywayCallbackController). A browser returning to the success URL is
 * never treated as proof of payment.
 */
@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments/payway')
export class PaywayController {
  constructor(
    private readonly gateway: AbaPaywayGatewayService,
    private readonly verificationService: PaywayVerificationService,
    private readonly paymentsService: PaymentsService,
    private readonly callbackService: PaywayCallbackService,
  ) {}

  @Post('initiate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payments.create')
  @ResponseMessage('PayWay checkout initiated successfully.')
  @ApiOperation({ summary: 'Start an ABA PayWay checkout for an enrollment.' })
  @ApiResponse({ status: 201, description: 'Checkout URL and pending payment returned.' })
  @ApiResponse({ status: 400, description: 'Invalid enrollment, amount, or PayWay unavailable.' })
  @ApiResponse({ status: 404, description: 'Enrollment not found.' })
  initiate(
    @Body() dto: InitiatePaywayDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.gateway.initiate(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  /**
   * PayWay calls this endpoint server-to-server, so it is intentionally
   * unauthenticated. Trust is established by verifying the HMAC SHA-512 hash
   * (when supplied) and by re-checking the transaction with PayWay's Check
   * Transaction API before any state change.
   */
  @Post('callback')
  @HttpCode(200)
  @ApiOperation({ summary: 'Receive ABA PayWay payment callback.' })
  @ApiResponse({ status: 200, description: 'Callback processed successfully.' })
  @ApiResponse({ status: 400, description: 'Invalid callback data.' })
  @ApiResponse({ status: 401, description: 'Invalid callback signature.' })
  @ApiResponse({ status: 404, description: 'Payment not found.' })
  callback(@Body() dto: PaywayCallbackDto) {
    return this.callbackService.handleCallback(dto);
  }

  @Get(':id/status')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payments.read')
  @ApiOperation({ summary: 'Get payment status.' })
  @ApiResponse({ status: 200, description: 'Payment status returned.' })
  @ApiResponse({ status: 404, description: 'Payment not found.' })
  async getStatus(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const payment = await this.paymentsService.findOne(id, request.user.id);

    if (!payment) {
      return { status: 'not_found' };
    }

    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method,
      provider: payment.provider,
      transactionReference: payment.transactionReference,
      verifiedAt: payment.verifiedAt,
    };
  }

  @Post(':id/verify')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('payments.verify')
  @ResponseMessage('Payment verification initiated.')
  @ApiOperation({ summary: 'Verify payment transaction with PayWay.' })
  @ApiResponse({ status: 200, description: 'Verification completed.' })
  @ApiResponse({ status: 404, description: 'Payment not found.' })
  async verifyPayment(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const payment = await this.paymentsService.findOne(id, request.user.id);

    if (!payment) {
      return { status: 'not_found' };
    }

    if (!payment.transactionReference) {
      return { status: 'no_transaction_reference' };
    }

    try {
      const verification = await this.verificationService.verifyTransaction(
        payment.transactionReference,
      );

      if (this.verificationService.isTransactionSuccessful(verification)) {
        const confirmed = await this.paymentsService.confirmProviderPayment(
          payment.id,
          'aba_payway',
          verification.tran_id ?? payment.transactionReference,
          payment.transactionReference,
          verification.amount ?? payment.amount,
          verification.currency ?? payment.currency,
        );

        return {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          outcome: 'confirmed',
          status: confirmed.status,
          receiptNumber: confirmed.receiptNumber,
          verification,
        };
      }

      // A pending transaction is not a failure: leave the payment PENDING so
      // a later callback or verification can still confirm it.
      if (this.verificationService.isTransactionPending(verification)) {
        return {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          outcome: 'pending',
          status: payment.status,
          verification,
        };
      }

      const failed = await this.paymentsService.failProviderPayment(
        payment.id,
        'aba_payway',
        verification.tran_id ?? payment.transactionReference,
        payment.transactionReference,
        verification.amount ?? payment.amount,
        verification.currency ?? payment.currency,
      );

      return {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        outcome: 'failed',
        status: failed.status,
        verification,
      };
    } catch (error) {
      return {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        error: error instanceof Error ? error.message : 'unknown error',
      };
    }
  }
}
