import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { SkipResponseTransform } from '../../common/decorators/skip-response-transform.decorator.js';

import { ReceiptsService } from './receipts.service.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Receipts')
@ApiBearerAuth()
@Controller('receipts')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  @Get('payment/:paymentId')
  @RequirePermissions('receipts.read')
  @ResponseMessage('Receipt retrieved successfully.')
  @ApiOperation({ summary: 'Find the receipt for a successful payment' })
  @ApiResponse({ status: 200, description: 'Receipt found' })
  @ApiResponse({ status: 404, description: 'Receipt not found' })
  findByPayment(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.receiptsService.findByPayment(
      paymentId,
      request.user.id,
    );
  }

  @Get(':id/pdf')
  @RequirePermissions('receipts.read')
  @SkipResponseTransform()
  @ApiOperation({ summary: 'Download a receipt PDF from private storage' })
  @ApiResponse({ status: 200, description: 'Receipt PDF' })
  @ApiResponse({ status: 404, description: 'Receipt not found' })
  async getPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const { buffer, filename } = await this.receiptsService.getPdf(
      id,
      request.user.id,
    );

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    response.setHeader('Content-Length', String(buffer.length));
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(buffer);
  }

  @Get(':id')
  @RequirePermissions('receipts.read')
  @ResponseMessage('Receipt retrieved successfully.')
  @ApiOperation({ summary: 'Get a receipt by ID' })
  @ApiResponse({ status: 200, description: 'Receipt found' })
  @ApiResponse({ status: 404, description: 'Receipt not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.receiptsService.findOne(id, request.user.id);
  }
}
