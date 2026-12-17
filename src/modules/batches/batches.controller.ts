import {
  Body,
  Controller,
  Delete,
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

import { BatchesService } from './batches.service.js';
import { CreateBatchDto } from './dto/create-batch.dto.js';
import { UpdateBatchDto } from './dto/update-batch.dto.js';
import { QueryBatchDto } from './dto/query-batch.dto.js';
import { ChangeBatchStatusDto } from './dto/change-batch-status.dto.js';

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

@ApiTags('Batches')
@ApiBearerAuth()
@Controller('batches')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BatchesController {
  constructor(private readonly batchesService: BatchesService) {}

  @Post()
  @RequirePermissions('batches.create')
  @ResponseMessage('Batch created successfully.')
  @ApiOperation({ summary: 'Create a batch for a published course' })
  @ApiResponse({ status: 201, description: 'Batch created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid dates or course' })
  @ApiResponse({ status: 409, description: 'Batch code conflict' })
  create(
    @Body() dto: CreateBatchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchesService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('batches.read')
  @ResponseMessage('Batches retrieved successfully.')
  @ApiOperation({
    summary: 'List batches with pagination, search, and filters',
  })
  @ApiResponse({ status: 200, description: 'List of batches' })
  findAll(@Query() query: QueryBatchDto, @Req() request: AuthenticatedRequest) {
    return this.batchesService.findAll(query, request.user.id);
  }

  @Get(':id')
  @RequirePermissions('batches.read')
  @ResponseMessage('Batch retrieved successfully.')
  @ApiOperation({ summary: 'Get a batch by ID' })
  @ApiResponse({ status: 200, description: 'Batch found' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchesService.findOne(id, request.user.id);
  }

  @Patch(':id')
  @RequirePermissions('batches.update')
  @ResponseMessage('Batch updated successfully.')
  @ApiOperation({ summary: 'Update a batch' })
  @ApiResponse({ status: 200, description: 'Batch updated successfully' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  @ApiResponse({ status: 409, description: 'Unique batch value conflict' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchesService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/status')
  @RequirePermissions('batches.change_status')
  @ResponseMessage('Batch status updated successfully.')
  @ApiOperation({ summary: 'Change a batch status with validation and audit' })
  @ApiResponse({ status: 200, description: 'Status updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeBatchStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchesService.changeStatus(
      id,
      dto.status,
      request.user.id,
      dto.reason,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('batches.delete')
  @ResponseMessage('Batch deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete a batch' })
  @ApiResponse({ status: 200, description: 'Batch deleted successfully' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  @ApiResponse({ status: 409, description: 'Batch has historical records' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchesService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}