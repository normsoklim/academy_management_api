import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';

import { Certificate } from '../entities/certificate.entity.js';
import { CertificateStatusHistory } from '../entities/certificate-status-history.entity.js';
import { CertificateTemplate } from '../entities/certificate-template.entity.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateEligibilityResult } from '../interfaces/certificate-eligibility-result.interface.js';
import { IssuanceRequestResult } from '../interfaces/issuance-request-result.interface.js';
import { IssueCertificateDto } from '../dto/issue-certificate.dto.js';
import { QueryCertificateDto } from '../dto/query-certificate.dto.js';
import { RevokeCertificateDto } from '../dto/revoke-certificate.dto.js';
import { CheckCertificateEligibilityDto } from '../dto/check-certificate-eligibility.dto.js';
import { CertificateIdentifierService } from './certificate-identifier.service.js';
import { CertificateEligibilityService } from './certificate-eligibility.service.js';
import { CertificateIssuanceRequestService } from './certificate-issuance-request.service.js';
import { CertificatePdfService } from './certificate-pdf.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../../common/request-info.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';

const AUDIT_ENTITY_TYPE = 'CERTIFICATE';

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export interface IssueResult {
  certificate: Certificate;
  pdfUrl: string;
}

@Injectable()
export class CertificatesService {
  constructor(
    @InjectRepository(Certificate)
    private readonly certificateRepository: Repository<Certificate>,
    @InjectRepository(CertificateStatusHistory)
    private readonly statusHistoryRepository: Repository<CertificateStatusHistory>,
    @InjectRepository(CertificateTemplate)
    private readonly templateRepository: Repository<CertificateTemplate>,
    private readonly dataSource: DataSource,
    private readonly certificateIdentifierService: CertificateIdentifierService,
    private readonly certificateEligibilityService: CertificateEligibilityService,
    private readonly certificateIssuanceRequestService: CertificateIssuanceRequestService,
    private readonly certificatePdfService: CertificatePdfService,
    private readonly dataScopeService: DataScopeService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async checkEligibility(
    dto: CheckCertificateEligibilityDto,
    actorUserId: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<CertificateEligibilityResult> {
    return this.certificateEligibilityService.checkEligibility(dto);
  }

  async issue(
    dto: IssueCertificateDto,
    issuedBy: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<IssuanceRequestResult> {
    // Delegate to the issuance request service which handles eligibility
    // checking, duplicate prevention, and request creation in a transaction.
    return this.certificateIssuanceRequestService.createRequest(
      {
        enrollmentId: dto.enrollmentId,
        certificateType: dto.certificateType,
      },
      issuedBy,
      requestInfo,
    );
  }

  async findAll(
    dto: QueryCertificateDto,
    actorUserId: string,
    permissionCode: string,
  ): Promise<{ data: Certificate[]; total: number }> {
    const scope = await this.dataScopeService.requireScope(actorUserId, permissionCode);

    const queryBuilder = this.certificateRepository
      .createQueryBuilder('certificate')
      .leftJoinAndSelect('certificate.student', 'student')
      .leftJoinAndSelect('certificate.course', 'course')
      .leftJoinAndSelect('certificate.batch', 'batch')
      .leftJoinAndSelect('certificate.template', 'template')
      .where('certificate.deletedAt IS NULL');

    if (dto.studentId) {
      queryBuilder.andWhere('certificate.studentId = :studentId', { studentId: dto.studentId });
    }

    if (dto.courseId) {
      queryBuilder.andWhere('certificate.courseId = :courseId', { courseId: dto.courseId });
    }

    if (dto.batchId) {
      queryBuilder.andWhere('certificate.batchId = :batchId', { batchId: dto.batchId });
    }

    if (dto.enrollmentId) {
      queryBuilder.andWhere('certificate.enrollmentId = :enrollmentId', { enrollmentId: dto.enrollmentId });
    }

    if (dto.certificateType) {
      queryBuilder.andWhere('certificate.certificateType = :certificateType', { certificateType: dto.certificateType });
    }

    if (dto.status) {
      queryBuilder.andWhere('certificate.status = :status', { status: dto.status });
    }

    if (dto.search) {
      queryBuilder.andWhere(
        '(certificate.certificateNumber ILIKE :search OR certificate.studentNameSnapshot ILIKE :search OR certificate.courseTitleSnapshot ILIKE :search)',
        { search: `%${dto.search}%` },
      );
    }

    // Apply data scope
    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('certificate.studentId IN (SELECT id FROM students WHERE user_id = :userId)', { userId: actorUserId });
    }

    if (scope === DataScope.ASSIGNED) {
      // Trainer assigned-batch scope: only certificates for batches assigned to this trainer.
      // The trainer-batch assignment relationship is not yet implemented in this codebase,
      // so no certificates are returned until trainer-batch assignments exist.
      queryBuilder.andWhere('1 = 0');
    }

    const [data, total] = await queryBuilder
      .orderBy('certificate.createdAt', 'DESC')
      .limit(dto.limit ?? 10)
      .offset(((dto.page ?? 1) - 1) * (dto.limit ?? 10))
      .getManyAndCount();

    return { data, total };
  }

  async findOne(id: string, actorUserId: string, permissionCode: string): Promise<Certificate> {
    const scope = await this.dataScopeService.requireScope(actorUserId, permissionCode);

    const queryBuilder = this.certificateRepository
      .createQueryBuilder('certificate')
      .leftJoinAndSelect('certificate.student', 'student')
      .leftJoinAndSelect('certificate.course', 'course')
      .leftJoinAndSelect('certificate.batch', 'batch')
      .leftJoinAndSelect('certificate.template', 'template')
      .where('certificate.id = :id', { id })
      .andWhere('certificate.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('certificate.studentId IN (SELECT id FROM students WHERE user_id = :userId)', { userId: actorUserId });
    }

    if (scope === DataScope.ASSIGNED) {
      queryBuilder.andWhere('1 = 0');
    }

    const certificate = await queryBuilder.getOne();

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    return certificate;
  }

  async revoke(
    id: string,
    dto: RevokeCertificateDto,
    revokedBy: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<Certificate> {
    return this.dataSource.transaction(async (manager) => {
      const certificate = await manager.findOne(Certificate, {
        where: { id, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!certificate) {
        throw new NotFoundException('Certificate not found.');
      }

      if (certificate.status === CertificateStatus.REVOKED) {
        throw new ConflictException('Certificate is already revoked.');
      }

      const oldStatus = certificate.status;

      certificate.status = CertificateStatus.REVOKED;
      certificate.revokedAt = new Date();
      certificate.revokedBy = revokedBy;
      certificate.revocationReason = dto.reason;
      certificate.updatedBy = revokedBy;

      const savedCertificate = await manager.save(Certificate, certificate);

      // Create status history
      const history = manager.create(CertificateStatusHistory, {
        certificateId: savedCertificate.id,
        oldStatus,
        newStatus: CertificateStatus.REVOKED,
        reason: dto.reason,
        changedBy: revokedBy,
      });

      await manager.save(CertificateStatusHistory, history);

      // Record audit log
      await this.auditLogsService.record(
        {
          actorUserId: revokedBy,
          action: 'certificate.revoked',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedCertificate.id,
          description: `Certificate ${savedCertificate.certificateNumber} revoked. Reason: ${dto.reason}`,
          oldValues: { status: oldStatus },
          newValues: {
            status: CertificateStatus.REVOKED,
            revokedAt: certificate.revokedAt,
            revocationReason: dto.reason,
          },
          metadata: {
            certificateNumber: savedCertificate.certificateNumber,
            studentId: savedCertificate.studentId,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedCertificate;
    });
  }

  async getHistory(certificateId: string): Promise<CertificateStatusHistory[]> {
    const certificate = await this.certificateRepository.findOne({
      where: { id: certificateId, deletedAt: IsNull() },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found.');
    }

    return this.statusHistoryRepository.find({
      where: { certificateId },
      order: { createdAt: 'ASC' },
    });
  }

  async getPdfUrl(certificateId: string): Promise<{ pdfUrl: string }> {
    const certificate = await this.certificateRepository.findOne({
      where: { id: certificateId, deletedAt: IsNull() },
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

  private generateVerificationCode(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Buffer.from(bytes).toString('base64url');
  }
}
