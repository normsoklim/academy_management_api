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

import { AbaPaywayGatewayService } from './providers/aba-payway.gateway.service.js';
import { InitiatePaywayDto } from './dto/initiate-payway.dto.js';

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
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PaywayController {
  constructor(
    private readonly gateway: AbaPaywayGatewayService,
  ) {}

  @Post('initiate')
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
}
