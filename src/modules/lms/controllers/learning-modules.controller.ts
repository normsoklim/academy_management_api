import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { LearningModulesService } from '../services/learning-modules.service.js';
import { CreateLearningModuleDto } from '../dto/learning-modules/create-learning-module.dto.js';
import { UpdateLearningModuleDto } from '../dto/learning-modules/update-learning-module.dto.js';
import { ReorderLearningModulesDto } from '../dto/learning-modules/reorder-learning-modules.dto.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Learning Modules')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LearningModulesController {
  constructor(
    private readonly learningModulesService: LearningModulesService,
  ) {}

  @Post('courses/:courseId/learning-modules')
  @RequirePermissions('lms.module.create')
  @ResponseMessage('Learning module created successfully.')
  async create(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateLearningModuleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.create(
      courseId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('courses/:courseId/learning-modules')
  @RequirePermissions('lms.module.read')
  @ResponseMessage('Learning modules retrieved successfully.')
  async findAll(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.findAll(courseId, request.user.id);
  }

  @Get('learning-modules/:id')
  @RequirePermissions('lms.module.read')
  @ResponseMessage('Learning module retrieved successfully.')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.findOne(id, request.user.id);
  }

  @Patch('learning-modules/:id')
  @RequirePermissions('lms.module.update')
  @ResponseMessage('Learning module updated successfully.')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLearningModuleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('courses/:courseId/learning-modules/reorder')
  @RequirePermissions('lms.module.reorder')
  @ResponseMessage('Learning modules reordered successfully.')
  async reorder(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: ReorderLearningModulesDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.reorder(
      courseId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('learning-modules/:id/publish')
  @RequirePermissions('lms.module.publish')
  @ResponseMessage('Learning module published successfully.')
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.publish(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('learning-modules/:id/archive')
  @RequirePermissions('lms.module.archive')
  @ResponseMessage('Learning module archived successfully.')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.learningModulesService.archive(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
