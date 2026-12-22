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

import { LessonsService } from '../services/lessons.service.js';
import { CreateLessonDto } from '../dto/lessons/create-lesson.dto.js';
import { UpdateLessonDto } from '../dto/lessons/update-lesson.dto.js';
import { ReorderLessonsDto } from '../dto/lessons/reorder-lessons.dto.js';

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

@ApiTags('Lessons')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Post('learning-modules/:moduleId/lessons')
  @RequirePermissions('lms.lesson.create')
  @ResponseMessage('Lesson created successfully.')
  async create(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: CreateLessonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.create(
      moduleId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('learning-modules/:moduleId/lessons')
  @RequirePermissions('lms.lesson.read')
  @ResponseMessage('Lessons retrieved successfully.')
  async findAll(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.findAll(moduleId, request.user.id);
  }

  @Get('lessons/:id')
  @RequirePermissions('lms.lesson.read')
  @ResponseMessage('Lesson retrieved successfully.')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.findOne(id, request.user.id);
  }

  @Patch('lessons/:id')
  @RequirePermissions('lms.lesson.update')
  @ResponseMessage('Lesson updated successfully.')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLessonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('learning-modules/:moduleId/lessons/reorder')
  @RequirePermissions('lms.lesson.reorder')
  @ResponseMessage('Lessons reordered successfully.')
  async reorder(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Body() dto: ReorderLessonsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.reorder(
      moduleId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lessons/:id/publish')
  @RequirePermissions('lms.lesson.publish')
  @ResponseMessage('Lesson published successfully.')
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.publish(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lessons/:id/archive')
  @RequirePermissions('lms.lesson.archive')
  @ResponseMessage('Lesson archived successfully.')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonsService.archive(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
