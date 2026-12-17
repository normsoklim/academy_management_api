import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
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

import { RefundsService } from './refunds.service.js';
import { CreateRefundDto } from './dto/create-refund.dto.js';
import { ProcessRefundDto } from './dto/process-refund.dto.js';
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

@ApiTags('Refunds')
@ApiBearerAuth()
@Controller('payments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RefundsController {
  constructor(
    private readonly refundsService: RefundsService,
  ) {}

  @Post(':paymentId/refunds')
  @RequirePermissions('refunds.create')
  @ResponseMessage('Refund request created successfully.')
  @ApiOperation({ summary: 'Request a partial refund against a successful payment' })
  @ApiResponse({ status: 201, description: 'Refund request created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid amount or payment is not successful' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  @ApiResponse({ status: 409, description: 'Refund amount exceeds the remaining refundable amount' })
  create(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: CreateRefundDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refundsService.create(
      paymentId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('/refunds/:refundId/approve')
  @RequirePermissions('refunds.approve')
  @ResponseMessage('Refund approved successfully.')
  @ApiOperation({ summary: 'Approve a pending refund request' })
  @ApiResponse({ status: 200, description: 'Refund approved successfully' })
  @ApiResponse({ status: 400, description: 'Invalid refund state transition' })
  @ApiResponse({ status: 403, description: 'Caller cannot approve their own refund request' })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  approve(
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refundsService.approve(
      refundId,
      request.user.id,
      undefined,
      getRequestInfo(request),
    );
  }

  @Patch('/refunds/:refundId/reject')
  @RequirePermissions('refunds.approve')
  @ResponseMessage('Refund rejected successfully.')
  @ApiOperation({ summary: 'Reject a pending refund request' })
  @ApiResponse({ status: 200, description: 'Refund rejected successfully' })
  @ApiResponse({ status: 400, description: 'Invalid refund state transition or missing reason' })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  reject(
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body() dto: RejectPaymentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refundsService.reject(
      refundId,
      request.user.id,
      dto.reason,
      getRequestInfo(request),
    );
  }

  @Patch('/refunds/:refundId/process')
  @RequirePermissions('refunds.process')
  @ResponseMessage('Refund processing started.')
  @ApiOperation({ summary: 'Move an approved refund to processing' })
  @ApiResponse({ status: 200, description: 'Refund processing started' })
  @ApiResponse({ status: 400, description: 'Invalid refund state transition' })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  process(
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refundsService.markProcessing(
      refundId,
      request.user.id,
      undefined,
      getRequestInfo(request),
    );
  }

  @Patch('/refunds/:refundId/complete')
  @RequirePermissions('refunds.process')
  @ResponseMessage('Refund completed successfully.')
  @ApiOperation({ summary: 'Confirm a refund was actually returned and mark it succeeded' })
  @ApiResponse({ status: 200, description: 'Refund completed successfully' })
  @ApiResponse({ status: 400, description: 'Refund is not processing' })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  complete(
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body() dto: ProcessRefundDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.refundsService.complete(
      refundId,
      request.user.id,
      dto,
      getRequestInfo(request),
    );
  }
}
