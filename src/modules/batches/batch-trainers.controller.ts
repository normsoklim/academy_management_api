import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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

import { BatchTrainersService } from './batch-trainers.service.js';
import { AssignBatchTrainerDto } from './dto/assign-batch-trainer.dto.js';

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

@ApiTags('Batch Trainers')
@ApiBearerAuth()
@Controller('batches/:id')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BatchTrainersController {
  constructor(private readonly batchTrainersService: BatchTrainersService) {}

  @Post('trainers')
  @RequirePermissions('batches.assign_trainers')
  @ResponseMessage('Trainer assigned to batch successfully.')
  @ApiOperation({ summary: 'Assign a trainer to a batch' })
  @ApiResponse({ status: 201, description: 'Trainer assigned successfully' })
  @ApiResponse({ status: 404, description: 'Batch or trainer not found' })
  @ApiResponse({ status: 409, description: 'Trainer already assigned' })
  assign(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Body() dto: AssignBatchTrainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchTrainersService.assign(
      batchId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('trainers')
  @RequirePermissions('batches.read')
  @ResponseMessage('Batch trainers retrieved successfully.')
  @ApiOperation({ summary: 'List the trainers assigned to a batch' })
  @ApiResponse({ status: 200, description: 'List of trainers' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  list(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchTrainersService.list(batchId, request.user.id);
  }

  @Delete('trainers/:trainerId')
  @RequirePermissions('batches.assign_trainers')
  @ResponseMessage('Trainer removed from batch successfully.')
  @ApiOperation({ summary: 'Remove a trainer from a batch' })
  @ApiResponse({ status: 200, description: 'Trainer removed successfully' })
  @ApiResponse({ status: 404, description: 'Assignment not found' })
  remove(
    @Param('id', ParseUUIDPipe) batchId: string,
    @Param('trainerId', ParseUUIDPipe) trainerId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.batchTrainersService.remove(
      batchId,
      trainerId,
      request.user.id,
      getRequestInfo(request),
    );
  }
}