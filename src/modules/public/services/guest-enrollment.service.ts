import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { EnrollmentsService } from '../../enrollments/enrollments.service.js';
import { CreateGuestEnrollmentDto } from '../../enrollments/dto/create-guest-enrollment.dto.js';
import { GuestEnrollmentDto } from '../dto/guest-enrollment.dto.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Payment } from '../../payments/entities/payment.entity.js';
import { PaymentStatus } from '../../payments/enums/payment-status.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';

/**
 * Coordinates guest enrollment across the Students, Batches, Enrollments,
 * Promotions, and Payments modules through a single TypeORM transaction.
 *
 * This service does not duplicate enrollment business logic. It maps the
 * public-facing `GuestEnrollmentDto` into the existing `CreateGuestEnrollmentDto`
 * and delegates to `EnrollmentsService.createGuest()`, which performs batch
 * locking, course validation, capacity checks, duplicate prevention,
 * server-side discount calculation, enrollment creation, discount snapshot,
 * and pending payment creation inside one transaction.
 */
@Injectable()
export class GuestEnrollmentService {
  constructor(
    private readonly enrollmentsService: EnrollmentsService,

    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,
  ) {}

  async createGuestEnrollment(
    dto: GuestEnrollmentDto,
    requestInfo: AuditRequestInfo = {},
  ) {
    const createDto: CreateGuestEnrollmentDto = {
      batchId: dto.batchId,
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phoneNumber,
      organization: dto.organization,
      position: dto.position,
      promoCode: dto.promoCode,
    };

    return this.enrollmentsService.createGuest(createDto, requestInfo);
  }

  /**
   * Loads a guest enrollment for public display. Returns only safe fields
   * suitable for a guest registration status page.
   */
  async getEnrollmentForGuest(enrollmentId: string) {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id: enrollmentId, deletedAt: IsNull() },
      relations: {
        student: true,
        batch: { course: true },
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Registration not found.');
    }

    const paymentRepo = this.enrollmentRepository.manager.getRepository(Payment);
    const pendingPayment = await paymentRepo.findOne({
      where: {
        enrollmentId,
        deletedAt: IsNull(),
        status: PaymentStatus.PENDING,
      },
    });

    return {
      guestReference: enrollment.publicReference,
      enrollmentNumber: enrollment.enrollmentNumber,
      course: {
        name: enrollment.batch?.course?.title ?? '',
      },
      batch: {
        name: enrollment.batch?.name ?? '',
        startDate: enrollment.batch?.startDate ?? null,
      },
      enrollmentStatus: enrollment.status,
      payment: pendingPayment
        ? {
            status: pendingPayment.status,
            amount: pendingPayment.amount,
            currency: pendingPayment.currency,
            provider: pendingPayment.provider ?? null,
          }
        : null,
    };
  }
}
