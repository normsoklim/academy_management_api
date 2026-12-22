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
  ForbiddenException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { LearningProgressService } from '../services/learning-progress.service.js';
import { VideoHeartbeatDto } from '../dto/progress/video-heartbeat.dto.js';
import { Student } from '../../students/entities/student.entity.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Learning Progress')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LearningProgressController {
  constructor(
    private readonly progressService: LearningProgressService,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  private async resolveStudentId(
    request: AuthenticatedRequest,
  ): Promise<string> {
    const student = await this.studentRepository.findOne({
      where: { user: { id: request.user.id } },
    });

    if (!student) {
      throw new ForbiddenException('Student profile not found.');
    }

    return student.id;
  }

  @Post('lessons/:lessonId/progress/start')
  @RequirePermissions('lms.progress.start')
  @ResponseMessage('Lesson started successfully.')
  async startLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.startLesson(lessonId, studentId);
  }

  @Get('lessons/:lessonId/progress')
  @RequirePermissions('lms.progress.read')
  @ResponseMessage('Lesson progress retrieved successfully.')
  async getStudentLessonProgress(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.getStudentLessonProgress(
      lessonId,
      studentId,
    );
  }

  @Patch('lessons/:lessonId/progress/complete')
  @RequirePermissions('lms.progress.complete')
  @ResponseMessage('Lesson completed successfully.')
  async completeTextLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.completeTextLesson(lessonId, studentId);
  }

  @Post('lesson-videos/:videoId/progress/heartbeat')
  @RequirePermissions('lms.progress.video.update')
  @ResponseMessage('Video progress updated successfully.')
  async updateVideoProgress(
    @Param('videoId', ParseUUIDPipe) videoId: string,
    @Body() dto: VideoHeartbeatDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.updateVideoProgress(
      videoId,
      studentId,
      dto,
    );
  }

  @Get('lms-progress/my-progress/modules/:moduleId')
  @RequirePermissions('lms.progress.read')
  @ResponseMessage('Module progress retrieved successfully.')
  async getModuleProgress(
    @Param('moduleId', ParseUUIDPipe) moduleId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.getModuleProgress(
      moduleId,
      studentId,
    );
  }

  @Get('lms-progress/my-progress/courses/:courseId')
  @RequirePermissions('lms.progress.read')
  @ResponseMessage('Course progress retrieved successfully.')
  async getCourseProgress(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.getCourseProgress(
      courseId,
      studentId,
    );
  }

  @Get('lms-progress/my-progress')
  @RequirePermissions('lms.progress.read')
  @ResponseMessage('Student progress overview retrieved successfully.')
  async getStudentProgressOverview(
    @Req() request: AuthenticatedRequest,
  ) {
    const studentId = await this.resolveStudentId(request);

    return this.progressService.getStudentProgressOverview(studentId);
  }

  @Get('lms-progress/students/:studentId')
  @RequirePermissions('lms.progress.report')
  @ResponseMessage('Student progress report retrieved successfully.')
  async getStudentProgressReport(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const targetStudent = await this.studentRepository.findOne({
      where: { id: studentId },
    });

    if (!targetStudent) {
      throw new ForbiddenException('Student not found.');
    }

    const requestingStudent = await this.studentRepository.findOne({
      where: { user: { id: request.user.id } },
    });

    if (
      requestingStudent &&
      requestingStudent.id !== studentId &&
      request.user.id !== targetStudent.userId
    ) {
      throw new ForbiddenException(
        'You can only view your own progress.',
      );
    }

    return this.progressService.getStudentProgressOverview(
      targetStudent.userId ?? '',
    );
  }
}
