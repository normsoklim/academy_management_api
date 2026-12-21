import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { CertificateEligibilityService } from './certificate-eligibility.service.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../../students/entities/student.entity.js';
import { StudentStatus } from '../../students/enums/student-status.enum.js';
import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { BatchStatus } from '../../batches/enums/batch-status.enum.js';
import { Certificate } from '../entities/certificate.entity.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CheckCertificateEligibilityDto } from '../dto/check-certificate-eligibility.dto.js';
import { CertificateEligibilityResult } from '../interfaces/certificate-eligibility-result.interface.js';

const ENROLLMENT_ID = '55555555-5555-4555-8555-555555555555';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const COURSE_ID = '66666666-6666-4666-8666-666666666666';
const BATCH_ID = '77777777-7777-4777-8777-777777777777';

function buildEnrollment(overrides: Record<string, unknown> = {}): Enrollment {
  return {
    id: ENROLLMENT_ID,
    studentId: STUDENT_ID,
    batchId: BATCH_ID,
    status: EnrollmentStatus.COMPLETED,
    student: {
      id: STUDENT_ID,
      status: StudentStatus.ACTIVE,
    } as Student,
    batch: {
      id: BATCH_ID,
      courseId: COURSE_ID,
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

function setupService(overrides: {
  enrollmentRepository?: Record<string, unknown>;
  certificateRepository?: Record<string, unknown>;
  studentRepository?: Record<string, unknown>;
  courseRepository?: Record<string, unknown>;
  batchRepository?: Record<string, unknown>;
} = {}) {
  const enrollmentRepository = {
    findOne: vi.fn(),
    ...(overrides.enrollmentRepository ?? {}),
  } as unknown as Repository<Enrollment>;

  const certificateRepository = {
    findOne: vi.fn(),
    ...(overrides.certificateRepository ?? {}),
  } as unknown as Repository<Certificate>;

  const studentRepository = {
    findOne: vi.fn(),
    ...(overrides.studentRepository ?? {}),
  } as unknown as Repository<Student>;

  const courseRepository = {
    findOne: vi.fn(),
    ...(overrides.courseRepository ?? {}),
  } as unknown as Repository<Course>;

  const batchRepository = {
    findOne: vi.fn(),
    ...(overrides.batchRepository ?? {}),
  } as unknown as Repository<Batch>;

  const service = new CertificateEligibilityService(
    enrollmentRepository,
    certificateRepository,
    studentRepository,
    courseRepository,
    batchRepository,
  );

  return {
    service,
    enrollmentRepository,
    certificateRepository,
    studentRepository,
    courseRepository,
    batchRepository,
  };
}

describe('CertificateEligibilityService', () => {
  describe('checkEligibility', () => {
    it('should return eligible when all requirements are met', async () => {
      const { service, enrollmentRepository, certificateRepository, courseRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (courseRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildCourse(),
      );

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      };

      const result: CertificateEligibilityResult = await service.checkEligibility(dto);

      expect(result.eligible).toBe(true);
      expect(result.enrollmentId).toBe(ENROLLMENT_ID);
      expect(result.certificateType).toBe(CertificateType.COURSE_COMPLETION);
      expect(result.reasons).toEqual([]);
    });

    it('should throw NotFoundException when enrollment does not exist', async () => {
      const { service, enrollmentRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      };

      await expect(service.checkEligibility(dto)).rejects.toThrow(NotFoundException);
    });

    it('should return ineligible when student is not active', async () => {
      const { service, enrollmentRepository, certificateRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment({
          student: { id: STUDENT_ID, status: StudentStatus.SUSPENDED } as Student,
        }),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      };

      const result = await service.checkEligibility(dto);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContainEqual(
        expect.objectContaining({ code: 'STUDENT_NOT_ELIGIBLE' }),
      );
    });

    it('should return ineligible when certificate type is not supported', async () => {
      const { service, enrollmentRepository, certificateRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.PARTICIPATION,
      };

      const result = await service.checkEligibility(dto);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContainEqual(
        expect.objectContaining({ code: 'CERTIFICATE_TYPE_NOT_SUPPORTED' }),
      );
    });

    it('should return ineligible when batch is not completed', async () => {
      const { service, enrollmentRepository, certificateRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment({
          batch: { id: BATCH_ID, courseId: COURSE_ID, status: BatchStatus.ONGOING } as Batch,
        }),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.TRAINING_COMPLETION,
      };

      const result = await service.checkEligibility(dto);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContainEqual(
        expect.objectContaining({ code: 'BATCH_NOT_COMPLETED' }),
      );
    });

    it('should return ineligible when enrollment is not completed', async () => {
      const { service, enrollmentRepository, certificateRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment({ status: EnrollmentStatus.ACTIVE }),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      };

      const result = await service.checkEligibility(dto);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContainEqual(
        expect.objectContaining({ code: 'ENROLLMENT_NOT_COMPLETED' }),
      );
    });

    it('should return ineligible when certificate already exists', async () => {
      const { service, enrollmentRepository, certificateRepository } = setupService();

      (enrollmentRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        buildEnrollment(),
      );
      (certificateRepository.findOne as ReturnType<typeof vi.fn>).mockResolvedValue(
        { id: 'cert-id', enrollmentId: ENROLLMENT_ID } as Certificate,
      );

      const dto: CheckCertificateEligibilityDto = {
        enrollmentId: ENROLLMENT_ID,
        certificateType: CertificateType.COURSE_COMPLETION,
      };

      const result = await service.checkEligibility(dto);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContainEqual(
        expect.objectContaining({ code: 'CERTIFICATE_ALREADY_EXISTS' }),
      );
    });
  });
});
