import { NotFoundException, ConflictException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { CertificateIssuanceService } from './certificate-issuance.service.js';
import { CertificateIssuanceRequest } from '../entities/certificate-issuance-request.entity.js';
import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { Certificate } from '../entities/certificate.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../../students/entities/student.entity.js';
import { StudentStatus } from '../../students/enums/student-status.enum.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { BatchStatus } from '../../batches/enums/batch-status.enum.js';
import { Course } from '../../courses/entities/course.entity.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const ENROLLMENT_ID = '55555555-5555-4555-8555-555555555555';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '66666666-6666-4666-8666-666666666666';
const BATCH_ID = '77777777-7777-4777-8777-777777777777';
const TEMPLATE_ID = '88888888-8888-4888-9888-888888888888';
const ACTOR_ID = '99999999-9999-4999-8999-999999999999';

function buildRequest(overrides: Record<string, unknown> = {}): CertificateIssuanceRequest {
  return {
    id: REQUEST_ID,
    enrollmentId: ENROLLMENT_ID,
    certificateType: CertificateType.COURSE_COMPLETION,
    status: CertificateIssuanceRequestStatus.APPROVED,
    requestedBy: ACTOR_ID,
    requestedAt: new Date('2026-12-21T09:00:00.000Z'),
    reviewedBy: ACTOR_ID,
    reviewedAt: new Date('2026-12-21T10:00:00.000Z'),
    rejectionReason: null,
    certificateId: null,
    ...overrides,
  } as CertificateIssuanceRequest;
}

function buildEnrollment(overrides: Record<string, unknown> = {}): Enrollment {
  return {
    id: ENROLLMENT_ID,
    studentId: STUDENT_ID,
    batchId: BATCH_ID,
    status: EnrollmentStatus.COMPLETED,
    confirmedAt: new Date('2026-12-18T00:00:00.000Z'),
    student: {
      id: STUDENT_ID,
      firstName: 'Norm',
      lastName: 'Soklim',
      status: StudentStatus.ACTIVE,
    } as Student,
    batch: {
      id: BATCH_ID,
      courseId: COURSE_ID,
      batchCode: 'BATCH-2026-001',
      status: BatchStatus.COMPLETED,
    } as Batch,
    ...overrides,
  } as Enrollment;
}

function buildCourse(overrides: Record<string, unknown> = {}): Course {
  return {
    id: COURSE_ID,
    title: 'Full Stack Web Development',
    ...overrides,
  } as Course;
}

function buildCertificate(overrides: Record<string, unknown> = {}): Certificate {
  return {
    id: 'existing-cert-id',
    certificateNumber: 'CERT-2026-00001',
    verificationCode: 'abc123',
    studentId: STUDENT_ID,
    enrollmentId: ENROLLMENT_ID,
    courseId: COURSE_ID,
    batchId: BATCH_ID,
    templateId: TEMPLATE_ID,
    templateVersion: 1,
    templateSnapshot: null,
    certificateType: CertificateType.COURSE_COMPLETION,
    studentNameSnapshot: 'Norm Soklim',
    courseTitleSnapshot: 'Full Stack Web Development',
    batchCodeSnapshot: 'BATCH-2026-001',
    completionDate: new Date('2026-12-18'),
    issuedAt: new Date('2026-12-21T09:00:00.000Z'),
    issuedBy: ACTOR_ID,
    status: CertificateStatus.ISSUED,
    pdfUrl: 'certificates/CERT-2026-00001.pdf',
    expiresAt: null,
    revokedAt: null,
    revokedBy: null,
    revocationReason: null,
    createdBy: ACTOR_ID,
    updatedBy: ACTOR_ID,
    ...overrides,
  } as Certificate;
}

function buildTemplate(overrides: Record<string, unknown> = {}): any {
  return {
    id: TEMPLATE_ID,
    code: 'COURSE_COMPLETION_DEFAULT',
    name: 'Course Completion Default',
    certificateType: CertificateType.COURSE_COMPLETION,
    title: 'Certificate of Completion',
    bodyTemplate: null,
    layoutConfig: null,
    version: 1,
    isDefault: true,
    isActive: true,
    ...overrides,
  };
}

function setupService(overrides: {
  requestRepository?: Record<string, unknown>;
  enrollmentRepository?: Record<string, unknown>;
  templateRepository?: Record<string, unknown>;
} = {}) {
  const requestRepository = {
    findOne: vi.fn(),
    save: vi.fn(async (input: unknown) => input),
    ...(overrides.requestRepository ?? {}),
  } as unknown as Repository<CertificateIssuanceRequest>;

  const enrollmentRepository = {
    findOne: vi.fn(),
    ...(overrides.enrollmentRepository ?? {}),
  } as unknown as Repository<Enrollment>;

  const templateRepository = {
    findOne: vi.fn(),
    ...(overrides.templateRepository ?? {}),
  } as unknown as any;

  const managerFindOne = vi.fn();
  const managerSave = vi.fn(async (_entity: unknown, input: unknown) => input);

  const dataSource = {
    transaction: vi.fn(async (callback: (m: any) => unknown) => {
      const manager = {
        findOne: managerFindOne,
        save: managerSave,
        create: vi.fn((_entity: unknown, input: unknown) => input),
      };
      return callback(manager);
    }),
  } as any;

  const certificateIdentifierService = {
    generateCertificateNumber: vi.fn().mockResolvedValue('CERT-2026-00001'),
  };

  const certificateEligibilityService = {
    checkEligibility: vi.fn().mockResolvedValue({
      eligible: true,
      enrollmentId: ENROLLMENT_ID,
      certificateType: CertificateType.COURSE_COMPLETION,
      reasons: [],
    }),
  };

  const certificatePdfService = {
    generateCertificatePdf: vi.fn().mockResolvedValue(Buffer.from('pdf-content')),
    storeCertificatePdf: vi.fn().mockResolvedValue('certificates/CERT-2026-00001.pdf'),
  };

  const certificateQrService = {
    buildVerificationUrl: vi.fn().mockReturnValue(
      'https://localhost:4000/verify/certificates/abc123',
    ),
  };

  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };

  const dataScopeService = {
    requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
  };

  const service = new CertificateIssuanceService(
    requestRepository,
    { save: managerSave } as any,
    { save: managerSave } as any,
    templateRepository,
    enrollmentRepository,
    { findOne: vi.fn() } as any,
    { findOne: vi.fn() } as any,
    { findOne: vi.fn() } as any,
    dataSource,
    certificateIdentifierService as any,
    certificateEligibilityService as any,
    certificatePdfService as any,
    certificateQrService as any,
    dataScopeService as any,
    auditLogsService as any,
  );

  return {
    service,
    dataSource,
    managerFindOne,
    managerSave,
    requestRepository,
    enrollmentRepository,
    templateRepository,
    certificateIdentifierService,
    certificateEligibilityService,
    certificatePdfService,
    certificateQrService,
    auditLogsService,
  };
}

describe('CertificateIssuanceService', () => {
  describe('issueCertificate', () => {
    it('should issue a certificate from an approved request', async () => {
      const {
        service,
        enrollmentRepository,
        templateRepository,
        managerFindOne,
      } = setupService();

      managerFindOne
        .mockResolvedValueOnce(buildRequest())
        .mockResolvedValueOnce(buildEnrollment())
        .mockResolvedValueOnce(buildCourse())
        .mockResolvedValueOnce(buildTemplate());

      const result = await service.issueCertificate(
        REQUEST_ID,
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.certificate.certificateNumber).toBe('CERT-2026-00001');
      expect(result.certificate.status).toBe(CertificateStatus.ISSUED);
      expect(result.pdfUrl).toBe('certificates/CERT-2026-00001.pdf');
    });

    it('should throw NotFoundException when request not found', async () => {
      const { service, managerFindOne } = setupService();

      managerFindOne.mockResolvedValueOnce(null);

      await expect(
        service.issueCertificate(REQUEST_ID, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when request is not approved', async () => {
      const { service, managerFindOne } = setupService();

      managerFindOne.mockResolvedValueOnce(
        buildRequest({ status: CertificateIssuanceRequestStatus.PENDING }),
      );

      await expect(
        service.issueCertificate(REQUEST_ID, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should return existing certificate if already issued', async () => {
      const { service, managerFindOne } = setupService();

      managerFindOne
        .mockResolvedValueOnce(
          buildRequest({
            status: CertificateIssuanceRequestStatus.ISSUED,
            certificateId: 'existing-cert-id',
          }),
        )
        .mockResolvedValueOnce(
          buildCertificate({ id: 'existing-cert-id' }),
        );

      const result = await service.issueCertificate(
        REQUEST_ID,
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.certificate.id).toBe('existing-cert-id');
    });

    it('should throw ConflictException when student is no longer eligible', async () => {
      const { service, managerFindOne, certificateEligibilityService } =
        setupService();

      managerFindOne
        .mockResolvedValueOnce(buildRequest())
        .mockResolvedValueOnce(buildEnrollment());
      (certificateEligibilityService.checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValue({
        eligible: false,
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
        reasons: [{ code: 'BATCH_NOT_COMPLETED', message: 'Batch not completed' }],
      });

      await expect(
        service.issueCertificate(REQUEST_ID, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException when template not found', async () => {
      const { service, managerFindOne } = setupService();

      managerFindOne
        .mockResolvedValueOnce(buildRequest())
        .mockResolvedValueOnce(buildEnrollment())
        .mockResolvedValueOnce(buildCourse())
        .mockResolvedValueOnce(null);

      await expect(
        service.issueCertificate(REQUEST_ID, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
