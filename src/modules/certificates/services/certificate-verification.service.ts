import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateVerificationStatus } from '../enums/certificate-verification-status.enum.js';
import {
  PublicCertificateDetails,
  PublicCertificateVerificationResult,
} from '../interfaces/public-certificate-verification.interface.js';
import { VerificationCodeValidationService } from './verification-code-validation.service.js';

@Injectable()
export class CertificateVerificationService {
  constructor(
    @InjectRepository(Certificate)
    private readonly certificateRepository: Repository<Certificate>,
    private readonly verificationCodeValidationService: VerificationCodeValidationService,
  ) {}

  async verify(
    verificationCode: string,
  ): Promise<PublicCertificateVerificationResult> {
    // Validate code format before database lookup
    this.verificationCodeValidationService.validate(verificationCode);

    const certificate = await this.certificateRepository.findOne({
      where: { verificationCode },
      select: {
        id: true,
        certificateNumber: true,
        verificationCode: true,
        certificateType: true,
        studentNameSnapshot: true,
        courseTitleSnapshot: true,
        batchCodeSnapshot: true,
        completionDate: true,
        issuedAt: true,
        expiresAt: true,
        status: true,
      },
    });

    if (!certificate) {
      return {
        valid: false,
        status: CertificateVerificationStatus.NOT_FOUND,
        certificate: null,
      };
    }

    let verificationStatus: CertificateVerificationStatus;

    if (certificate.status === CertificateStatus.REVOKED) {
      verificationStatus = CertificateVerificationStatus.REVOKED;
    } else if (
      certificate.expiresAt &&
      certificate.expiresAt.getTime() <= Date.now()
    ) {
      verificationStatus = CertificateVerificationStatus.EXPIRED;
    } else {
      verificationStatus = CertificateVerificationStatus.VALID;
    }

    return {
      valid: verificationStatus === CertificateVerificationStatus.VALID,
      status: verificationStatus,
      certificate: {
        certificateNumber: certificate.certificateNumber,
        certificateType: certificate.certificateType,
        studentName: certificate.studentNameSnapshot,
        courseName: certificate.courseTitleSnapshot,
        batchCode: certificate.batchCodeSnapshot ?? null,
        completionDate: certificate.completionDate
          ? certificate.completionDate.toISOString().slice(0, 10)
          : '',
        issuedAt: certificate.issuedAt,
        expiresAt: certificate.expiresAt ?? null,
      },
    };
  }
}
