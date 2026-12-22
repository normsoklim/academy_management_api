import {
  Body,
  Controller,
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

import { CertificatesService } from '../services/certificates.service.js';
import { IssueCertificateDto } from '../dto/issue-certificate.dto.js';
import { QueryCertificateDto } from '../dto/query-certificate.dto.js';
import { RevokeCertificateDto } from '../dto/revoke-certificate.dto.js';
import { CheckCertificateEligibilityDto } from '../dto/check-certificate-eligibility.dto.js';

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

@ApiTags('Certificates')
@ApiBearerAuth()
@Controller('certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Post('eligibility/check')
  @RequirePermissions('certificates.eligibility.check')
  @ResponseMessage('Eligibility checked.')
  @ApiOperation({ summary: 'Check student certificate eligibility' })
  @ApiResponse({ status: 200, description: 'Eligibility result' })
  checkEligibility(
    @Body() dto: CheckCertificateEligibilityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.checkEligibility(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('issue')
  @RequirePermissions('certificates.issue')
  @ResponseMessage('Certificate issued successfully.')
  @ApiOperation({ summary: 'Issue a certificate to an eligible student' })
  @ApiResponse({ status: 201, description: 'Certificate issued' })
  @ApiResponse({ status: 409, description: 'Duplicate certificate or invalid enrollment' })
  issue(
    @Body() dto: IssueCertificateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.issue(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('certificates.read')
  @ResponseMessage('Certificates listed.')
  @ApiOperation({ summary: 'List certificates with filtering' })
  @ApiResponse({ status: 200, description: 'Certificates list' })
  findAll(
    @Query() dto: QueryCertificateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.findAll(
      dto,
      request.user.id,
      'certificates.read',
    );
  }

  @Get(':id')
  @RequirePermissions('certificates.read')
  @ResponseMessage('Certificate details.')
  @ApiOperation({ summary: 'Get certificate details by ID' })
  @ApiResponse({ status: 200, description: 'Certificate details' })
  @ApiResponse({ status: 404, description: 'Certificate not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.findOne(
      id,
      request.user.id,
      'certificates.read',
    );
  }

  @Get(':id/pdf')
  @RequirePermissions('certificates.download')
  @ResponseMessage('Certificate PDF download URL.')
  @ApiOperation({ summary: 'Get certificate PDF download URL' })
  @ApiResponse({ status: 200, description: 'PDF URL' })
  @ApiResponse({ status: 404, description: 'Certificate or PDF not found' })
  downloadPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.getPdfUrl(id);
  }

  @Patch(':id/revoke')
  @RequirePermissions('certificates.revoke')
  @ResponseMessage('Certificate revoked.')
  @ApiOperation({ summary: 'Revoke a certificate' })
  @ApiResponse({ status: 200, description: 'Certificate revoked' })
  @ApiResponse({ status: 404, description: 'Certificate not found' })
  @ApiResponse({ status: 409, description: 'Certificate already revoked' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeCertificateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.revoke(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get(':id/history')
  @RequirePermissions('certificates.history.read')
  @ResponseMessage('Certificate history.')
  @ApiOperation({ summary: 'Get certificate status change history' })
  @ApiResponse({ status: 200, description: 'Certificate history' })
  @ApiResponse({ status: 404, description: 'Certificate not found' })
  getHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.certificatesService.getHistory(id);
  }
}
