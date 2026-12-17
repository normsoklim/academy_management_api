import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { getRequestInfo } from '../../common/request-info.js';

import { InvoicesService } from './invoices.service.js';
import { CreateInvoiceDto } from './dto/create-invoice.dto.js';
import { QueryInvoiceDto } from './dto/query-invoice.dto.js';
import { VoidInvoiceDto } from './dto/void-invoice.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Invoices')
@ApiBearerAuth()
@Controller('invoices')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Post()
  @RequirePermissions('invoices.create')
  @ResponseMessage('Invoice created successfully.')
  @ApiOperation({ summary: 'Create and issue an invoice for an enrollment' })
  @ApiResponse({ status: 201, description: 'Invoice created and issued' })
  @ApiResponse({ status: 400, description: 'Enrollment is not billable or pricing is invalid' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 409, description: 'Invoice already exists for this billing purpose' })
  create(
    @Body() dto: CreateInvoiceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoicesService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('invoices.read')
  @ResponseMessage('Invoices retrieved successfully.')
  @ApiOperation({ summary: 'List invoices with pagination, status, and date filters' })
  @ApiResponse({ status: 200, description: 'List of invoices' })
  findAll(
    @Query() query: QueryInvoiceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoicesService.findAll(query, request.user.id);
  }

  @Get(':id/pdf')
  @RequirePermissions('invoices.read')
  @SkipResponseTransform()
  @ApiOperation({ summary: 'Download an invoice PDF from private storage' })
  @ApiResponse({ status: 200, description: 'Invoice PDF' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  async getPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const { buffer, filename } = await this.invoicesService.getPdf(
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
  @RequirePermissions('invoices.read')
  @ResponseMessage('Invoice retrieved successfully.')
  @ApiOperation({ summary: 'Get an invoice with items, history, and balance' })
  @ApiResponse({ status: 200, description: 'Invoice found' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoicesService.findOne(id, request.user.id);
  }

  @Post(':id/void')
  @RequirePermissions('invoices.void')
  @ResponseMessage('Invoice voided successfully.')
  @ApiOperation({ summary: 'Void an invoice that has no active payments' })
  @ApiResponse({ status: 200, description: 'Invoice voided' })
  @ApiResponse({ status: 400, description: 'Invoice cannot be voided' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  void(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidInvoiceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invoicesService.void(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
