import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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

import { CourseCategoriesService } from './course-categories.service.js';

import { CreateCourseCategoryDto } from './dto/create-course-category.dto.js';
import { UpdateCourseCategoryDto } from './dto/update-course-category.dto.js';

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

@ApiTags('Course Categories')
@ApiBearerAuth()
@Controller('course-categories')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CourseCategoriesController {
  constructor(
    private readonly categoriesService: CourseCategoriesService,
  ) {}

  @Post()
  @RequirePermissions('course_categories.create')
  @ResponseMessage('Course category created successfully.')
  @ApiOperation({ summary: 'Create a course category' })
  @ApiResponse({ status: 201, description: 'Category created successfully' })
  @ApiResponse({ status: 409, description: 'Category name or code exists' })
  create(
    @Body() dto: CreateCourseCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('course_categories.read')
  @ResponseMessage('Course categories retrieved successfully.')
  @ApiOperation({ summary: 'List course categories' })
  @ApiResponse({ status: 200, description: 'List of categories' })
  findAll() {
    return this.categoriesService.findAll();
  }

  @Get(':id')
  @RequirePermissions('course_categories.read')
  @ResponseMessage('Course category retrieved successfully.')
  @ApiOperation({ summary: 'Get a course category by ID' })
  @ApiResponse({ status: 200, description: 'Category found' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('course_categories.update')
  @ResponseMessage('Course category updated successfully.')
  @ApiOperation({ summary: 'Update or deactivate a course category' })
  @ApiResponse({ status: 200, description: 'Category updated successfully' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  @ApiResponse({ status: 409, description: 'Category name or code exists' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
