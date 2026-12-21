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

import { CertificateTemplatesService } from '../services/certificate-templates.service.js';
import { CreateCertificateTemplateDto } from '../dto/create-certificate-template.dto.js';
import { UpdateCertificateTemplateDto } from '../dto/update-certificate-template.dto.js';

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

@ApiTags('Certificate Templates')
@ApiBearerAuth()
@Controller('certificates/templates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificateTemplatesController {
  constructor(
    private readonly certificateTemplatesService: CertificateTemplatesService,
  ) {}

  @Post()
  @RequirePermissions('certificates.templates.manage')
  @ResponseMessage('Certificate template created.')
  @ApiOperation({ summary: 'Create a certificate template' })
  @ApiResponse({ status: 201, description: 'Template created' })
  @ApiResponse({ status: 409, description: 'Template code already exists' })
  create(
    @Body() dto: CreateCertificateTemplateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificateTemplatesService.create(dto, request.user.id);
  }

  @Get()
  @RequirePermissions('certificates.templates.read')
  @ResponseMessage('Certificate templates listed.')
  @ApiOperation({ summary: 'List certificate templates' })
  @ApiResponse({ status: 200, description: 'Templates list' })
  findAll() {
    return this.certificateTemplatesService.findAll();
  }

  @Get(':id')
  @RequirePermissions('certificates.templates.read')
  @ResponseMessage('Template details.')
  @ApiOperation({ summary: 'Get certificate template by ID' })
  @ApiResponse({ status: 200, description: 'Template details' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.certificateTemplatesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('certificates.templates.manage')
  @ResponseMessage('Template updated.')
  @ApiOperation({ summary: 'Update a certificate template' })
  @ApiResponse({ status: 200, description: 'Template updated' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  @ApiResponse({ status: 409, description: 'Template code already exists' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCertificateTemplateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificateTemplatesService.update(id, dto, request.user.id);
  }

  @Patch(':id/deactivate')
  @RequirePermissions('certificates.templates.manage')
  @ResponseMessage('Template deactivated.')
  @ApiOperation({ summary: 'Deactivate a certificate template' })
  @ApiResponse({ status: 200, description: 'Template deactivated' })
  @ApiResponse({ status: 404, description: 'Template not found' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificateTemplatesService.deactivate(id, request.user.id);
  }
}
