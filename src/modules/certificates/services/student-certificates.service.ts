import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';

import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { Student } from '../../students/entities/student.entity.js';

@Injectable()
export class StudentCertificatesService {
  constructor(
    @InjectRepository(Certificate)
    private readonly certificateRepository: Repository<Certificate>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  private async getStudentId(userId: string): Promise<string> {
    const student = await this.studentRepository.findOne({
      where: { userId },
      select: { id: true },
    });

    if (!student) {
      throw new NotFoundException('Student profile not found.');
    }

    return student.id;
  }

  async getMyCertificates(userId: string): Promise<{
    items: Array<{
      id: string;
      certificateNumber: string;
      certificateType: string;
      courseName: string;
      batchCode: string | null;
      completionDate: string;
      issuedAt: Date;
      status: string;
      expiresAt: Date | null;
      hasPdf: boolean;
    }>;
    total: number;
  }> {
    const studentId = await this.getStudentId(userId);

    const certificates = await this.certificateRepository.find({
      where: {
        studentId,
        status: CertificateStatus.ISSUED,
        deletedAt: IsNull(),
      },
      select: {
        id: true,
        certificateNumber: true,
        certificateType: true,
        courseTitleSnapshot: true,
        batchCodeSnapshot: true,
        completionDate: true,
        issuedAt: true,
        status: true,
        expiresAt: true,
        pdfUrl: true,
      },
      order: { issuedAt: 'DESC' },
    });

    return {
      items: certificates.map((certificate) => ({
        id: certificate.id,
        certificateNumber: certificate.certificateNumber,
        certificateType: certificate.certificateType,
        courseName: certificate.courseTitleSnapshot,
        batchCode: certificate.batchCodeSnapshot,
        completionDate: certificate.completionDate
          ? certificate.completionDate.toISOString().slice(0, 10)
          : '',
        issuedAt: certificate.issuedAt,
        status: certificate.status,
        expiresAt: certificate.expiresAt,
        hasPdf: Boolean(certificate.pdfUrl),
      })),
      total: certificates.length,
    };
  }

  async getMyCertificate(
    userId: string,
    certificateId: string,
  ): Promise<{
    id: string;
    certificateNumber: string;
    certificateType: string;
    studentName: string;
    courseName: string;
    batchCode: string | null;
    completionDate: string;
    issuedAt: Date;
    status: string;
    expiresAt: Date | null;
    hasPdf: boolean;
  }> {
    const studentId = await this.getStudentId(userId);

    const certificate = await this.certificateRepository.findOne({
      where: {
        id: certificateId,
        studentId,
        status: CertificateStatus.ISSUED,
        deletedAt: IsNull(),
      },
      select: {
        id: true,
        certificateNumber: true,
        certificateType: true,
        studentNameSnapshot: true,
        courseTitleSnapshot: true,
        batchCodeSnapshot: true,
        completionDate: true,
        issuedAt: true,
        expiresAt: true,
        status: true,
        pdfUrl: true,
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    return {
      id: certificate.id,
      certificateNumber: certificate.certificateNumber,
      certificateType: certificate.certificateType,
      studentName: certificate.studentNameSnapshot,
      courseName: certificate.courseTitleSnapshot,
      batchCode: certificate.batchCodeSnapshot,
      completionDate: certificate.completionDate
        ? certificate.completionDate.toISOString().slice(0, 10)
        : '',
      issuedAt: certificate.issuedAt,
      expiresAt: certificate.expiresAt,
      status: certificate.status,
      hasPdf: Boolean(certificate.pdfUrl),
    };
  }

  async getCertificatePdfKey(
    userId: string,
    certificateId: string,
  ): Promise<{ pdfUrl: string }> {
    const studentId = await this.getStudentId(userId);

    const certificate = await this.certificateRepository.findOne({
      where: {
        id: certificateId,
        studentId,
        status: CertificateStatus.ISSUED,
        deletedAt: IsNull(),
      },
      select: {
        id: true,
        pdfUrl: true,
        status: true,
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    if (!certificate.pdfUrl) {
      throw new NotFoundException('PDF not available for this certificate.');
    }

    return { pdfUrl: certificate.pdfUrl };
  }
}
