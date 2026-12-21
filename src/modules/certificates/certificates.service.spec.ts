import { NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { CertificatesService } from './services/certificates.service.js';
import { Certificate } from './entities/certificate.entity.js';
import { CertificateStatusHistory } from './entities/certificate-status-history.entity.js';
import { CertificateTemplate } from './entities/certificate-template.entity.js';
import { CertificateStatus } from './enums/certificate-status.enum.js';
import { CertificateType } from './enums/certificate-type.enum.js';
import { CertificateIssuanceRequestStatus } from './enums/certificate-issuance-request-status.enum.js';
import { IssueCertificateDto } from './dto/issue-certificate.dto.js';
import { RevokeCertificateDto } from './dto/revoke-certificate.dto.js';
import { CheckCertificateEligibilityDto } from './dto/check-certificate-eligibility.dto.js';
import { CertificateIdentifierService } from './services/certificate-identifier.service.js';
import { CertificateEligibilityService } from './services/certificate-eligibility.service.js';
import { CertificatePdfService } from './services/certificate-pdf.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { Student } from '../students/entities/student.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Course } from '../courses/entities/course.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { StudentStatus } from '../students/enums/student-status.enum.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { BatchStatus } from '../batches/enums/batch-status.enum.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

const CERTIFICATE_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_USER_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '44444444-4444-4444-8444-444444444444';
const ENROLLMENT_ID = '55555555-5555-4555-8555-555555555555';
const COURSE_ID = '66666666-6666-4666-8666-666666666666';
const BATCH_ID = '77777777-7777-4777-8777-777777777777';
const TEMPLATE_ID = '88888888-8888-4888-9888-888888888888';

function buildStudent(overrides: Record<string, unknown> = {}): Student {
  return {
    id: STUDENT_ID,
    userId: STUDENT_USER_ID,
    firstName: 'Norm',
    lastName: 'Soklim',
    status: StudentStatus.ACTIVE,
    deletedAt: null,
    ...overrides,
  } as Student;
}

function buildEnrollment(overrides: Record<string, unknown> = {}): Enrollment {
  return {
    id: ENROLLMENT_ID,
    studentId: STUDENT_ID,
    batchId: BATCH_ID,
    status: EnrollmentStatus.COMPLETED,
    deletedAt: null,
    ...overrides,
  } as Enrollment;
}

function buildCourse(overrides: Record<string, unknown> = {}): Course {
  return {
    id: COURSE_ID,
    title: 'Full Stack Web Development',
    deletedAt: null,
    ...overrides,
  } as Course;
}

function buildBatch(overrides: Record<string, unknown> = {}): Batch {
  return {
    id: BATCH_ID,
    courseId: COURSE_ID,
    batchCode: 'BATCH-2026-001',
    status: BatchStatus.COMPLETED,
    deletedAt: null,
    ...overrides,
  } as Batch;
}

function buildCertificateTemplate(overrides: Record<string, unknown> = {}): CertificateTemplate {
  return {
    id: TEMPLATE_ID,
    code: 'COURSE_COMPLETION_DEFAULT',
    name: 'Course Completion Default',
    certificateType: CertificateType.COURSE_COMPLETION,
    title: 'Certificate of Completion',
    isDefault: true,
    isActive: true,
    version: 1,
    deletedAt: null,
    ...overrides,
  } as CertificateTemplate;
}

function buildCertificate(overrides: Record<string, unknown> = {}): Certificate {
  return {
    id: CERTIFICATE_ID,
    certificateNumber: 'CERT-2026-00001',
    verificationCode: 'abc123',
    studentId: STUDENT_ID,
    enrollmentId: ENROLLMENT_ID,
    courseId: COURSE_ID,
    batchId: BATCH_ID,
    templateId: TEMPLATE_ID,
    templateVersion: 1,
    templateSnapshot: { code: 'COURSE_COMPLETION_DEFAULT', title: 'Certificate of Completion' },
    certificateType: CertificateType.COURSE_COMPLETION,
    studentNameSnapshot: 'Norm Soklim',
    courseTitleSnapshot: 'Full Stack Web Development',
    batchCodeSnapshot: 'BATCH-2026-001',
    completionDate: new Date('2026-12-18'),
    issuedAt: new Date('2026-12-21T09:00:00.000Z'),
    issuedBy: ACTOR_ID,
    status: CertificateStatus.ISSUED,
    deletedAt: null,
    ...overrides,
  } as Certificate;
}

function setupService(overrides: {
  certificateRepository?: Record<string, unknown>;
  studentRepository?: Record<string, unknown>;
  enrollmentRepository?: Record<string, unknown>;
  courseRepository?: Record<string, unknown>;
  batchRepository?: Record<string, unknown>;
  templateRepository?: Record<string, unknown>;
  statusHistoryRepository?: Record<string, unknown>;
} = {}) {
  const manager = {
    query: vi.fn().mockResolvedValue([{ seq: '1' }]),
    getRepository: vi.fn((entity: unknown) => {
      const overridesMap = new Map([
        [Certificate, overrides.certificateRepository ?? {}],
        [Student, overrides.studentRepository ?? {}],
        [Enrollment, overrides.enrollmentRepository ?? {}],
        [Course, overrides.courseRepository ?? {}],
        [Batch, overrides.batchRepository ?? {}],
        [CertificateTemplate, overrides.templateRepository ?? {}],
        [CertificateStatusHistory, overrides.statusHistoryRepository ?? {}],
      ]);
      const specific = overridesMap.get(entity);
      return {
        ...mockRepo,
        ...specific,
      };
    }),
    findOne: vi.fn(async (entity: unknown) => {
      const entityMap = new Map([
        [Student, buildStudent()],
        [Enrollment, buildEnrollment()],
        [Course, buildCourse()],
        [Batch, buildBatch()],
        [CertificateTemplate, buildCertificateTemplate()],
        [Certificate, null],
      ]);
      return entityMap.get(entity) ?? null;
    }),
    create: vi.fn((entity: unknown, input: unknown) => ({
      ...input,
    })),
    save: vi.fn(async (_entity: unknown, input: unknown) => input),
    transaction: vi.fn(async (callback: (m: EntityManager) => unknown) =>
      callback(manager),
    ),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(async (callback: (m: EntityManager) => unknown) =>
      callback(manager),
    ),
    query: vi.fn().mockResolvedValue([{ seq: '1' }]),
  } as unknown as DataSource;

  const mockRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    createQueryBuilder: vi.fn(() => ({
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      offset: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
      getOne: vi.fn().mockResolvedValue(null),
      getMany: vi.fn().mockResolvedValue([]),
      lock: vi.fn().mockReturnThis(),
    })),
    create: vi.fn((input: unknown) => input),
    save: vi.fn(async (input: unknown) => input),
  };

  const certificateIdentifierService = {
    generateCertificateNumber: vi.fn().mockResolvedValue('CERT-2026-00001'),
    generateVerificationCode: vi.fn().mockReturnValue('abc123def456'),
  };

  const certificateEligibilityService = {
    checkEligibility: vi.fn(),
  };

  const certificateIssuanceRequestService = {
    createRequest: vi.fn(),
  };

  const certificatePdfService = {
    generateCertificatePdf: vi.fn().mockResolvedValue(Buffer.from('pdf')),
    storeCertificatePdf: vi.fn().mockResolvedValue('certificates/CERT-2026-00001.pdf'),
  };

  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };

  const dataScopeService = {
    requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
  };

  const service = new CertificatesService(
    { ...mockRepo, ...(overrides.certificateRepository ?? {}) },
    { ...mockRepo, ...(overrides.statusHistoryRepository ?? {}) },
    { ...mockRepo, ...(overrides.templateRepository ?? {}) },
    dataSource,
    certificateIdentifierService as never,
    certificateEligibilityService as never,
    certificateIssuanceRequestService as never,
    certificatePdfService as never,
    dataScopeService as never,
    auditLogsService as never,
  );

  return {
    service,
    manager,
    dataSource,
    certificateIdentifierService,
    certificateEligibilityService,
    certificateIssuanceRequestService,
    certificatePdfService,
    auditLogsService,
    dataScopeService,
  };
}

describe('CertificatesService', () => {
  describe('checkEligibility', () => {
    it('should return eligible result from eligibility service', async () => {
      const { service, certificateEligibilityService } = setupService();

      (certificateEligibilityService.checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValue({
        eligible: true,
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
        reasons: [],
      });

      const result = await service.checkEligibility(
        {
          enrollmentId: ENROLLMENT_ID,
          certificateType: CertificateType.COURSE_COMPLETION,
        },
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.eligible).toBe(true);
      expect(result.reasons).toEqual([]);
      expect(certificateEligibilityService.checkEligibility).toHaveBeenCalledWith({
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      });
    });

    it('should return ineligible result from eligibility service', async () => {
      const { service, certificateEligibilityService } = setupService();

      (certificateEligibilityService.checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValue({
        eligible: false,
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
        reasons: [
          { code: 'BATCH_NOT_COMPLETED', message: 'The batch has not been completed.' },
        ],
      });

      const result = await service.checkEligibility(
        {
          enrollmentId: ENROLLMENT_ID,
          certificateType: CertificateType.COURSE_COMPLETION,
        },
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.eligible).toBe(false);
      expect(result.reasons).toHaveLength(1);
      expect(result.reasons[0].code).toBe('BATCH_NOT_COMPLETED');
    });

    it('should throw NotFoundException when enrollment not found', async () => {
      const { service, certificateEligibilityService } = setupService();

      (certificateEligibilityService.checkEligibility as ReturnType<typeof vi.fn>).mockRejectedValue(
        new NotFoundException('Enrollment not found.'),
      );

      await expect(
        service.checkEligibility(
          {
            enrollmentId: ENROLLMENT_ID,
            certificateType: CertificateType.COURSE_COMPLETION,
          },
          ACTOR_ID,
          { ipAddress: null, userAgent: null, requestId: null },
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('issue', () => {
    const issueDto: IssueCertificateDto = {
      studentId: STUDENT_ID,
      enrollmentId: ENROLLMENT_ID,
      courseId: COURSE_ID,
      batchId: BATCH_ID,
      certificateType: CertificateType.COURSE_COMPLETION,
      templateId: TEMPLATE_ID,
      completionDate: '2026-12-18',
    };

    it('should create an issuance request successfully', async () => {
      const { service, certificateIssuanceRequestService } = setupService();

      (certificateIssuanceRequestService.createRequest as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: 'request-id',
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
        status: CertificateIssuanceRequestStatus.PENDING,
        requestedBy: ACTOR_ID,
        requestedAt: new Date(),
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: null,
        certificateId: null,
      });

      const result = await service.issue(
        issueDto,
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.status).toBe(CertificateIssuanceRequestStatus.PENDING);
      expect(result.enrollmentId).toBe(ENROLLMENT_ID);
      expect(certificateIssuanceRequestService.createRequest).toHaveBeenCalledWith(
        {
          enrollmentId: ENROLLMENT_ID,
          certificateType: CertificateType.COURSE_COMPLETION,
        },
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );
    });

    it('should propagate error when issuance request creation fails', async () => {
      const { service, certificateIssuanceRequestService } = setupService();

      (certificateIssuanceRequestService.createRequest as ReturnType<typeof vi.fn>).mockRejectedValue(
        new ConflictException('Student is not eligible.'),
      );

      await expect(
        service.issue(issueDto, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('revoke', () => {
    const revokeDto: RevokeCertificateDto = {
      reason: 'Academic misconduct.',
    };

    it('should revoke a certificate successfully', async () => {
      const { service, auditLogsService, manager } = setupService({
        certificateRepository: {
          findOne: vi.fn().mockResolvedValue(
            buildCertificate({ status: CertificateStatus.ISSUED }),
          ),
          save: vi.fn(async (cert: Partial<Certificate>) => ({
            ...buildCertificate(),
            ...cert,
          })),
        },
      });

      (manager.findOne as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        buildCertificate({ status: CertificateStatus.ISSUED }),
      );

      const result = await service.revoke(
        CERTIFICATE_ID,
        revokeDto,
        ACTOR_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.status).toBe(CertificateStatus.REVOKED);
      expect(result.revokedBy).toBe(ACTOR_ID);
      expect(result.revocationReason).toBe('Academic misconduct.');
      expect(auditLogsService.record).toHaveBeenCalled();
    });

    it('should throw ConflictException when already revoked', async () => {
      const { service, manager } = setupService({
        certificateRepository: {},
      });

      (manager.findOne as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        buildCertificate({ status: CertificateStatus.REVOKED }),
      );

      await expect(
        service.revoke(CERTIFICATE_ID, revokeDto, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw NotFoundException when certificate not found', async () => {
      const { service } = setupService({
        certificateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
        },
      });

      await expect(
        service.revoke(CERTIFICATE_ID, revokeDto, ACTOR_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOne', () => {
    it('should return certificate when found', async () => {
      const { service } = setupService({
        certificateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
          createQueryBuilder: vi.fn(() => ({
            leftJoinAndSelect: vi.fn().mockReturnThis(),
            where: vi.fn().mockReturnThis(),
            andWhere: vi.fn().mockReturnThis(),
            orderBy: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            offset: vi.fn().mockReturnThis(),
            getOne: vi.fn().mockResolvedValue(buildCertificate()),
          })),
        },
      });

      const result = await service.findOne(CERTIFICATE_ID, ACTOR_ID, 'certificates.read');

      expect(result.id).toBe(CERTIFICATE_ID);
      expect(result.certificateNumber).toBe('CERT-2026-00001');
    });

    it('should throw NotFoundException when not found', async () => {
      const { service } = setupService({
        certificateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
        },
      });

      await expect(
        service.findOne(CERTIFICATE_ID, ACTOR_ID, 'certificates.read'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
