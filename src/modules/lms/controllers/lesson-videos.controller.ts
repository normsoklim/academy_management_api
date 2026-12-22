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

import { LessonVideosService } from '../services/lesson-videos.service.js';
import { VideoPlaybackService } from '../services/video-playback.service.js';
import { UploadLessonVideoDto } from '../dto/videos/upload-lesson-video.dto.js';
import { UpdateLessonVideoDto } from '../dto/videos/update-lesson-video.dto.js';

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

@ApiTags('Lesson Videos')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LessonVideosController {
  constructor(
    private readonly lessonVideosService: LessonVideosService,
    private readonly videoPlaybackService: VideoPlaybackService,
  ) {}

  @Post('lessons/:lessonId/videos/upload-url')
  @RequirePermissions('lms.video.create')
  @ResponseMessage('Video upload URL generated successfully.')
  async createUploadUrl(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: UploadLessonVideoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.createUploadUrl(
      lessonId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('lesson-videos/:id/complete-upload')
  @RequirePermissions('lms.video.update')
  @ResponseMessage('Video upload completed successfully.')
  async completeUpload(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.completeUpload(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('lessons/:lessonId/videos')
  @RequirePermissions('lms.video.read')
  @ResponseMessage('Lesson videos retrieved successfully.')
  async findAll(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.findAll(
      lessonId,
      request.user.id,
    );
  }

  @Get('lesson-videos/:id')
  @RequirePermissions('lms.video.read')
  @ResponseMessage('Lesson video retrieved successfully.')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.findOne(id, request.user.id);
  }

  @Patch('lesson-videos/:id')
  @RequirePermissions('lms.video.update')
  @ResponseMessage('Lesson video updated successfully.')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLessonVideoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('lesson-videos/:id/playback')
  @RequirePermissions('lms.video.playback')
  @ResponseMessage('Video playback URL generated.')
  async playback(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.videoPlaybackService.getPlaybackUrl(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lesson-videos/:id/archive')
  @RequirePermissions('lms.video.archive')
  @ResponseMessage('Lesson video archived successfully.')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.archive(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('lesson-videos/:id/delete')
  @RequirePermissions('lms.video.delete')
  @ResponseMessage('Lesson video deleted successfully.')
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.lessonVideosService.delete(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
