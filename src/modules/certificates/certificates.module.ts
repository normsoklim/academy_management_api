import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Certificate } from './entities/certificate.entity.js';
import { CertificateStatusHistory } from './entities/certificate-status-history.entity.js';
import { CertificateTemplate } from './entities/certificate-template.entity.js';
import { CertificateIssuanceRequest } from './entities/certificate-issuance-request.entity.js';

import { Student } from '../students/entities/student.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Course } from '../courses/entities/course.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { User } from '../users/entities/user.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { CertificatesController } from './controllers/certificates.controller.js';
import { CertificateTemplatesController } from './controllers/certificate-templates.controller.js';
import { CertificatePublicController } from './controllers/certificate-public.controller.js';
import { CertificateIssuanceRequestsController } from './controllers/certificate-issuance-requests.controller.js';
import { StudentCertificatesController } from './student-certificates.controller.js';

import { CertificatesService } from './services/certificates.service.js';
import { CertificateTemplatesService } from './services/certificate-templates.service.js';
import { CertificateIdentifierService } from './services/certificate-identifier.service.js';
import { CertificateEligibilityService } from './services/certificate-eligibility.service.js';
import { CertificateIssuanceRequestService } from './services/certificate-issuance-request.service.js';
import { CertificatePdfService } from './services/certificate-pdf.service.js';
import { CertificateVerificationService } from './services/certificate-verification.service.js';
import { CertificateIssuanceService } from './services/certificate-issuance.service.js';
import { CertificateQrService } from './services/certificate-qr.service.js';
import { StudentCertificatesService } from './services/student-certificates.service.js';
import { VerificationCodeValidationService } from './services/verification-code-validation.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { PdfService } from '../../common/documents/pdf.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Certificate,
      CertificateStatusHistory,
      CertificateTemplate,
      CertificateIssuanceRequest,
      Student,
      Enrollment,
      Course,
      Batch,
      User,
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [
    CertificatesController,
    CertificateTemplatesController,
    CertificatePublicController,
    CertificateIssuanceRequestsController,
    StudentCertificatesController,
  ],
  providers: [
    CertificatesService,
    CertificateTemplatesService,
    CertificateIdentifierService,
    CertificateEligibilityService,
    CertificateIssuanceRequestService,
    CertificateIssuanceService,
    CertificateQrService,
    CertificatePdfService,
    CertificateVerificationService,
    VerificationCodeValidationService,
    StudentCertificatesService,
    PdfService,
  ],
  exports: [CertificatesService, CertificateTemplatesService, CertificateIdentifierService, CertificateEligibilityService, CertificateIssuanceRequestService, CertificateIssuanceService, CertificateQrService, VerificationCodeValidationService],
})
export class CertificatesModule {}
