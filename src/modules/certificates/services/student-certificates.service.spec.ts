import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { StudentCertificatesService } from './student-certificates.service.js';
import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { Student } from '../../students/entities/student.entity.js';

const USER_ID = 'user-id-123';
const STUDENT_ID = 'student-id-123';
const CERTIFICATE_ID = 'cert-id-123';

function buildStudent(overrides: Record<string, unknown> = {}): Student {
  return {
    id: STUDENT_ID,
    userId: USER_ID,
    firstName: 'Norm',
    lastName: 'Soklim',
    ...overrides,
  } as Student;
}

function buildCertificate(overrides: Record<string, unknown> = {}): Certificate {
  return {
    id: CERTIFICATE_ID,
    certificateNumber: 'CERT-2026-00001',
    certificateType: CertificateType.COURSE_COMPLETION,
    studentId: STUDENT_ID,
    studentNameSnapshot: 'Norm Soklim',
    courseTitleSnapshot: 'Full Stack Web Development',
    batchCodeSnapshot: 'BATCH-2026-001',
    completionDate: new Date('2026-12-18'),
    issuedAt: new Date('2026-12-21T09:00:00.000Z'),
    status: CertificateStatus.ISSUED,
    pdfUrl: 'certificates/CERT-2026-00001.pdf',
    expiresAt: null,
    ...overrides,
  } as Certificate;
}

function setupService(overrides: {
  studentRepository?: Record<string, unknown>;
  certificateRepository?: Record<string, unknown>;
} = {}) {
  const studentRepository = {
    findOne: vi.fn(),
    ...(overrides.studentRepository ?? {}),
  } as unknown as Repository<Student>;

  const certificateRepository = {
    findOne: vi.fn(),
    find: vi.fn(),
    ...(overrides.certificateRepository ?? {}),
  } as unknown as Repository<Certificate>;

  const service = new StudentCertificatesService(
    certificateRepository,
    studentRepository,
  );

  return {
    service,
    studentRepository,
    certificateRepository,
  };
}

describe('StudentCertificatesService', () => {
  describe('getMyCertificates', () => {
    it('should return the student certificates', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.find as ReturnType<typeof vi.fn>).mockResolvedValue([
        buildCertificate(),
      ]);

      const result = await service.getMyCertificates(USER_ID);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0].certificateNumber).toBe('CERT-2026-00001');
      expect(result.items[0].hasPdf).toBe(true);
    });

    it('should throw NotFoundException when student not found', async () => {
      const { service, studentRepository } = setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        null,
      );

      await expect(service.getMyCertificates(USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return empty list when no certificates', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.find as ReturnType<typeof vi.fn>).mockResolvedValue(
        [],
      );

      const result = await service.getMyCertificates(USER_ID);

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  describe('getMyCertificate', () => {
    it('should return the certificate for the student', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate(),
      );

      const result = await service.getMyCertificate(USER_ID, CERTIFICATE_ID);

      expect(result.id).toBe(CERTIFICATE_ID);
      expect(result.certificateNumber).toBe('CERT-2026-00001');
      expect(result.studentName).toBe('Norm Soklim');
      expect(result.courseName).toBe('Full Stack Web Development');
      expect(result.hasPdf).toBe(true);
    });

    it('should throw NotFoundException when certificate not found for student', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        null,
      );

      await expect(
        service.getMyCertificate(USER_ID, CERTIFICATE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when certificate belongs to another student', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(({ where }: { where: Record<string, unknown> }) => {
          if (where.studentId === STUDENT_ID) {
            return Promise.resolve(null);
          }
          return Promise.resolve(buildCertificate({ studentId: 'other-student-id' }));
        });

      await expect(
        service.getMyCertificate(USER_ID, CERTIFICATE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getCertificatePdfKey', () => {
    it('should return the PDF key for an owned certificate', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate(),
      );

      const result = await service.getCertificatePdfKey(USER_ID, CERTIFICATE_ID);

      expect(result.pdfUrl).toBe('certificates/CERT-2026-00001.pdf');
    });

    it('should throw NotFoundException when certificate has no PDF', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCertificate({ pdfUrl: null }),
      );

      await expect(
        service.getCertificatePdfKey(USER_ID, CERTIFICATE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when certificate not found', async () => {
      const { service, studentRepository, certificateRepository } =
        setupService();

      (studentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildStudent(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        null,
      );

      await expect(
        service.getCertificatePdfKey(USER_ID, CERTIFICATE_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
