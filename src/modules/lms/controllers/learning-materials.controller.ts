import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request } from 'express';

import { LearningMaterialsService } from '../services/learning-materials.service.js';
import { CreateLearningMaterialLinkDto } from '../dto/learning-materials/create-learning-material-link.dto.js';
import { UpdateLearningMaterialDto } from '../dto/learning-materials/update-learning-material.dto.js';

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

@ApiTags('Learning Materials')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LearningMaterialsController {
  constructor(
    private readonly materialsService: LearningMaterialsService,
  ) {}

  @Post('lessons/:lessonId/materials/upload')
  @RequirePermissions('lms.material.create')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
    }),
  )
  @ResponseMessage('Learning material uploaded successfully.')
  async upload(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('title') title: string,
    @Body('description') description: string,
    @Body('displayOrder') displayOrder: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materialsService.upload(
      lessonId,
      file,
      title,
      description,
      Number(displayOrder),
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('lessons/:lessonId/materials/link')
  @RequirePermissions('lms.material.create')
  @ResponseMessage('Learning link created successfully.')
  async createLink(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CreateLearningMaterialLinkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materialsService.createLink(
      lessonId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('lessons/:lessonId/materials')
  @RequirePermissions('lms.material.read')
  @ResponseMessage('Learning materials retrieved successfully.')
  async findAll(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materialsService.findAll(
      lessonId,
      request.user.id,
    );
  }

  @Patch('learning-materials/:id')
  @RequirePermissions('lms.material.update')
  @ResponseMessage('Learning material updated successfully.')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLearningMaterialDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materialsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('learning-materials/:id/download')
  @RequirePermissions('lms.material.download')
  @ResponseMessage('Learning material download URL generated.')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.materialsService.getDownloadUrl(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
