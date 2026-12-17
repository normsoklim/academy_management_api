import {
  Body,
  Controller,
  Delete,
  Get,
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

import { BatchSchedulesService } from './batch-schedules.service.js';
import { CreateBatchScheduleDto } from './dto/create-batch-schedule.dto.js';
import { UpdateBatchScheduleDto } from './dto/update-batch-schedule.dto.js';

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

@ApiTags('Batch Schedules')
@ApiBearerAuth()
@Controller('batches/:id')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BatchSchedulesController {
  constructor(private readonly batchSchedulesService: BatchSchedulesService) {}

  @Post('schedules')
  @RequirePermissions('batches.manage_schedules')
  @ResponseMessage('Batch schedule created successfully.')
  @ApiOperation({ summary: 'Add a weekly class session to a batch' })
  @ApiResponse({ status: 201, description: 'Schedule created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid time range' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  create(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Body() dto: CreateBatchScheduleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchSchedulesService.create(
      batchId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('schedules')
  @RequirePermissions('batches.read')
  @ResponseMessage('Batch schedules retrieved successfully.')
  @ApiOperation({ summary: 'List the weekly sessions of a batch' })
  @ApiResponse({ status: 200, description: 'List of schedules' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  list(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchSchedulesService.list(batchId, request.user.id);
  }

  @Patch('schedules/:scheduleId')
  @RequirePermissions('batches.manage_schedules')
  @ResponseMessage('Batch schedule updated successfully.')
  @ApiOperation({ summary: 'Update a batch class session' })
  @ApiResponse({ status: 200, description: 'Schedule updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid time range' })
  @ApiResponse({ status: 404, description: 'Batch or schedule not found' })
  update(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() dto: UpdateBatchScheduleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchSchedulesService.update(
      batchId,
      scheduleId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete('schedules/:scheduleId')
  @RequirePermissions('batches.manage_schedules')
  @ResponseMessage('Batch schedule deleted successfully.')
  @ApiOperation({ summary: 'Remove a batch class session' })
  @ApiResponse({ status: 200, description: 'Schedule deleted successfully' })
  @ApiResponse({ status: 404, description: 'Batch or schedule not found' })
  remove(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchSchedulesService.remove(
      batchId,
      scheduleId,
      request.user.id,
      getRequestInfo(request),
    );
  }
}