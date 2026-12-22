import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { StudentCertificatesService } from './services/student-certificates.service.js';
import { PdfService } from '../../common/documents/pdf.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../common/request-info.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { SkipResponseTransform } from '../../common/decorators/skip-response-transform.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Student Certificates')
@ApiBearerAuth()
@Controller('certificates/my-certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StudentCertificatesController {
  constructor(
    private readonly studentCertificatesService: StudentCertificatesService,
    private readonly pdfService: PdfService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @RequirePermissions('certificates.read.own')
  @ResponseMessage('Your certificates retrieved successfully.')
  @ApiOperation({ summary: 'List the authenticated student certificates' })
  @ApiResponse({ status: 200, description: 'Student certificates list' })
  getMyCertificates(
    @Req() request: AuthenticatedRequest,
  ) {
    return this.studentCertificatesService.getMyCertificates(request.user.id);
  }

  @Get(':id')
  @RequirePermissions('certificates.read.own')
  @ResponseMessage('Certificate details.')
  @ApiOperation({ summary: 'View a certificate detail' })
  @ApiResponse({ status: 200, description: 'Certificate details' })
  @ApiResponse({ status: 404, description: 'Certificate not found' })
  getMyCertificate(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.studentCertificatesService.getMyCertificate(
      request.user.id,
      id,
    );
  }

  @Get(':id/download')
  @RequirePermissions('certificates.download.own')
  @SkipResponseTransform()
  @ResponseMessage('Certificate PDF download.')
  @ApiOperation({ summary: 'Download a certificate PDF' })
  @ApiResponse({ status: 200, description: 'Certificate PDF' })
  @ApiResponse({ status: 404, description: 'Certificate or PDF not found' })
  async downloadMyCertificate(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Res() response: Response,
  ): Promise<void> {
    const { pdfUrl } =
      await this.studentCertificatesService.getCertificatePdfKey(
        request.user.id,
        id,
      );

    const buffer = await this.pdfService.readDocument(pdfUrl);

    if (!buffer) {
      throw new NotFoundException('PDF not found.');
    }

    // Record PDF download audit
    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'CERTIFICATE_DOWNLOADED',
      entityType: 'CERTIFICATE',
      entityId: id,
      description: `Certificate PDF downloaded by student.`,
      metadata: {
        certificateId: id,
        module: 'CERTIFICATES',
      },
      ...getRequestInfo(request),
    });

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${id}.pdf"`,
    );
    response.setHeader('Content-Length', String(buffer.length));
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(buffer);
  }
}
