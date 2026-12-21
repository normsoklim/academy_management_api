import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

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
import {
  CertificateEligibilityReason,
  CertificateEligibilityResult,
} from '../interfaces/certificate-eligibility-result.interface.js';

const SUPPORTED_CERTIFICATE_TYPES: CertificateType[] = [
  CertificateType.COURSE_COMPLETION,
  CertificateType.TRAINING_COMPLETION,
];

@Injectable()
export class CertificateEligibilityService {
  constructor(
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,
    @InjectRepository(Certificate)
    private readonly certificateRepository: Repository<Certificate>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,
  ) {}

  async checkEligibility(
    dto: CheckCertificateEligibilityDto,
  ): Promise<CertificateEligibilityResult> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id: dto.enrollmentId },
      relations: { student: true, batch: true },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    const reasons: CertificateEligibilityReason[] = [];

    // 1. Check student status against academy policy
    if (!enrollment.student) {
      reasons.push({
        code: 'STUDENT_NOT_FOUND',
        message: 'The enrollment student could not be found.',
      });
    } else if (enrollment.student.status !== StudentStatus.ACTIVE) {
      reasons.push({
        code: 'STUDENT_NOT_ELIGIBLE',
        message: `Student status is "${enrollment.student.status}". Only active students are eligible for certificates.`,
      });
    }

    // 2. Check certificate type is supported in the first release
    if (!SUPPORTED_CERTIFICATE_TYPES.includes(dto.certificateType)) {
      reasons.push({
        code: 'CERTIFICATE_TYPE_NOT_SUPPORTED',
        message: `Certificate type "${dto.certificateType}" is not supported yet.`,
      });
    }

    // 3. Load course through batch if batch exists
    let course: Course | null = null;
    if (enrollment.batch) {
      course = await this.courseRepository.findOne({
        where: { id: enrollment.batch.courseId },
      });
    }

    // 4. Check course supports certificate issuance
    if (!course) {
      reasons.push({
        code: 'COURSE_NOT_FOUND',
        message: 'The enrollment course could not be found.',
      });
    }

    // 5. Check batch completion requirement
    if (!enrollment.batch) {
      reasons.push({
        code: 'BATCH_NOT_FOUND',
        message: 'The enrollment batch could not be found.',
      });
    } else if (enrollment.batch.status !== BatchStatus.COMPLETED) {
      reasons.push({
        code: 'BATCH_NOT_COMPLETED',
        message: 'The batch has not been completed.',
      });
    }

    // 6. Check enrollment completion status
    if (enrollment.status !== EnrollmentStatus.COMPLETED) {
      reasons.push({
        code: 'ENROLLMENT_NOT_COMPLETED',
        message: `Enrollment status is "${enrollment.status}". Enrollment must be completed.`,
      });
    }

    // 7. Prevent duplicate issuance (including revoked certificates)
    const existingCertificate =
      await this.certificateRepository.findOne({
        where: { enrollmentId: enrollment.id },
      });

    if (existingCertificate) {
      reasons.push({
        code: 'CERTIFICATE_ALREADY_EXISTS',
        message:
          'A certificate has already been issued for this enrollment.',
      });
    }

    return {
      eligible: reasons.length === 0,
      enrollmentId: enrollment.id,
      certificateType: dto.certificateType,
      reasons,
    };
  }
}
