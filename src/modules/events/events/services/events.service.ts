import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Event } from '../../entities/event.entity.js';
import { EventCategory } from '../../entities/event-category.entity.js';
import { EventStatus } from '../../enums/event-status.enum.js';
import { EventType } from '../../enums/event-type.enum.js';
import { EventVisibility } from '../../enums/event-visibility.enum.js';
import { User } from '../../../users/entities/user.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import { EventsNotificationService } from '../../notifications/events-notification.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';

import { CreateEventDto } from '../dto/create-event.dto.js';
import { UpdateEventDto } from '../dto/update-event.dto.js';
import { QueryEventDto } from '../dto/query-event.dto.js';

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validateEventTypeRequirements(eventType: EventType, venueName: string | null, meetingUrl: string | null): void {
  switch (eventType) {
    case EventType.ONSITE:
      if (!venueName || venueName.trim().length === 0) {
        throw new BadRequestException('Venue name is required for onsite events.');
      }
      break;
    case EventType.ONLINE:
      if (!meetingUrl || meetingUrl.trim().length === 0) {
        throw new BadRequestException('Meeting URL is required for online events.');
      }
      break;
    case EventType.HYBRID:
      if (!venueName || venueName.trim().length === 0) {
        throw new BadRequestException('Venue name is required for hybrid events.');
      }
      if (!meetingUrl || meetingUrl.trim().length === 0) {
        throw new BadRequestException('Meeting URL is required for hybrid events.');
      }
      break;
  }
}

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(EventCategory)
    private readonly categoryRepository: Repository<EventCategory>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly eventsNotificationService: EventsNotificationService,
  ) {}

  private snapshotEvent(event: Event): Record<string, unknown> {
    return {
      title: event.title,
      slug: event.slug,
      status: event.status,
      visibility: event.visibility,
      eventType: event.eventType,
      eventStartAt: event.eventStartAt,
      eventEndAt: event.eventEndAt,
      registrationStartAt: event.registrationStartAt,
      registrationEndAt: event.registrationEndAt,
      capacity: event.capacity,
      venueName: event.venueName,
      meetingUrl: event.meetingUrl,
      organizerId: event.organizerId,
    };
  }

  private async generateUniqueSlug(
    manager: EntityManager,
    title: string,
    excludeId?: string,
  ): Promise<string> {
    const baseSlug = generateSlug(title);
    if (!baseSlug) {
      throw new BadRequestException(
        'Event title must contain letters or numbers.',
      );
    }

    let slug = baseSlug;
    let suffix = 2;

    while (true) {
      const query = manager
        .getRepository(Event)
        .createQueryBuilder('event')
        .withDeleted()
        .where('event.slug = :slug', { slug });

      if (excludeId) {
        query.andWhere('event.id != :excludeId', { excludeId });
      }

      const existing = await query.getOne();
      if (!existing) {
        return slug;
      }

      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }
  }

  async create(dto: CreateEventDto, createdBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const category = await manager.findOne(EventCategory, {
        where: { id: dto.categoryId ?? '' },
      });

      if (dto.categoryId && !category) {
        throw new NotFoundException('Event category not found.');
      }

      if (dto.categoryId && category && !category.isActive) {
        throw new BadRequestException(
          'Cannot assign an inactive category to a new event.',
        );
      }

      if (dto.organizerId) {
        const organizer = await manager.findOne(User, {
          where: { id: dto.organizerId },
        });
        if (!organizer) {
          throw new NotFoundException('Organizer not found.');
        }
      }

      const slug = dto.slug
        ? await this.generateUniqueSlug(manager, dto.slug.trim(), undefined)
        : await this.generateUniqueSlug(manager, dto.title, undefined);

      const title = dto.title.trim();
      const description = dto.description ? dto.description.trim() : null;
      const shortDescription = dto.shortDescription
        ? dto.shortDescription.trim()
        : null;
      const venueName = dto.venueName ? dto.venueName.trim() : null;
      const venueAddress = dto.venueAddress ? dto.venueAddress.trim() : null;
      const meetingUrl = dto.meetingUrl ? dto.meetingUrl.trim() : null;

      validateEventTypeRequirements(
        dto.eventType ?? EventType.ONSITE,
        venueName,
        meetingUrl,
      );

      const event = manager.create(Event, {
        ...dto,
        title,
        slug,
        shortDescription,
        description,
        categoryId: dto.categoryId ?? null,
        organizerId: dto.organizerId ?? null,
        venueName,
        venueAddress,
        meetingUrl,
        status: EventStatus.DRAFT,
        createdBy,
        updatedBy: createdBy,
      });

      try {
        const saved = await manager.save(Event, event);

        await this.auditLogsService.record({
          actorUserId: createdBy,
          action: 'EVENT_CREATED',
          entityType: 'EVENT',
          entityId: saved.id,
          description: `Created event "${saved.title}"`,
          newValues: this.snapshotEvent(saved),
          ...requestInfo,
        });

        return saved;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            'An event with this title or slug already exists.',
          );
        }
        throw error;
      }
    });
  }

  async findAll(query: QueryEventDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.eventRepository.createQueryBuilder('event')
      .leftJoinAndSelect('event.category', 'category')
      .leftJoinAndSelect('event.organizer', 'organizer');

    if (query.search) {
      qb.where('event.title ILIKE :search', { search: `%${query.search}%` });
    }

    if (query.categoryId) {
      qb.andWhere('event.category_id = :categoryId', { categoryId: query.categoryId });
    }

    if (query.status) {
      qb.andWhere('event.status = :status', { status: query.status });
    }

    if (query.eventType) {
      qb.andWhere('event.event_type = :eventType', { eventType: query.eventType });
    }

    if (query.visibility) {
      qb.andWhere('event.visibility = :visibility', { visibility: query.visibility });
    }

    if (query.isPublished !== undefined) {
      qb.andWhere(
        query.isPublished ? 'event.status = :published' : 'event.status != :published',
        { published: EventStatus.PUBLISHED },
      );
    }

    if (query.startFrom) {
      qb.andWhere('event.event_start_at >= :startFrom', { startFrom: query.startFrom });
    }

    if (query.startTo) {
      qb.andWhere('event.event_start_at <= :startTo', { startTo: query.startTo });
    }

    qb.orderBy('event.created_at', 'DESC')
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
    const event = await this.eventRepository.findOne({
      where: { id },
      relations: ['category', 'organizer'] as any,
    });

    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    return event;
  }

  async update(id: string, dto: UpdateEventDto, updatedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id } });

      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status === EventStatus.COMPLETED) {
        throw new BadRequestException('Cannot update a completed event.');
      }

      const oldValues = this.snapshotEvent(event);

      if (dto.categoryId !== undefined) {
        const category = await manager.findOne(EventCategory, {
          where: { id: dto.categoryId },
        });
        if (!category) {
          throw new NotFoundException('Event category not found.');
        }
        if (!category.isActive) {
          throw new BadRequestException(
            'Cannot assign an inactive category to an event.',
          );
        }
      }

      if (dto.organizerId !== undefined) {
        const organizer = await manager.findOne(User, {
          where: { id: dto.organizerId },
        });
        if (!organizer) {
          throw new NotFoundException('Organizer not found.');
        }
      }

      if (dto.title !== undefined) {
        event.title = dto.title.trim();
      }

      if (dto.description !== undefined) {
        event.description = dto.description ? dto.description.trim() : null;
      }

      if (dto.shortDescription !== undefined) {
        event.shortDescription = dto.shortDescription
          ? dto.shortDescription.trim()
          : null;
      }

      if (dto.venueName !== undefined) {
        event.venueName = dto.venueName ? dto.venueName.trim() : null;
      }

      if (dto.venueAddress !== undefined) {
        event.venueAddress = dto.venueAddress ? dto.venueAddress.trim() : null;
      }

      if (dto.meetingUrl !== undefined) {
        event.meetingUrl = dto.meetingUrl ? dto.meetingUrl.trim() : null;
      }

      if (dto.slug !== undefined) {
        event.slug = await this.generateUniqueSlug(manager, dto.slug.trim(), id);
      }

      Object.assign(event, dto, { updatedBy });

      validateEventTypeRequirements(
        event.eventType,
        event.venueName,
        event.meetingUrl,
      );

      try {
        const saved = await manager.save(Event, event);

        await this.auditLogsService.record({
          actorUserId: updatedBy,
          action: 'EVENT_UPDATED',
          entityType: 'EVENT',
          entityId: saved.id,
          description: `Updated event "${saved.title}"`,
          oldValues,
          newValues: this.snapshotEvent(saved),
          ...requestInfo,
        });

        return saved;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            'An event with this title or slug already exists.',
          );
        }
        throw error;
      }
    });
  }

  async publish(id: string, publishedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status !== EventStatus.DRAFT) {
        throw new BadRequestException('Only draft events can be published.');
      }

      if (!event.title) {
        throw new BadRequestException('Event title is required.');
      }

      if (!event.categoryId) {
        throw new BadRequestException('Event category is required.');
      }

      const category = await manager.findOne(EventCategory, {
        where: { id: event.categoryId },
      });
      if (!category || !category.isActive) {
        throw new BadRequestException(
          'Event category must be active to publish.',
        );
      }

      validateEventTypeRequirements(
        event.eventType,
        event.venueName,
        event.meetingUrl,
      );

      if (
        event.registrationStartAt &&
        event.registrationEndAt &&
        event.registrationEndAt <= event.registrationStartAt
      ) {
        throw new BadRequestException(
          'Registration end must be later than registration start.',
        );
      }

      if (event.eventEndAt <= event.eventStartAt) {
        throw new BadRequestException(
          'Event end must be later than event start.',
        );
      }

      const oldValues = this.snapshotEvent(event);

      event.status = EventStatus.PUBLISHED;
      event.publishedAt = new Date();
      event.updatedBy = publishedBy;

      const saved = await manager.save(Event, event);

      await this.auditLogsService.record({
        actorUserId: publishedBy,
        action: 'EVENT_PUBLISHED',
        entityType: 'EVENT',
        entityId: saved.id,
        description: `Published event "${saved.title}"`,
        oldValues,
        newValues: this.snapshotEvent(saved),
        ...requestInfo,
      });

      await this.eventsNotificationService.notifyEventPublished(
        saved,
        publishedBy,
        requestInfo,
        manager,
      );

      return saved;
    });
  }

  async cancel(id: string, reason: string | undefined, cancelledBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status === EventStatus.CANCELLED) {
        throw new BadRequestException('Event is already cancelled.');
      }

      if (event.status === EventStatus.COMPLETED) {
        throw new BadRequestException('Cannot cancel a completed event.');
      }

      const oldValues = this.snapshotEvent(event);

      event.status = EventStatus.CANCELLED;
      event.cancelledAt = new Date();
      event.cancellationReason = reason ?? null;
      event.updatedBy = cancelledBy;

      const saved = await manager.save(Event, event);

      await this.auditLogsService.record({
        actorUserId: cancelledBy,
        action: 'EVENT_CANCELLED',
        entityType: 'EVENT',
        entityId: saved.id,
        description: `Cancelled event "${saved.title}"`,
        oldValues,
        newValues: this.snapshotEvent(saved),
        ...requestInfo,
      });

      await this.eventsNotificationService.notifyEventCancelled(
        saved,
        cancelledBy,
        reason ?? null,
        requestInfo,
        manager,
      );

      return saved;
    });
  }

  async complete(id: string, completedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status !== EventStatus.PUBLISHED) {
        throw new BadRequestException('Only published events can be completed.');
      }

      const now = new Date();
      if (event.eventEndAt >= now) {
        throw new BadRequestException(
          'Event end time must have passed before completing.',
        );
      }

      const oldValues = this.snapshotEvent(event);

      event.status = EventStatus.COMPLETED;
      event.updatedBy = completedBy;

      const saved = await manager.save(Event, event);

      await this.auditLogsService.record({
        actorUserId: completedBy,
        action: 'EVENT_COMPLETED',
        entityType: 'EVENT',
        entityId: saved.id,
        description: `Completed event "${saved.title}"`,
        oldValues,
        newValues: this.snapshotEvent(saved),
        ...requestInfo,
      });

      await this.eventsNotificationService.notifyEventCompleted(
        saved,
        completedBy,
        requestInfo,
        manager,
      );

      return saved;
    });
  }

  async remove(id: string, removedBy: string, requestInfo: AuditRequestInfo) {
    const event = await this.findOne(id);

    if (event.status !== EventStatus.DRAFT) {
      throw new BadRequestException('Only draft events can be deleted.');
    }

    const oldValues = this.snapshotEvent(event);

    await this.eventRepository.softRemove(event);

    await this.auditLogsService.record({
      actorUserId: removedBy,
      action: 'EVENT_DELETED',
      entityType: 'EVENT',
      entityId: event.id,
      description: `Deleted event "${event.title}"`,
      oldValues,
      ...requestInfo,
    });
  }
}
