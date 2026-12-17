import {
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
import type { Request } from 'express';

import { PaymentsService } from './payments.service.js';
import { CreatePaymentDto } from './dto/create-payment.dto.js';
import { QueryPaymentDto } from './dto/query-payment.dto.js';
import { VerifyPaymentDto } from './dto/verify-payment.dto.js';
import { RejectPaymentDto } from './dto/reject-payment.dto.js';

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

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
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
}
