import {
  Injectable,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';

import { CertificateIssuanceRequest } from '../entities/certificate-issuance-request.entity.js';
import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';
import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatusHistory } from '../entities/certificate-status-history.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateTemplate } from '../entities/certificate-template.entity.js';
import { CertificateIdentifierService } from './certificate-identifier.service.js';
import { CertificateEligibilityService } from './certificate-eligibility.service.js';
import { CertificatePdfService } from './certificate-pdf.service.js';
import { CertificateQrService } from './certificate-qr.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';

const AUDIT_ENTITY_TYPE = 'CERTIFICATE';

export interface IssueCertificateResult {
  certificate: Certificate;
  pdfUrl: string;
}

@Injectable()
export class CertificateIssuanceService {
  constructor(
    @InjectRepository(CertificateIssuanceRequest)
    private readonly requestRepository: Repository<CertificateIssuanceRequest>,
    @InjectRepository(Certificate)
    private readonly certificateRepository: Repository<Certificate>,
    @InjectRepository(CertificateStatusHistory)
    private readonly statusHistoryRepository: Repository<CertificateStatusHistory>,
    @InjectRepository(CertificateTemplate)
    private readonly templateRepository: Repository<CertificateTemplate>,
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,
    private readonly dataSource: DataSource,
    private readonly certificateIdentifierService: CertificateIdentifierService,
    private readonly certificateEligibilityService: CertificateEligibilityService,
    private readonly certificatePdfService: CertificatePdfService,
    private readonly certificateQrService: CertificateQrService,
    private readonly dataScopeService: DataScopeService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async issueCertificate(
    requestId: string,
    actorUserId: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<IssueCertificateResult> {
    return this.dataSource.transaction(async (manager) => {
      // 1. Lock the issuance request for concurrent safety
      const request = await manager.findOne(CertificateIssuanceRequest, {
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!request) {
        throw new NotFoundException('Issuance request not found.');
      }

      // 2. Idempotency: if already ISSUED, return existing certificate
      if (request.certificateId) {
        const existingCertificate = await manager.findOne(Certificate, {
          where: { id: request.certificateId },
        });
        if (existingCertificate) {
          return {
            certificate: existingCertificate,
            pdfUrl: existingCertificate.pdfUrl ?? '',
          };
        }
      }

      // 3. Verify request is APPROVED
      if (request.status !== CertificateIssuanceRequestStatus.APPROVED) {
        throw new ConflictException(
          'Only approved issuance requests can be converted to certificates.',
        );
      }

      // 4. Recheck eligibility
      const eligibility =
        await this.certificateEligibilityService.checkEligibility({
          enrollmentId: request.enrollmentId,
          certificateType: request.certificateType,
        });

      if (!eligibility.eligible) {
        throw new ConflictException(
          `Student is no longer eligible for certificate issuance: ${eligibility.reasons.map((r) => r.message).join('; ')}`,
        );
      }

      // 5. Load enrollment with batch and student relations
      const enrollment = await manager.findOne(Enrollment, {
        where: { id: request.enrollmentId },
        relations: { student: true, batch: true },
      });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      const student = enrollment.student;
      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      const batch = enrollment.batch;
      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }

      const course = await manager.findOne(Course, {
        where: { id: batch.courseId },
      });

      if (!course) {
        throw new NotFoundException('Course not found.');
      }

      // 6. Find the default active template for this certificate type
      const defaultTemplate = await manager.findOne(CertificateTemplate, {
        where: {
          certificateType: request.certificateType,
          isDefault: true,
          isActive: true,
          deletedAt: IsNull(),
        },
      });

      if (!defaultTemplate) {
        throw new NotFoundException(
          'No active default template found for this certificate type.',
        );
      }

      // 7. Generate certificate number and verification code
      const certificateNumber =
        await this.certificateIdentifierService.generateCertificateNumber();
      const verificationCode = this.generateVerificationCode();

      const verificationUrl = this.certificateQrService.buildVerificationUrl(
        verificationCode,
      );

      // 8. Build snapshot data
      const studentNameSnapshot = `${student.firstName} ${student.lastName}`.trim();
      const courseTitleSnapshot = course.title;
      const batchCodeSnapshot = batch?.batchCode ?? null;
      const completionDate = new Date(
        enrollment.confirmedAt ?? new Date(),
      );
      const issuedAt = new Date();

      // 9. Build template snapshot
      const templateSnapshot = {
        code: defaultTemplate.code,
        name: defaultTemplate.name,
        title: defaultTemplate.title,
        bodyTemplate: defaultTemplate.bodyTemplate,
        layoutConfig: defaultTemplate.layoutConfig,
        version: defaultTemplate.version,
      };

      // 10. Generate PDF
      const pdfBuffer = await this.certificatePdfService.generateCertificatePdf(
        {
          certificateNumber,
          studentName: studentNameSnapshot,
          courseTitle: courseTitleSnapshot,
          batchCode: batchCodeSnapshot,
          completionDate,
          issuedAt,
          verificationUrl,
        },
      );

      const pdfUrl = await this.certificatePdfService.storeCertificatePdf(
        certificateNumber,
        pdfBuffer,
      );

      // 11. Create certificate record
      const certificate = manager.create(Certificate, {
        certificateNumber,
        verificationCode,
        studentId: enrollment.studentId,
        enrollmentId: enrollment.id,
        courseId: batch.courseId,
        batchId: enrollment.batchId ?? null,
        templateId: defaultTemplate.id,
        templateVersion: defaultTemplate.version,
        templateSnapshot,
        certificateType: request.certificateType,
        studentNameSnapshot,
        courseTitleSnapshot,
        batchCodeSnapshot,
        completionDate,
        issuedAt,
        issuedBy: actorUserId,
        status: CertificateStatus.ISSUED,
        pdfUrl,
        expiresAt: null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      const savedCertificate = await manager.save(Certificate, certificate);

      // 12. Create status history
      const history = manager.create(CertificateStatusHistory, {
        certificateId: savedCertificate.id,
        oldStatus: null,
        newStatus: CertificateStatus.ISSUED,
        reason: 'Certificate issued.',
        changedBy: actorUserId,
      });

      await manager.save(CertificateStatusHistory, history);

      // 13. Mark request as ISSUED
      request.status = CertificateIssuanceRequestStatus.ISSUED;
      request.certificateId = savedCertificate.id;
      request.reviewedAt = new Date();
      request.updatedAt = new Date();

      await manager.save(CertificateIssuanceRequest, request);

      // 14. Record audit log
      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'certificate.issued',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedCertificate.id,
          description: `Certificate ${certificateNumber} issued to student ${studentNameSnapshot} for course ${courseTitleSnapshot}.`,
          newValues: {
            certificateNumber,
            studentId: enrollment.studentId,
            enrollmentId: enrollment.id,
            courseId: batch.courseId,
            batchId: enrollment.batchId,
            certificateType: request.certificateType,
            templateVersion: defaultTemplate.version,
            studentNameSnapshot,
            courseTitleSnapshot,
            completionDate: completionDate.toISOString(),
            issuedAt,
            status: CertificateStatus.ISSUED,
            pdfUrl,
          },
          metadata: {
            studentName: studentNameSnapshot,
            courseTitle: courseTitleSnapshot,
            verificationCode,
            templateVersion: defaultTemplate.version,
            issuanceRequestId: requestId,
          },
          ...requestInfo,
        },
        manager,
      );

      return {
        certificate: savedCertificate,
        pdfUrl,
      };
    });
  }

  private generateVerificationCode(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Buffer.from(bytes).toString('hex');
  }
}
