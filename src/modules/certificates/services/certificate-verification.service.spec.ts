import type { Repository } from 'typeorm';

import { CertificateVerificationService } from './certificate-verification.service.js';
import { VerificationCodeValidationService } from './verification-code-validation.service.js';
import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateVerificationStatus } from '../enums/certificate-verification-status.enum.js';
import { PublicCertificateVerificationResult } from '../interfaces/public-certificate-verification.interface.js';

const VALID_VERIFICATION_CODE = 'a8f3c91d3b7e5f2a9c4d6e8b1f3a5c7d9e0b2a4c6d8f0a2b4c6d8f0a2b4c6d8a';
const INVALID_FORMAT_CODE = 'invalid-code';

function buildCertificate(overrides: Record<string, unknown> = {}): Certificate {
  return {
    id: 'cert-id-123',
    certificateNumber: 'CERT-2026-00001',
    verificationCode: VALID_VERIFICATION_CODE,
    studentId: 'student-id',
    enrollmentId: 'enrollment-id',
    courseId: 'course-id',
    templateId: 'template-id',
    templateVersion: 1,
    templateSnapshot: null,
    certificateType: CertificateType.COURSE_COMPLETION,
    studentNameSnapshot: 'Norm Soklim',
    courseTitleSnapshot: 'Full Stack Web Development',
    batchCodeSnapshot: 'BATCH-2026-001',
    completionDate: new Date('2026-12-18'),
    issuedAt: new Date('2026-12-21T09:00:00.000Z'),
    issuedBy: 'issuer-id',
    status: CertificateStatus.ISSUED,
    pdfUrl: 'certificates/CERT-2026-00001.pdf',
    expiresAt: null,
    revokedAt: null,
    revokedBy: null,
    revocationReason: null,
    createdBy: 'issuer-id',
    updatedBy: 'issuer-id',
    createdAt: new Date('2026-12-21T09:00:00.000Z'),
    updatedAt: new Date('2026-12-21T09:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  } as Certificate;
}

function setupService(overrides: {
  certificateRepository?: Record<string, unknown>;
} = {}) {
  const certificateRepository = {
    findOne: vi.fn(),
    ...(overrides.certificateRepository ?? {}),
  } as unknown as Repository<Certificate>;

  const service = new CertificateVerificationService(
    certificateRepository,
    { validate: vi.fn() } as any,
  );

  return {
    service,
    certificateRepository,
  };
}

describe('CertificateVerificationService', () => {
  describe('verify', () => {
    it('should return VALID for an issued certificate', async () => {
      const { service, certificateRepository } = setupService();

      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate({ status: CertificateStatus.ISSUED }),
      );

      const result = await service.verify(VALID_VERIFICATION_CODE);

      expect(result.valid).toBe(true);
      expect(result.status).toBe(CertificateVerificationStatus.VALID);
      expect(result.certificate).toMatchObject({
        certificateNumber: 'CERT-2026-00001',
        certificateType: CertificateType.COURSE_COMPLETION,
        studentName: 'Norm Soklim',
        courseName: 'Full Stack Web Development',
        batchCode: 'BATCH-2026-001',
        completionDate: '2026-12-18',
        expiresAt: null,
      });
    });

    it('should return REVOKED for a revoked certificate', async () => {
      const { service, certificateRepository } = setupService();

      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate({ status: CertificateStatus.REVOKED }),
      );

      const result = await service.verify(VALID_VERIFICATION_CODE);

      expect(result.valid).toBe(false);
      expect(result.status).toBe(CertificateVerificationStatus.REVOKED);
      expect(result.certificate).toMatchObject({
        certificateNumber: 'CERT-2026-00001',
        studentName: 'Norm Soklim',
        courseName: 'Full Stack Web Development',
      });
    });

    it('should return EXPIRED for an expired certificate', async () => {
      const { service, certificateRepository } = setupService();

      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate({
          status: CertificateStatus.ISSUED,
          expiresAt: new Date('2020-01-01T00:00:00.000Z'),
        }),
      );

      const result = await service.verify(VALID_VERIFICATION_CODE);

      expect(result.valid).toBe(false);
      expect(result.status).toBe(CertificateVerificationStatus.EXPIRED);
      expect(result.certificate).toMatchObject({
        certificateNumber: 'CERT-2026-00001',
      });
    });

    it('should return NOT_FOUND for unknown verification code', async () => {
      const { service, certificateRepository } = setupService();

      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        null,
      );

      const result = await service.verify(VALID_VERIFICATION_CODE);

      expect(result.valid).toBe(false);
      expect(result.status).toBe(CertificateVerificationStatus.NOT_FOUND);
      expect(result.certificate).toBeNull();
    });

    it('should not expose private student information', async () => {
      const { service, certificateRepository } = setupService();

      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate({ status: CertificateStatus.ISSUED }),
      );

      const result = await service.verify(VALID_VERIFICATION_CODE);

      expect(result.certificate).not.toHaveProperty('email');
      expect(result.certificate).not.toHaveProperty('phone');
      expect(result.certificate).not.toHaveProperty('studentId');
      expect(result.certificate).not.toHaveProperty('enrollmentId');
      expect(result.certificate).not.toHaveProperty('pdfUrl');
    });
  });
});

describe('VerificationCodeValidationService', () => {
  it('should accept valid 64-character hex code', () => {
    const service = new VerificationCodeValidationService();
    expect(() => service.validate(VALID_VERIFICATION_CODE)).not.toThrow();
  });

  it('should reject invalid format code', () => {
    const service = new VerificationCodeValidationService();
    expect(() => service.validate(INVALID_FORMAT_CODE)).toThrow(
      'Invalid verification code format.',
    );
  });

  it('should reject empty code', () => {
    const service = new VerificationCodeValidationService();
    expect(() => service.validate('')).toThrow(
      'Invalid verification code format.',
    );
  });

  it('should reject code with non-hex characters', () => {
    const service = new VerificationCodeValidationService();
    expect(() => service.validate('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz')).toThrow(
      'Invalid verification code format.',
    );
  });
});
