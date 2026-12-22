import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  ForbiddenException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { LearningReportsService } from '../services/learning-reports.service.js';
import { StudentProgressReportDto } from '../dto/reports/student-progress-report.dto.js';
import { BatchProgressReportDto } from '../dto/reports/batch-progress-report.dto.js';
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

@ApiTags('Learning Reports')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LearningReportsController {
  constructor(
    private readonly reportsService: LearningReportsService,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  @Get('lms-progress/students/:studentId')
  @RequirePermissions('lms.progress.report')
  @ResponseMessage('Student progress report retrieved successfully.')
  async getStudentProgressReport(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() dto: StudentProgressReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const requestingStudent = await this.studentRepository.findOne({
      where: { user: { id: request.user.id } },
    });

    if (
      requestingStudent &&
      requestingStudent.id !== studentId &&
      request.user.id !== studentId
    ) {
      throw new ForbiddenException(
        'You can only view your own progress.',
      );
    }

    return this.reportsService.getStudentProgressReport(
      studentId,
      dto.courseId,
      dto.batchId,
    );
  }

  @Get('lms-progress/batches/:batchId')
  @RequirePermissions('lms.progress.report')
  @ResponseMessage('Batch progress report retrieved successfully.')
  async getBatchProgressReport(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Query() dto: BatchProgressReportDto,
  ) {
    return this.reportsService.getBatchProgressReport(
      batchId,
      dto.courseId,
    );
  }

  @Get('lms-progress/courses/:courseId')
  @RequirePermissions('lms.progress.report')
  @ResponseMessage('Course progress report retrieved successfully.')
  async getCourseProgressReport(
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ) {
    return this.reportsService.getCourseProgressReport(courseId);
  }

  @Post('lms-progress/students/:studentId/report')
  @RequirePermissions('lms.progress.report')
  @ResponseMessage('Student progress report generated successfully.')
  async getStudentProgressReportByBody(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: StudentProgressReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const requestingStudent = await this.studentRepository.findOne({
      where: { user: { id: request.user.id } },
    });

    if (
      requestingStudent &&
      requestingStudent.id !== studentId &&
      request.user.id !== studentId
    ) {
      throw new ForbiddenException(
        'You can only view your own progress.',
      );
    }

    return this.reportsService.getStudentProgressReport(
      studentId,
      dto.courseId,
      dto.batchId,
    );
  }
}

