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

import { TrainersService } from './trainers.service.js';
import { CreateTrainerDto } from './dto/create-trainer.dto.js';
import { UpdateTrainerDto } from './dto/update-trainer.dto.js';
import { QueryTrainerDto } from './dto/query-trainer.dto.js';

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

@ApiTags('Trainers')
@ApiBearerAuth()
@Controller('trainers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TrainersController {
  constructor(private readonly trainersService: TrainersService) {}

  @Post()
  @RequirePermissions('trainers.create')
  @ResponseMessage('Trainer created successfully.')
  @ApiOperation({ summary: 'Register a new trainer' })
  @ApiResponse({ status: 201, description: 'Trainer created successfully' })
  @ApiResponse({ status: 404, description: 'Linked user not found' })
  @ApiResponse({ status: 409, description: 'User already linked' })
  create(
    @Body() dto: CreateTrainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('trainers.read')
  @ResponseMessage('Trainers retrieved successfully.')
  @ApiOperation({
    summary: 'List trainers with pagination, search, and filters',
  })
  @ApiResponse({ status: 200, description: 'List of trainers' })
  findAll(
    @Query() query: QueryTrainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.findAll(query, request.user.id);
  }

  @Get('me')
  @RequirePermissions('trainers.read')
  @ResponseMessage('Trainer profile retrieved successfully.')
  @ApiOperation({ summary: 'Get the current trainer profile' })
  @ApiResponse({ status: 200, description: 'Trainer profile found' })
  @ApiResponse({ status: 404, description: 'Trainer profile not found' })
  findMe(@Req() request: AuthenticatedRequest) {
    return this.trainersService.findMe(request.user.id);
  }

  @Get(':id')
  @RequirePermissions('trainers.read')
  @ResponseMessage('Trainer retrieved successfully.')
  @ApiOperation({ summary: 'Get a trainer by ID' })
  @ApiResponse({ status: 200, description: 'Trainer found' })
  @ApiResponse({ status: 404, description: 'Trainer not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.findOne(id, request.user.id);
  }

  @Patch('me')
  @RequirePermissions('trainers.update')
  @ResponseMessage('Trainer profile updated successfully.')
  @ApiOperation({ summary: 'Update the current trainer profile' })
  @ApiResponse({ status: 200, description: 'Trainer profile updated' })
  @ApiResponse({ status: 404, description: 'Trainer profile not found' })
  updateMe(
    @Body() dto: UpdateTrainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.updateMe(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id')
  @RequirePermissions('trainers.update')
  @ResponseMessage('Trainer updated successfully.')
  @ApiOperation({ summary: 'Update a trainer profile' })
  @ApiResponse({ status: 200, description: 'Trainer updated successfully' })
  @ApiResponse({ status: 404, description: 'Trainer not found' })
  @ApiResponse({ status: 409, description: 'User already linked' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTrainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/deactivate')
  @RequirePermissions('trainers.update')
  @ResponseMessage('Trainer deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate a trainer' })
  @ApiResponse({ status: 200, description: 'Trainer deactivated successfully' })
  @ApiResponse({ status: 404, description: 'Trainer not found' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('trainers.delete')
  @ResponseMessage('Trainer deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete a trainer' })
  @ApiResponse({ status: 200, description: 'Trainer deleted successfully' })
  @ApiResponse({ status: 404, description: 'Trainer not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/restore')
  @RequirePermissions('trainers.update')
  @ResponseMessage('Trainer restored successfully.')
  @ApiOperation({ summary: 'Restore a soft-deleted trainer' })
  @ApiResponse({ status: 200, description: 'Trainer restored successfully' })
  @ApiResponse({ status: 400, description: 'Trainer is not deleted' })
  @ApiResponse({ status: 404, description: 'Trainer not found' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trainersService.restore(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
