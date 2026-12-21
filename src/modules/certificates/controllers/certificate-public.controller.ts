import {
  Controller,
  Get,
  Param,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { CertificateVerificationService } from '../services/certificate-verification.service.js';
import { PublicCertificateVerificationResult } from '../interfaces/public-certificate-verification.interface.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { Public } from '../../../common/decorators/public.decorator.js';

@ApiTags('Public - Certificates')
@Controller('public/certificates')
export class CertificatePublicController {
  constructor(
    private readonly certificateVerificationService: CertificateVerificationService,
  ) {}

  @Get('verify/:verificationCode')
  @Public()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Public certificate verification' })
  @ApiResponse({ status: 200, description: 'Verification result' })
  @ApiResponse({ status: 400, description: 'Invalid verification code format' })
  verify(
    @Param('verificationCode') verificationCode: string,
  ): Promise<PublicCertificateVerificationResult> {
    return this.certificateVerificationService.verify(verificationCode);
  }
}
