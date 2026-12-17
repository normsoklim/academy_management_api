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

import { CoursesService } from './courses.service.js';
import { CreateCourseDto } from './dto/create-course.dto.js';
import { UpdateCourseDto } from './dto/update-course.dto.js';
import { QueryCourseDto } from './dto/query-course.dto.js';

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

@ApiTags('Courses')
@ApiBearerAuth()
@Controller('courses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Post()
  @RequirePermissions('courses.create')
  @ResponseMessage('Course created successfully.')
  @ApiOperation({ summary: 'Create a new course' })
  @ApiResponse({ status: 201, description: 'Course created successfully' })
  @ApiResponse({ status: 404, description: 'Active category not found' })
  @ApiResponse({ status: 409, description: 'Course code or slug conflict' })
  create(
    @Body() dto: CreateCourseDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.coursesService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('courses.read')
  @ResponseMessage('Courses retrieved successfully.')
  @ApiOperation({
    summary: 'List courses with pagination, search, and filters',
  })
  @ApiResponse({ status: 200, description: 'List of courses' })
  findAll(@Query() query: QueryCourseDto) {
    return this.coursesService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('courses.read')
  @ResponseMessage('Course retrieved successfully.')
  @ApiOperation({ summary: 'Get a course by ID' })
  @ApiResponse({ status: 200, description: 'Course found' })
  @ApiResponse({ status: 404, description: 'Course not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.coursesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('courses.update')
  @ResponseMessage('Course updated successfully.')
  @ApiOperation({ summary: 'Update a course' })
  @ApiResponse({ status: 200, description: 'Course updated successfully' })
  @ApiResponse({ status: 404, description: 'Course or category not found' })
  @ApiResponse({ status: 409, description: 'Course slug conflict' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.coursesService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/publish')
  @RequirePermissions('courses.publish')
  @ResponseMessage('Course published successfully.')
  @ApiOperation({ summary: 'Publish a complete draft course' })
  @ApiResponse({ status: 200, description: 'Course published successfully' })
  @ApiResponse({
    status: 400,
    description: 'Course is incomplete or archived',
  })
  @ApiResponse({ status: 404, description: 'Course or category not found' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.coursesService.publish(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/archive')
  @RequirePermissions('courses.archive')
  @ResponseMessage('Course archived successfully.')
  @ApiOperation({ summary: 'Archive a course' })
  @ApiResponse({ status: 200, description: 'Course archived successfully' })
  @ApiResponse({ status: 404, description: 'Course not found' })
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.coursesService.archive(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('courses.delete')
  @ResponseMessage('Course deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete a course' })
  @ApiResponse({ status: 200, description: 'Course deleted successfully' })
  @ApiResponse({ status: 404, description: 'Course not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.coursesService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
