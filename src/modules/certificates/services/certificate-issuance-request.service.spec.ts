import { NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { CertificateIssuanceRequestService } from './certificate-issuance-request.service.js';
import { CertificateIssuanceRequest } from '../entities/certificate-issuance-request.entity.js';
import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CreateIssuanceRequestDto } from '../dto/create-issuance-request.dto.js';
import { ApproveIssuanceRequestDto } from '../dto/approve-issuance-request.dto.js';
import { RejectIssuanceRequestDto } from '../dto/reject-issuance-request.dto.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const ENROLLMENT_ID = '55555555-5555-4555-8555-555555555555';
const REQUESTER_ID = '22222222-2222-4222-8222-222222222222';
const REVIEWER_ID = '33333333-3333-4333-8333-333333333333';

function buildRequest(overrides: Record<string, unknown> = {}): CertificateIssuanceRequest {
  return {
    id: REQUEST_ID,
    enrollmentId: ENROLLMENT_ID,
    certificateType: CertificateType.COURSE_COMPLETION,
    status: CertificateIssuanceRequestStatus.PENDING,
    requestedBy: REQUESTER_ID,
    requestedAt: new Date('2026-12-21T09:00:00.000Z'),
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    certificateId: null,
    ...overrides,
  } as CertificateIssuanceRequest;
}

function setupService(overrides: {
  requestRepository?: Record<string, unknown>;
  enrollmentRepository?: Record<string, unknown>;
  userRepository?: Record<string, unknown>;
} = {}) {
  const requestRepository = {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn((_entity: unknown, input: unknown) => input),
    save: vi.fn(async (_entity: unknown, input: unknown) => input),
    ...(overrides.requestRepository ?? {}),
  } as unknown as Repository<CertificateIssuanceRequest>;

  const enrollmentRepository = {
    findOne: vi.fn(),
    ...(overrides.enrollmentRepository ?? {}),
  } as unknown as Repository<Enrollment>;

  const userRepository = {
    findOne: vi.fn(),
    ...(overrides.userRepository ?? {}),
  } as unknown as Repository<User>;

  let managerFindOne: ReturnType<typeof vi.fn>;

  const dataSource = {
    transaction: vi.fn(async (callback: (m: any) => unknown) => {
      managerFindOne = vi.fn();
      const manager = {
        findOne: managerFindOne,
        save: vi.fn(async (_entity: unknown, input: unknown) => input),
        create: vi.fn((_entity: unknown, input: unknown) => input),
      };
      return callback(manager);
    }),
  } as any;

  const certificateEligibilityService = {
    checkEligibility: vi.fn().mockResolvedValue({
      eligible: true,
      enrollmentId: ENROLLMENT_ID,
      certificateType: CertificateType.COURSE_COMPLETION,
      reasons: [],
    }),
  };

  const dataScopeService = {
    requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
  };

  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };

  const service = new CertificateIssuanceRequestService(
    requestRepository,
    enrollmentRepository,
    userRepository,
    dataSource,
    certificateEligibilityService as any,
    dataScopeService as any,
    auditLogsService as any,
  );

  return {
    service,
    requestRepository,
    enrollmentRepository,
    userRepository,
    dataSource,
    certificateEligibilityService,
    dataScopeService,
    auditLogsService,
    getManagerFindOne: () => managerFindOne,
  };
}

describe('CertificateIssuanceRequestService', () => {
  describe('createRequest', () => {
    const dto: CreateIssuanceRequestDto = {
      enrollmentId: ENROLLMENT_ID,
      certificateType: CertificateType.COURSE_COMPLETION,
    };

    it('should create a PENDING issuance request', async () => {
      const {
        service,
        enrollmentRepository,
        certificateEligibilityService,
        requestRepository,
        auditLogsService,
      } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        { id: ENROLLMENT_ID } as Enrollment,
      );
      (requestRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await service.createRequest(dto, REQUESTER_ID, {
        ipAddress: null,
        userAgent: null,
        requestId: null,
      });

      expect(result.status).toBe(CertificateIssuanceRequestStatus.PENDING);
      expect(result.enrollmentId).toBe(ENROLLMENT_ID);
      expect(certificateEligibilityService.checkEligibility).toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalled();
    });

    it('should throw NotFoundException when enrollment not found', async () => {
      const { service, enrollmentRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        null,
      );

      await expect(
        service.createRequest(dto, REQUESTER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when pending request already exists', async () => {
      const { service, enrollmentRepository, requestRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        { id: ENROLLMENT_ID } as Enrollment,
      );
      (requestRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildRequest(),
      );

      await expect(
        service.createRequest(dto, REQUESTER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException when student is not eligible', async () => {
      const { service, enrollmentRepository, certificateEligibilityService } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        { id: ENROLLMENT_ID } as Enrollment,
      );
      (certificateEligibilityService.checkEligibility as ReturnType<typeof vi.fn>).mockResolvedValue({
        eligible: false,
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
        reasons: [{ code: 'BATCH_NOT_COMPLETED', message: 'Batch not completed' }],
      });

      await expect(
        service.createRequest(dto, REQUESTER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('approve', () => {
    const dto: ApproveIssuanceRequestDto = {};

    it('should approve a pending request', async () => {
      const { service, dataSource, auditLogsService } = setupService();

      (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (callback: (m: any) => unknown) => {
          const manager = {
            findOne: vi.fn().mockResolvedValue(buildRequest()),
            save: vi.fn(async (_entity: unknown, input: unknown) => input),
            create: vi.fn((_entity: unknown, input: unknown) => input),
          };
          return callback(manager);
        },
      );

      const result = await service.approve(
        REQUEST_ID,
        dto,
        REVIEWER_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.status).toBe(CertificateIssuanceRequestStatus.APPROVED);
      expect(result.reviewedBy).toBe(REVIEWER_ID);
      expect(auditLogsService.record).toHaveBeenCalled();
    });

    it('should throw NotFoundException when request not found', async () => {
      const { service, dataSource } = setupService();

      // Replace transaction entirely to return null from manager.findOne
      (dataSource as any).transaction = vi.fn(async (callback: (m: any) => unknown) => {
        const manager = {
          findOne: vi.fn().mockResolvedValue(null),
          save: vi.fn(async (_entity: unknown, input: unknown) => input),
          create: vi.fn((_entity: unknown, input: unknown) => input),
        };
        return callback(manager);
      });

      await expect(
        service.approve(REQUEST_ID, dto, REVIEWER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when request is not pending', async () => {
      const { service, dataSource } = setupService();

      (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (callback: (m: any) => unknown) => {
          const manager = {
            findOne: vi.fn().mockResolvedValue(
              buildRequest({ status: CertificateIssuanceRequestStatus.APPROVED }),
            ),
            save: vi.fn(async (_entity: unknown, input: unknown) => input),
            create: vi.fn((_entity: unknown, input: unknown) => input),
          };
          return callback(manager);
        },
      );

      await expect(
        service.approve(REQUEST_ID, dto, REVIEWER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw ConflictException when requester self-approves', async () => {
      const { service, dataSource } = setupService();

      (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (callback: (m: any) => unknown) => {
          const manager = {
            findOne: vi.fn().mockResolvedValue(
              buildRequest({ requestedBy: REVIEWER_ID }),
            ),
            save: vi.fn(async (_entity: unknown, input: unknown) => input),
            create: vi.fn((_entity: unknown, input: unknown) => input),
          };
          return callback(manager);
        },
      );

      await expect(
        service.approve(REQUEST_ID, dto, REVIEWER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('reject', () => {
    const dto: RejectIssuanceRequestDto = {
      reason: 'Student did not complete required assessments.',
    };

    it('should reject a pending request', async () => {
      const { service, dataSource, auditLogsService } = setupService();

      (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (callback: (m: any) => unknown) => {
          const manager = {
            findOne: vi.fn().mockResolvedValue(buildRequest()),
            save: vi.fn(async (_entity: unknown, input: unknown) => input),
            create: vi.fn((_entity: unknown, input: unknown) => input),
          };
          return callback(manager);
        },
      );

      const result = await service.reject(
        REQUEST_ID,
        dto,
        REVIEWER_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      );

      expect(result.status).toBe(CertificateIssuanceRequestStatus.REJECTED);
      expect(result.reviewedBy).toBe(REVIEWER_ID);
      expect(result.rejectionReason).toBe(dto.reason);
      expect(auditLogsService.record).toHaveBeenCalled();
    });

    it('should throw ConflictException when request is not pending', async () => {
      const { service, dataSource } = setupService();

      (dataSource.transaction as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (callback: (m: any) => unknown) => {
          const manager = {
            findOne: vi.fn().mockResolvedValue(
              buildRequest({ status: CertificateIssuanceRequestStatus.REJECTED }),
            ),
            save: vi.fn(async (_entity: unknown, input: unknown) => input),
            create: vi.fn((_entity: unknown, input: unknown) => input),
          };
          return callback(manager);
        },
      );

      await expect(
        service.reject(REQUEST_ID, dto, REVIEWER_ID, {
          ipAddress: null,
          userAgent: null,
          requestId: null,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('markAsIssued', () => {
    it('should mark an approved request as issued', async () => {
      const { service, requestRepository } = setupService();

      (requestRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildRequest({ status: CertificateIssuanceRequestStatus.APPROVED }),
      );
      (requestRepository.save as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildRequest({ status: CertificateIssuanceRequestStatus.ISSUED, certificateId: 'certificate-id-123' }),
      );

      const result = await service.markAsIssued(
        REQUEST_ID,
        'certificate-id-123',
        REQUESTER_ID,
      );

      expect(result.status).toBe(CertificateIssuanceRequestStatus.ISSUED);
      expect(result.certificateId).toBe('certificate-id-123');
    });

    it('should throw ConflictException when request is not approved', async () => {
      const { service, requestRepository } = setupService();

      (requestRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildRequest({ status: CertificateIssuanceRequestStatus.PENDING }),
      );

      await expect(
        service.markAsIssued(REQUEST_ID, 'cert-id', REQUESTER_ID),
      ).rejects.toThrow(ConflictException);
    });
  });
});
