import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';

import { CertificateIssuanceRequest } from '../entities/certificate-issuance-request.entity.js';
import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CreateIssuanceRequestDto } from '../dto/create-issuance-request.dto.js';
import { ApproveIssuanceRequestDto } from '../dto/approve-issuance-request.dto.js';
import { RejectIssuanceRequestDto } from '../dto/reject-issuance-request.dto.js';
import { CertificateEligibilityService } from './certificate-eligibility.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';

const AUDIT_ENTITY_TYPE = 'CERTIFICATE_ISSUANCE_REQUEST';

export interface IssuanceRequestResult {
  id: string;
  enrollmentId: string;
  certificateType: CertificateType;
  status: CertificateIssuanceRequestStatus;
  requestedBy: string;
  requestedAt: Date;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  certificateId: string | null;
}

@Injectable()
export class CertificateIssuanceRequestService {
  constructor(
    @InjectRepository(CertificateIssuanceRequest)
    private readonly requestRepository: Repository<CertificateIssuanceRequest>,
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly certificateEligibilityService: CertificateEligibilityService,
    private readonly dataScopeService: DataScopeService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createRequest(
    dto: CreateIssuanceRequestDto,
    requestedBy: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<IssuanceRequestResult> {
    // Verify enrollment exists
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id: dto.enrollmentId },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    // Check data scope
    const scope = await this.dataScopeService.requireScope(
      requestedBy,
      'certificates.requests.create',
    );

    if (scope === DataScope.OWN) {
      const enrollmentWithStudent = await this.enrollmentRepository.findOne({
        where: { id: dto.enrollmentId },
        relations: { student: true },
      });

      if (
        !enrollmentWithStudent ||
        !enrollmentWithStudent.student ||
        enrollmentWithStudent.student.userId !== requestedBy
      ) {
        throw new BadRequestException('You can only request certificates for your own enrollment.');
      }
    }

    // Check eligibility
    const eligibility =
      await this.certificateEligibilityService.checkEligibility({
        enrollmentId: dto.enrollmentId,
        certificateType: dto.certificateType,
      });

    if (!eligibility.eligible) {
      throw new ConflictException(
        `Student is not eligible for certificate issuance: ${eligibility.reasons.map((r) => r.message).join('; ')}`,
      );
    }

    // Check for existing pending request
    const existingPending = await this.requestRepository.findOne({
      where: {
        enrollmentId: dto.enrollmentId,
        status: CertificateIssuanceRequestStatus.PENDING,
      },
    });

    if (existingPending) {
      throw new ConflictException(
        'A pending issuance request already exists for this enrollment.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const request = manager.create(CertificateIssuanceRequest, {
        enrollmentId: dto.enrollmentId,
        certificateType: dto.certificateType,
        status: CertificateIssuanceRequestStatus.PENDING,
        requestedBy,
        requestedAt: new Date(),
      });

      const savedRequest = await manager.save(CertificateIssuanceRequest, request);

      // Write audit log
      await this.auditLogsService.record(
        {
          actorUserId: requestedBy,
          action: 'certificate_issuance_request.created',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedRequest.id,
          description: `Certificate issuance request created for enrollment ${dto.enrollmentId}.`,
          newValues: {
            enrollmentId: dto.enrollmentId,
            certificateType: dto.certificateType,
            status: CertificateIssuanceRequestStatus.PENDING,
          },
          ...requestInfo,
        },
        manager,
      );

      return this.mapToResult(savedRequest);
    });
  }

  async findAll(
    actorUserId: string,
    permissionCode: string,
  ): Promise<{ data: IssuanceRequestResult[]; total: number }> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    const queryBuilder = this.requestRepository
      .createQueryBuilder('request');

    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('request.requested_by = :userId', { userId: actorUserId });
    }

    const [data, total] = await queryBuilder
      .orderBy('request.created_at', 'DESC')
      .limit(10)
      .offset(0)
      .getManyAndCount();

    return {
      data: data.map((r) => this.mapToResult(r)),
      total,
    };
  }

  async findOne(id: string): Promise<IssuanceRequestResult> {
    const request = await this.requestRepository.findOne({
      where: { id },
    });

    if (!request) {
      throw new NotFoundException('Issuance request not found.');
    }

    return this.mapToResult(request);
  }

  async approve(
    id: string,
    dto: ApproveIssuanceRequestDto,
    reviewerId: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<IssuanceRequestResult> {
    return this.dataSource.transaction(async (manager) => {
      // Lock the request row for concurrent safety
      const request = await manager.findOne(CertificateIssuanceRequest, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!request) {
        throw new NotFoundException('Issuance request not found.');
      }

      if (request.status !== CertificateIssuanceRequestStatus.PENDING) {
        throw new ConflictException(
          'This request is no longer pending.',
        );
      }

      // Prevent self-approval
      if (request.requestedBy === reviewerId) {
        throw new ConflictException('You cannot approve your own issuance request.');
      }

      // Recheck eligibility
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

      request.status = CertificateIssuanceRequestStatus.APPROVED;
      request.reviewedBy = reviewerId;
      request.reviewedAt = new Date();

      const savedRequest = await manager.save(CertificateIssuanceRequest, request);

      // Write audit log
      await this.auditLogsService.record(
        {
          actorUserId: reviewerId,
          action: 'certificate_issuance_request.approved',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedRequest.id,
          description: `Certificate issuance request ${savedRequest.id} approved.`,
          oldValues: { status: CertificateIssuanceRequestStatus.PENDING },
          newValues: {
            status: CertificateIssuanceRequestStatus.APPROVED,
            reviewedBy: reviewerId,
            reviewedAt: savedRequest.reviewedAt,
          },
          ...requestInfo,
        },
        manager,
      );

      return this.mapToResult(savedRequest);
    });
  }

  async reject(
    id: string,
    dto: RejectIssuanceRequestDto,
    reviewerId: string,
    requestInfo: { ipAddress?: string | null; userAgent?: string | null; requestId?: string | null },
  ): Promise<IssuanceRequestResult> {
    return this.dataSource.transaction(async (manager) => {
      const request = await manager.findOne(CertificateIssuanceRequest, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!request) {
        throw new NotFoundException('Issuance request not found.');
      }

      if (request.status !== CertificateIssuanceRequestStatus.PENDING) {
        throw new ConflictException(
          'This request is no longer pending.',
        );
      }

      request.status = CertificateIssuanceRequestStatus.REJECTED;
      request.reviewedBy = reviewerId;
      request.reviewedAt = new Date();
      request.rejectionReason = dto.reason;

      const savedRequest = await manager.save(CertificateIssuanceRequest, request);

      // Write audit log
      await this.auditLogsService.record(
        {
          actorUserId: reviewerId,
          action: 'certificate_issuance_request.rejected',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedRequest.id,
          description: `Certificate issuance request ${savedRequest.id} rejected. Reason: ${dto.reason}`,
          oldValues: { status: CertificateIssuanceRequestStatus.PENDING },
          newValues: {
            status: CertificateIssuanceRequestStatus.REJECTED,
            reviewedBy: reviewerId,
            reviewedAt: savedRequest.reviewedAt,
            rejectionReason: dto.reason,
          },
          ...requestInfo,
        },
        manager,
      );

      return this.mapToResult(savedRequest);
    });
  }

  async markAsIssued(
    id: string,
    certificateId: string,
    actorUserId: string,
  ): Promise<IssuanceRequestResult> {
    const request = await this.requestRepository.findOne({
      where: { id },
    });

    if (!request) {
      throw new NotFoundException('Issuance request not found.');
    }

    if (request.status !== CertificateIssuanceRequestStatus.APPROVED) {
      throw new ConflictException(
        'Only approved requests can be marked as issued.',
      );
    }

    request.status = CertificateIssuanceRequestStatus.ISSUED;
    request.certificateId = certificateId;
    request.updatedAt = new Date();

    const savedRequest = await this.requestRepository.save(request);

    return this.mapToResult(savedRequest);
  }

  private mapToResult(
    request: CertificateIssuanceRequest,
  ): IssuanceRequestResult {
    return {
      id: request.id,
      enrollmentId: request.enrollmentId,
      certificateType: request.certificateType,
      status: request.status,
      requestedBy: request.requestedBy,
      requestedAt: request.requestedAt,
      reviewedBy: request.reviewedBy,
      reviewedAt: request.reviewedAt,
      rejectionReason: request.rejectionReason,
      certificateId: request.certificateId,
    };
  }
}
