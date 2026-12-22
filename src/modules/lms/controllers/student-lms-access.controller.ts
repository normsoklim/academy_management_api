import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { StudentLmsAccessService } from '../services/student-lms-access.service.js';
import { LmsAccessValidationService } from '../services/lms-access-validation.service.js';
import { GrantStudentLmsAccessDto } from '../dto/grant-student-lms-access.dto.js';
import { SuspendStudentLmsAccessDto } from '../dto/suspend-student-lms-access.dto.js';
import { RevokeStudentLmsAccessDto } from '../dto/revoke-student-lms-access.dto.js';
import { RestoreStudentLmsAccessDto } from '../dto/restore-student-lms-access.dto.js';
import { ExtendStudentLmsAccessDto } from '../dto/extend-student-lms-access.dto.js';
import { Student } from '../../students/entities/student.entity.js';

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

@ApiTags('Student LMS Access')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StudentLmsAccessController {
  constructor(
    private readonly accessService: StudentLmsAccessService,
    private readonly accessValidationService: LmsAccessValidationService,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  @Post('lms-access/grant')
  @RequirePermissions('lms.access.grant')
  @ResponseMessage('Student LMS access granted successfully.')
  async grantAccess(
    @Body() dto: GrantStudentLmsAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.grantAccess(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('lms-access')
  @RequirePermissions('lms.access.read')
  @ResponseMessage('LMS access records retrieved successfully.')
  async findAll(@Req() request: AuthenticatedRequest) {
    return this.accessService.findAll(request.user.id);
  }

  @Get('lms-access/:id')
  @RequirePermissions('lms.access.read')
  @ResponseMessage('LMS access record retrieved successfully.')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.findOne(id, request.user.id);
  }

  @Get('lms-access/my-access')
  @RequirePermissions('lms.access.read')
  @ResponseMessage('Student LMS access records retrieved successfully.')
  async myAccess(@Req() request: AuthenticatedRequest) {
    return this.accessService.myAccess(request.user.id);
  }

  @Patch('lms-access/:id/suspend')
  @RequirePermissions('lms.access.suspend')
  @ResponseMessage('Student LMS access suspended successfully.')
  async suspendAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendStudentLmsAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.suspendAccess(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lms-access/:id/restore')
  @RequirePermissions('lms.access.restore')
  @ResponseMessage('Student LMS access restored successfully.')
  async restoreAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestoreStudentLmsAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.restoreAccess(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lms-access/:id/revoke')
  @RequirePermissions('lms.access.revoke')
  @ResponseMessage('Student LMS access revoked successfully.')
  async revokeAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeStudentLmsAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.revokeAccess(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('lms-access/:id/extend')
  @RequirePermissions('lms.access.extend')
  @ResponseMessage('Student LMS access extended successfully.')
  async extendAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendStudentLmsAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.accessService.extendAccess(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('lessons/:lessonId/access/validate')
  @RequirePermissions('lms.access.read')
  @ResponseMessage('Lesson access validated successfully.')
  async validateLessonAccess(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const student = await this.studentRepository.findOne({
      where: { user: { id: request.user.id } },
    });

    if (!student) {
      throw new NotFoundException('Student profile not found.');
    }

    await this.accessValidationService.validateStudentLessonAccess(
      student.id,
      lessonId,
    );

    return {
      message: 'Lesson access validated successfully.',
    };
  }
}
