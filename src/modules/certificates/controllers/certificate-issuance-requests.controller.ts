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

import { CertificateIssuanceRequestService } from '../services/certificate-issuance-request.service.js';
import { CertificateIssuanceService } from '../services/certificate-issuance.service.js';
import { CreateIssuanceRequestDto } from '../dto/create-issuance-request.dto.js';
import { ApproveIssuanceRequestDto } from '../dto/approve-issuance-request.dto.js';
import { RejectIssuanceRequestDto } from '../dto/reject-issuance-request.dto.js';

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

@ApiTags('Certificate Issuance Requests')
@ApiBearerAuth()
@Controller('certificates/issuance-requests')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificateIssuanceRequestsController {
  constructor(
    private readonly issuanceRequestService: CertificateIssuanceRequestService,
    private readonly issuanceService: CertificateIssuanceService,
  ) {}

  @Post()
  @RequirePermissions('certificates.requests.create')
  @ResponseMessage('Certificate issuance request submitted successfully.')
  @ApiOperation({ summary: 'Submit a certificate issuance request' })
  @ApiResponse({ status: 201, description: 'Request submitted' })
  @ApiResponse({ status: 409, description: 'Ineligible or pending request exists' })
  createRequest(
    @Body() dto: CreateIssuanceRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuanceRequestService.createRequest(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('certificates.requests.read')
  @ResponseMessage('Issuance requests listed.')
  @ApiOperation({ summary: 'List certificate issuance requests' })
  @ApiResponse({ status: 200, description: 'Requests list' })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.issuanceRequestService.findAll(
      request.user.id,
      'certificates.requests.read',
    );
  }

  @Get(':id')
  @RequirePermissions('certificates.requests.read')
  @ResponseMessage('Issuance request details.')
  @ApiOperation({ summary: 'Get issuance request details' })
  @ApiResponse({ status: 200, description: 'Request details' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.issuanceRequestService.findOne(id);
  }

  @Patch(':id/approve')
  @RequirePermissions('certificates.requests.approve')
  @ResponseMessage('Issuance request approved.')
  @ApiOperation({ summary: 'Approve a certificate issuance request' })
  @ApiResponse({ status: 200, description: 'Request approved' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  @ApiResponse({ status: 409, description: 'Request not pending or self-approval' })

  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveIssuanceRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuanceRequestService.approve(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/reject')
  @RequirePermissions('certificates.requests.reject')
  @ResponseMessage('Issuance request rejected.')
  @ApiOperation({ summary: 'Reject a certificate issuance request' })
  @ApiResponse({ status: 200, description: 'Request rejected' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  @ApiResponse({ status: 409, description: 'Request not pending' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectIssuanceRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuanceRequestService.reject(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/issue')
  @RequirePermissions('certificates.issue')
  @ResponseMessage('Certificate issued successfully.')
  @ApiOperation({ summary: 'Issue certificate from approved request' })
  @ApiResponse({ status: 200, description: 'Certificate issued' })
  @ApiResponse({ status: 404, description: 'Request not found' })
  @ApiResponse({ status: 409, description: 'Request not approved' })
  issueCertificate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.issuanceService.issueCertificate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
