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

import { StudentsService } from './students.service.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { QueryStudentDto } from './dto/query-student.dto.js';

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

@ApiTags('Students')
@ApiBearerAuth()
@Controller('students')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Post()
  @RequirePermissions('students.create')
  @ResponseMessage('Student created successfully.')
  @ApiOperation({ summary: 'Register a new student' })
  @ApiResponse({ status: 201, description: 'Student created successfully' })
  @ApiResponse({ status: 404, description: 'Linked user not found' })
  @ApiResponse({ status: 409, description: 'User already linked' })
  create(
    @Body() dto: CreateStudentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('students.read')
  @ResponseMessage('Students retrieved successfully.')
  @ApiOperation({ summary: 'List students with pagination, search, and filters' })
  @ApiResponse({ status: 200, description: 'List of students' })
  findAll(
    @Query() query: QueryStudentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.findAll(query, request.user.id);
  }

  @Get(':id')
  @RequirePermissions('students.read')
  @ResponseMessage('Student retrieved successfully.')
  @ApiOperation({ summary: 'Get a student by ID' })
  @ApiResponse({ status: 200, description: 'Student found' })
  @ApiResponse({ status: 404, description: 'Student not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.findOne(id, request.user.id);
  }

  @Patch(':id')
  @RequirePermissions('students.update')
  @ResponseMessage('Student updated successfully.')
  @ApiOperation({ summary: 'Update a student profile' })
  @ApiResponse({ status: 200, description: 'Student updated successfully' })
  @ApiResponse({ status: 404, description: 'Student not found' })
  @ApiResponse({ status: 409, description: 'User already linked' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStudentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/deactivate')
  @RequirePermissions('students.update')
  @ResponseMessage('Student deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate a student' })
  @ApiResponse({ status: 200, description: 'Student deactivated successfully' })
  @ApiResponse({ status: 404, description: 'Student not found' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('students.delete')
  @ResponseMessage('Student deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete a student' })
  @ApiResponse({ status: 200, description: 'Student deleted successfully' })
  @ApiResponse({ status: 404, description: 'Student not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/restore')
  @RequirePermissions('students.update')
  @ResponseMessage('Student restored successfully.')
  @ApiOperation({ summary: 'Restore a soft-deleted student' })
  @ApiResponse({ status: 200, description: 'Student restored successfully' })
  @ApiResponse({ status: 400, description: 'Student is not deleted' })
  @ApiResponse({ status: 404, description: 'Student not found' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentsService.restore(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
