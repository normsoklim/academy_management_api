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

import { EnrollmentsService } from './enrollments.service.js';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto.js';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto.js';
import { QueryEnrollmentDto } from './dto/query-enrollment.dto.js';
import { ChangeEnrollmentStatusDto } from './dto/change-enrollment-status.dto.js';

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

@ApiTags('Enrollments')
@ApiBearerAuth()
@Controller('enrollments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EnrollmentsController {
  constructor(
    private readonly enrollmentsService: EnrollmentsService,
  ) {}

  @Post()
  @RequirePermissions('enrollments.create')
  @ResponseMessage('Enrollment created successfully.')
  @ApiOperation({ summary: 'Create an enrollment for a student in a batch' })
  @ApiResponse({ status: 201, description: 'Enrollment created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid student, batch, or discount' })
  @ApiResponse({ status: 404, description: 'Student or batch not found' })
  @ApiResponse({ status: 409, description: 'Batch full or duplicate enrollment' })
  create(
    @Body() dto: CreateEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('enrollments.read')
  @ResponseMessage('Enrollments retrieved successfully.')
  @ApiOperation({ summary: 'List enrollments with pagination, search, and filters' })
  @ApiResponse({ status: 200, description: 'List of enrollments' })
  findAll(
    @Query() query: QueryEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.findAll(
      query,
      request.user.id,
    );
  }

  @Get(':id')
  @RequirePermissions('enrollments.read')
  @ResponseMessage('Enrollment retrieved successfully.')
  @ApiOperation({ summary: 'Get an enrollment by ID' })
  @ApiResponse({ status: 200, description: 'Enrollment found' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.findOne(id, request.user.id);
  }

  @Patch(':id')
  @RequirePermissions('enrollments.update')
  @ResponseMessage('Enrollment updated successfully.')
  @ApiOperation({ summary: 'Update enrollment notes' })
  @ApiResponse({ status: 200, description: 'Enrollment updated successfully' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 400, description: 'Completed or cancelled enrollment' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEnrollmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/status')
  @RequirePermissions('enrollments.change_status')
  @ResponseMessage('Enrollment status updated successfully.')
  @ApiOperation({ summary: 'Change an enrollment status within the allowed transitions' })
  @ApiResponse({ status: 200, description: 'Enrollment status updated successfully' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 400, description: 'Invalid transition or batch not ongoing' })
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeEnrollmentStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.changeStatus(
      id,
      dto.status,
      request.user.id,
      dto.reason,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('enrollments.delete')
  @ResponseMessage('Enrollment deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete a cancelled enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment deleted successfully' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 400, description: 'Enrollment is not cancelled' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.enrollmentsService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}