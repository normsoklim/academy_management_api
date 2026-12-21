import {
  Injectable,
} from '@nestjs/common';

import { EnrollmentsService } from '../../enrollments/enrollments.service.js';
import { CreateGuestEnrollmentDto } from '../../enrollments/dto/create-guest-enrollment.dto.js';
import { GuestEnrollmentDto } from '../dto/guest-enrollment.dto.js';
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
}
