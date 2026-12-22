import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { EventRegistration } from '../../entities/event-registration.entity.js';
import { EventRegistrationStatusHistory } from '../../entities/event-registration-status-history.entity.js';
import { EventRegistrationStatus } from '../../enums/event-registration-status.enum.js';
import { EventParticipantType } from '../../enums/event-participant-type.enum.js';
import { Event } from '../../entities/event.entity.js';
import { User } from '../../../users/entities/user.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';
import { NotificationService } from '../../../notifications/services/notification.service.js';
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '../../../notifications/enums/notification-enums.js';

import { CreateEventRegistrationDto } from '../dto/create-event-registration.dto.js';
import { GuestRegistrationDto } from '../dto/guest-registration.dto.js';
import { UpdateEventRegistrationDto } from '../dto/update-event-registration.dto.js';
import { QueryEventRegistrationDto } from '../dto/query-event-registration.dto.js';
import { ApproveRegistrationDto } from '../dto/approve-registration.dto.js';
import { RejectRegistrationDto } from '../dto/reject-registration.dto.js';
import { CancelRegistrationDto } from '../dto/cancel-registration.dto.js';

@Injectable()
export class RegistrationsService {
  constructor(
    @InjectRepository(EventRegistration)
    private readonly registrationRepository: Repository<EventRegistration>,
    @InjectRepository(EventRegistrationStatusHistory)
    private readonly historyRepository: Repository<EventRegistrationStatusHistory>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationService: NotificationService,
  ) {}

  private snapshotRegistration(reg: EventRegistration): Record<string, unknown> {
    return {
      eventId: reg.eventId,
      participantType: reg.participantType,
      userId: reg.userId,
      fullName: reg.fullName,
      email: reg.email,
      status: reg.status,
      waitlistPosition: reg.waitlistPosition,
    };
  }

  private async recordHistory(
    manager: EntityManager,
    registrationId: string,
    previousStatus: string | null,
    newStatus: string,
    changedBy: string | null,
    reason: string | null,
  ): Promise<void> {
    const history = this.historyRepository.create({
      registrationId,
      previousStatus,
      newStatus,
      changedBy,
      reason,
    });
    await manager.save(EventRegistrationStatusHistory, history);
  }

  private async notifyParticipant(
    registration: EventRegistration,
    title: string,
    message: string,
  ): Promise<void> {
    if (registration.userId) {
      await this.notificationService.create({
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title,
        message,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: { eventId: registration.eventId },
      });
    }
  }

  async register(
    dto: CreateEventRegistrationDto,
    registeredBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, {
        where: { id: dto.eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status !== 'PUBLISHED') {
        throw new BadRequestException('Only published events can accept registrations.');
      }

      const now = new Date();
      if (
        event.registrationStartAt &&
        event.registrationEndAt &&
        (now < event.registrationStartAt || now > event.registrationEndAt)
      ) {
        throw new BadRequestException('Registration is not open at this time.');
      }

      // Validate participant identity rules
      if (dto.participantType === EventParticipantType.STUDENT) {
        if (!dto.studentId || !dto.userId) {
          throw new BadRequestException('Student registration requires student_id and user_id.');
        }
      }

      if (dto.participantType === EventParticipantType.TRAINER) {
        if (!dto.trainerId || !dto.userId) {
          throw new BadRequestException('Trainer registration requires trainer_id and user_id.');
        }
      }

      if (dto.participantType === EventParticipantType.STAFF && !dto.userId) {
        throw new BadRequestException('Staff registration requires user_id.');
      }

      // Use the authenticated user's ID for registration
      const userId = registeredBy;

      // Duplicate registration check
      const existing = await manager.findOne(EventRegistration, {
        where: { eventId: dto.eventId, userId },
      });
      if (existing) {
        throw new ConflictException('You have already registered for this event.');
      }

      // Capacity check with row lock
      const approvedCount = await manager.count(EventRegistration, {
        where: { eventId: dto.eventId, status: EventRegistrationStatus.APPROVED },
      });

      if (event.capacity !== null && approvedCount >= event.capacity) {
        // Waitlist
        const registration = manager.create(EventRegistration, {
          eventId: dto.eventId,
          participantType: dto.participantType,
          userId,
          studentId: dto.studentId ?? null,
          trainerId: dto.trainerId ?? null,
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          phoneNumber: dto.phoneNumber ?? null,
          status: EventRegistrationStatus.WAITLISTED,
          registeredAt: now,
          registrationNote: dto.registrationNote ?? null,
        });
        const saved = await manager.save(EventRegistration, registration);

        await this.recordHistory(
          manager,
          saved.id,
          null,
          EventRegistrationStatus.WAITLISTED,
          userId,
          'Waitlisted due to capacity.',
        );

        await this.auditLogsService.record({
          actorUserId: userId,
          action: 'EVENT_REGISTRATION_WAITLISTED',
          entityType: 'EVENT_REGISTRATION',
          entityId: saved.id,
          description: `Waitlisted for event "${event.title}"`,
          newValues: this.snapshotRegistration(saved),
          ...requestInfo,
        });

        return saved;
      }

      const status = event.approvalRequired
        ? EventRegistrationStatus.PENDING
        : EventRegistrationStatus.APPROVED;

      const registration = manager.create(EventRegistration, {
        eventId: dto.eventId,
        participantType: dto.participantType,
        userId,
        studentId: dto.studentId ?? null,
        trainerId: dto.trainerId ?? null,
        fullName: dto.fullName.trim(),
        email: dto.email.trim().toLowerCase(),
        phoneNumber: dto.phoneNumber ?? null,
        status,
        registeredAt: now,
        registrationNote: dto.registrationNote ?? null,
      });

      const saved = await manager.save(EventRegistration, registration);

      await this.recordHistory(
        manager,
        saved.id,
        null,
        status,
        userId,
        status === EventRegistrationStatus.APPROVED ? 'Auto-approved.' : 'Pending review.',
      );

      await this.auditLogsService.record({
        actorUserId: userId,
        action: 'EVENT_REGISTRATION_CREATED',
        entityType: 'EVENT_REGISTRATION',
        entityId: saved.id,
        description: `Registered for event "${event.title}"`,
        newValues: this.snapshotRegistration(saved),
        ...requestInfo,
      });

      await this.notifyParticipant(
        saved,
        'Registration Submitted',
        `Your registration for event "${event.title}" has been submitted with status ${status}.`,
      );

      return saved;
    });
  }

  async registerGuest(
    dto: GuestRegistrationDto,
    requestInfo: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, {
        where: { id: dto.eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status !== 'PUBLISHED') {
        throw new BadRequestException('Only published events can accept registrations.');
      }

      const now = new Date();
      if (
        event.registrationStartAt &&
        event.registrationEndAt &&
        (now < event.registrationStartAt || now > event.registrationEndAt)
      ) {
        throw new BadRequestException('Registration is not open at this time.');
      }

      // Duplicate guest registration check
      const existing = await manager.findOne(EventRegistration, {
        where: {
          eventId: dto.eventId,
          email: dto.email.trim().toLowerCase(),
          participantType: EventParticipantType.GUEST,
        },
      });
      if (existing) {
        throw new ConflictException('A guest registration with this email already exists.');
      }

      // Capacity check with row lock
      const approvedCount = await manager.count(EventRegistration, {
        where: { eventId: dto.eventId, status: EventRegistrationStatus.APPROVED },
      });

      if (event.capacity !== null && approvedCount >= event.capacity) {
        // Waitlist
        const registration = manager.create(EventRegistration, {
          eventId: dto.eventId,
          participantType: EventParticipantType.GUEST,
          userId: null,
          studentId: null,
          trainerId: null,
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          phoneNumber: dto.phoneNumber ?? null,
          status: EventRegistrationStatus.WAITLISTED,
          registeredAt: now,
          registrationNote: dto.registrationNote ?? null,
        });
        const saved = await manager.save(EventRegistration, registration);

        await this.recordHistory(
          manager,
          saved.id,
          null,
          EventRegistrationStatus.WAITLISTED,
          null,
          'Waitlisted due to capacity.',
        );

        await this.auditLogsService.record({
          actorUserId: null,
          action: 'EVENT_REGISTRATION_WAITLISTED',
          entityType: 'EVENT_REGISTRATION',
          entityId: saved.id,
          description: `Guest waitlisted for event "${event.title}"`,
          newValues: this.snapshotRegistration(saved),
          ...requestInfo,
        });

        return saved;
      }

      const status = event.approvalRequired
        ? EventRegistrationStatus.PENDING
        : EventRegistrationStatus.APPROVED;

      const registration = manager.create(EventRegistration, {
        eventId: dto.eventId,
        participantType: EventParticipantType.GUEST,
        userId: null,
        studentId: null,
        trainerId: null,
        fullName: dto.fullName.trim(),
        email: dto.email.trim().toLowerCase(),
        phoneNumber: dto.phoneNumber ?? null,
        status,
        registeredAt: now,
        registrationNote: dto.registrationNote ?? null,
      });

      const saved = await manager.save(EventRegistration, registration);

      await this.recordHistory(
        manager,
        saved.id,
        null,
        status,
        null,
        status === EventRegistrationStatus.APPROVED ? 'Auto-approved.' : 'Pending review.',
      );

      await this.auditLogsService.record({
        actorUserId: null,
        action: 'EVENT_REGISTRATION_CREATED',
        entityType: 'EVENT_REGISTRATION',
        entityId: saved.id,
        description: `Guest registered for event "${event.title}"`,
        newValues: this.snapshotRegistration(saved),
        ...requestInfo,
      });

      return saved;
    });
  }

  async findMyRegistrations(userId: string, query: QueryEventRegistrationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.registrationRepository
      .createQueryBuilder('registration')
      .leftJoinAndSelect('registration.event', 'event')
      .where('registration.user_id = :userId', { userId });

    if (query.eventId) {
      qb.andWhere('registration.event_id = :eventId', { eventId: query.eventId });
    }

    if (query.status) {
      qb.andWhere('registration.status = :status', { status: query.status });
    }

    qb.orderBy('registration.registered_at', 'DESC')
      .skip(skip)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findAll(query: QueryEventRegistrationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.registrationRepository.createQueryBuilder('registration')
      .leftJoinAndSelect('registration.event', 'event');

    if (query.eventId) {
      qb.andWhere('registration.event_id = :eventId', { eventId: query.eventId });
    }

    if (query.userId) {
      qb.andWhere('registration.user_id = :userId', { userId: query.userId });
    }

    if (query.participantType) {
      qb.andWhere('registration.participant_type = :participantType', { participantType: query.participantType });
    }

    if (query.status) {
      qb.andWhere('registration.status = :status', { status: query.status });
    }

    if (query.search) {
      qb.andWhere(
        '(registration.full_name ILIKE :search OR registration.email ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.waitlistOnly) {
      qb.andWhere('registration.status = :status', { status: EventRegistrationStatus.WAITLISTED });
    }

    qb.orderBy('registration.registered_at', 'DESC')
      .skip(skip)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const registration = await this.registrationRepository.findOne({ where: { id } });

    if (!registration) {
      throw new NotFoundException('Registration not found.');
    }

    return registration;
  }

  async approve(
    id: string,
    dto: ApproveRegistrationDto,
    approvedBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const registration = await manager.findOne(EventRegistration, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!registration) {
        throw new NotFoundException('Registration not found.');
      }

      if (
        registration.status !== EventRegistrationStatus.PENDING &&
        registration.status !== EventRegistrationStatus.WAITLISTED
      ) {
        throw new BadRequestException(
          'Only pending or waitlisted registrations can be approved.',
        );
      }

      const event = await manager.findOne(Event, {
        where: { id: registration.eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.capacity !== null) {
        const approvedCount = await manager.count(EventRegistration, {
          where: {
            eventId: registration.eventId,
            status: EventRegistrationStatus.APPROVED,
          },
        });
        if (approvedCount >= event.capacity) {
          throw new BadRequestException('Event capacity is full.');
        }
      }

      const previousStatus = registration.status;
      registration.status = EventRegistrationStatus.APPROVED;
      registration.reviewedBy = approvedBy;
      registration.reviewedAt = new Date();

      const saved = await manager.save(EventRegistration, registration);

      await this.recordHistory(
        manager,
        saved.id,
        previousStatus,
        EventRegistrationStatus.APPROVED,
        approvedBy,
        dto.notes ?? 'Approved by administrator.',
      );

      await this.auditLogsService.record({
        actorUserId: approvedBy,
        action: 'EVENT_REGISTRATION_APPROVED',
        entityType: 'EVENT_REGISTRATION',
        entityId: saved.id,
        description: `Approved registration for event "${event.title}"`,
        ...requestInfo,
      });

      await this.notifyParticipant(
        saved,
        'Registration Approved',
        `Your registration for event "${event.title}" has been approved.`,
      );

      return saved;
    });
  }

  async reject(
    id: string,
    dto: RejectRegistrationDto,
    rejectedBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const registration = await manager.findOne(EventRegistration, {
        where: { id },
      });

      if (!registration) {
        throw new NotFoundException('Registration not found.');
      }

      if (
        registration.status !== EventRegistrationStatus.PENDING &&
        registration.status !== EventRegistrationStatus.WAITLISTED
      ) {
        throw new BadRequestException(
          'Only pending or waitlisted registrations can be rejected.',
        );
      }

      const previousStatus = registration.status;
      registration.status = EventRegistrationStatus.REJECTED;
      registration.reviewedBy = rejectedBy;
      registration.reviewedAt = new Date();
      registration.rejectionReason = dto.reason;

      const event = await manager.findOne(Event, {
        where: { id: registration.eventId },
      });

      const saved = await manager.save(EventRegistration, registration);

      await this.recordHistory(
        manager,
        saved.id,
        previousStatus,
        EventRegistrationStatus.REJECTED,
        rejectedBy,
        dto.reason,
      );

      await this.auditLogsService.record({
        actorUserId: rejectedBy,
        action: 'EVENT_REGISTRATION_REJECTED',
        entityType: 'EVENT_REGISTRATION',
        entityId: saved.id,
        description: `Rejected registration for event "${event?.title}"`,
        ...requestInfo,
      });

      await this.notifyParticipant(
        saved,
        'Registration Rejected',
        `Your registration for event "${event?.title}" has been rejected: ${dto.reason}`,
      );

      return saved;
    });
  }

  async cancel(
    id: string,
    dto: CancelRegistrationDto,
    cancelledBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const registration = await manager.findOne(EventRegistration, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!registration) {
        throw new NotFoundException('Registration not found.');
      }

      if (registration.status === EventRegistrationStatus.CANCELLED) {
        throw new BadRequestException('Registration is already cancelled.');
      }

      const previousStatus = registration.status;
      registration.status = EventRegistrationStatus.CANCELLED;
      registration.cancelledAt = new Date();
      registration.cancellationReason = dto.reason ?? null;

      const event = await manager.findOne(Event, {
        where: { id: registration.eventId },
        lock: { mode: 'pessimistic_write' },
      });

      const saved = await manager.save(EventRegistration, registration);

      await this.recordHistory(
        manager,
        saved.id,
        previousStatus,
        EventRegistrationStatus.CANCELLED,
        cancelledBy,
        dto.reason ?? 'Participant cancelled.',
      );

      await this.auditLogsService.record({
        actorUserId: cancelledBy,
        action: 'EVENT_REGISTRATION_CANCELLED',
        entityType: 'EVENT_REGISTRATION',
        entityId: saved.id,
        description: `Cancelled registration for event "${event?.title}"`,
        ...requestInfo,
      });

      // Promote next waitlisted participant if capacity is available
      if (
        event &&
        event.capacity !== null &&
        previousStatus === EventRegistrationStatus.APPROVED
      ) {
        await this.promoteNextWaitlisted(manager, event.id, cancelledBy, requestInfo);
      }

      await this.notifyParticipant(
        saved,
        'Registration Cancelled',
        `Your registration for event "${event?.title}" has been cancelled.`,
      );

      return saved;
    });
  }

  private async promoteNextWaitlisted(
    manager: EntityManager,
    eventId: string,
    promotedBy: string | null,
    requestInfo: AuditRequestInfo,
  ): Promise<void> {
    const event = await manager.findOne(Event, {
      where: { id: eventId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!event || event.capacity === null) {
      return;
    }

    const approvedCount = await manager.count(EventRegistration, {
      where: {
        eventId,
        status: EventRegistrationStatus.APPROVED,
      },
    });

    if (approvedCount >= event.capacity) {
      return;
    }

    const nextWaitlisted = await manager.findOne(EventRegistration, {
      where: {
        eventId,
        status: EventRegistrationStatus.WAITLISTED,
      },
      order: { registeredAt: 'ASC', id: 'ASC' },
    });

    if (!nextWaitlisted) {
      return;
    }

    const previousStatus = nextWaitlisted.status;

    // If manual approval is required, move to PENDING for review
    if (event.approvalRequired) {
      nextWaitlisted.status = EventRegistrationStatus.PENDING;
      nextWaitlisted.reviewedBy = promotedBy ?? null;
      nextWaitlisted.reviewedAt = new Date();
      await manager.save(EventRegistration, nextWaitlisted);

      await this.recordHistory(
        manager,
        nextWaitlisted.id,
        previousStatus,
        EventRegistrationStatus.PENDING,
        promotedBy,
        'Promoted from waitlist for review.',
      );

      await this.auditLogsService.record({
        actorUserId: promotedBy,
        action: 'EVENT_REGISTRATION_PROMOTED',
        entityType: 'EVENT_REGISTRATION',
        entityId: nextWaitlisted.id,
        description: `Waitlisted participant promoted to pending for event "${event.title}"`,
        ...requestInfo,
      });

      await this.notifyParticipant(
        nextWaitlisted,
        'Waitlist Promotion',
        `You have been promoted from the waiting list to pending approval for event "${event.title}".`,
      );
    } else {
      nextWaitlisted.status = EventRegistrationStatus.APPROVED;
      nextWaitlisted.reviewedBy = promotedBy ?? null;
      nextWaitlisted.reviewedAt = new Date();
      await manager.save(EventRegistration, nextWaitlisted);

      await this.recordHistory(
        manager,
        nextWaitlisted.id,
        previousStatus,
        EventRegistrationStatus.APPROVED,
        promotedBy,
        'Promoted from waitlist to approved.',
      );

      await this.auditLogsService.record({
        actorUserId: promotedBy,
        action: 'EVENT_REGISTRATION_PROMOTED',
        entityType: 'EVENT_REGISTRATION',
        entityId: nextWaitlisted.id,
        description: `Waitlisted participant approved for event "${event.title}"`,
        ...requestInfo,
      });

      await this.notifyParticipant(
        nextWaitlisted,
        'Waitlist Promotion',
        `You have been promoted from the waiting list to approved for event "${event.title}".`,
      );
    }
  }

  async getWaitlist(eventId: string) {
    return this.registrationRepository.find({
      where: { eventId, status: EventRegistrationStatus.WAITLISTED },
      order: { registeredAt: 'ASC', id: 'ASC' },
    });
  }
}
