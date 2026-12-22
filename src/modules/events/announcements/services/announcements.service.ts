import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { EventAnnouncement } from '../../entities/event-announcement.entity.js';
import { EventAnnouncementStatus } from '../../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../../enums/event-announcement-audience.enum.js';
import { Event } from '../../entities/event.entity.js';
import { EventRegistration } from '../../entities/event-registration.entity.js';
import { EventRegistrationStatus } from '../../enums/event-registration-status.enum.js';
import { User } from '../../../users/entities/user.entity.js';
import { NotificationService } from '../../../notifications/services/notification.service.js';
import {
  NotificationType,
  NotificationChannel,
  NotificationPriority,
} from '../../../notifications/enums/notification-enums.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';

import { CreateEventAnnouncementDto } from '../dto/create-event-announcement.dto.js';
import { UpdateEventAnnouncementDto } from '../dto/update-event-announcement.dto.js';
import { QueryEventAnnouncementDto } from '../dto/query-event-announcement.dto.js';

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(EventAnnouncement)
    private readonly announcementRepository: Repository<EventAnnouncement>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(EventRegistration)
    private readonly registrationRepository: Repository<EventRegistration>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly notificationService: NotificationService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async create(dto: CreateEventAnnouncementDto, createdBy: string, requestInfo: AuditRequestInfo) {
    const event = await this.eventRepository.findOne({
      where: { id: dto.eventId },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    const announcement = this.announcementRepository.create({
      ...dto,
      status: EventAnnouncementStatus.DRAFT,
      createdBy,
      updatedBy: createdBy,
    });

    const saved = await this.announcementRepository.save(announcement);

    await this.auditLogsService.record({
      actorUserId: createdBy,
      action: 'EVENT_ANNOUNCEMENT_CREATED',
      entityType: 'EVENT_ANNOUNCEMENT',
      entityId: saved.id,
      description: `Created announcement "${saved.title}" for event ${dto.eventId}`,
      ...requestInfo,
    });

    return saved;
  }

  async findAll(query: QueryEventAnnouncementDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.announcementRepository.createQueryBuilder('announcement');

    if (query.eventId) {
      qb.andWhere('announcement.event_id = :eventId', { eventId: query.eventId });
    }

    if (query.status) {
      qb.andWhere('announcement.status = :status', { status: query.status });
    }

    if (query.audience) {
      qb.andWhere('announcement.audience = :audience', { audience: query.audience });
    }

    if (query.isPublished !== undefined) {
      qb.andWhere(
        query.isPublished
          ? 'announcement.status = :published'
          : 'announcement.status != :published',
        { published: EventAnnouncementStatus.PUBLISHED },
      );
    }

    if (query.search) {
      qb.andWhere(
        '(announcement.title ILIKE :search OR announcement.message ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    qb.orderBy('announcement.created_at', 'DESC')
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
    const announcement = await this.announcementRepository.findOne({ where: { id } });

    if (!announcement) {
      throw new NotFoundException('Announcement not found.');
    }

    return announcement;
  }

  async update(id: string, dto: UpdateEventAnnouncementDto, updatedBy: string, requestInfo: AuditRequestInfo) {
    const announcement = await this.findOne(id);
    const oldValues = {
      title: announcement.title,
      message: announcement.message,
      audience: announcement.audience,
      status: announcement.status,
    };

    Object.assign(announcement, dto, { updatedBy });

    const saved = await this.announcementRepository.save(announcement);

    await this.auditLogsService.record({
      actorUserId: updatedBy,
      action: 'EVENT_ANNOUNCEMENT_UPDATED',
      entityType: 'EVENT_ANNOUNCEMENT',
      entityId: saved.id,
      description: `Updated announcement "${saved.title}"`,
      oldValues,
      newValues: {
        title: saved.title,
        message: saved.message,
        audience: saved.audience,
        status: saved.status,
      },
      ...requestInfo,
    });

    return saved;
  }

  async publish(id: string, publishedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const announcement = await manager.findOne(EventAnnouncement, {
        where: { id },
      });

      if (!announcement) {
        throw new NotFoundException('Announcement not found.');
      }

      if (announcement.status !== EventAnnouncementStatus.DRAFT) {
        throw new BadRequestException('Only draft announcements can be published.');
      }

      const event = await manager.findOne(Event, {
        where: { id: announcement.eventId },
      });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      announcement.status = EventAnnouncementStatus.PUBLISHED;
      announcement.publishedBy = publishedBy;
      announcement.publishedAt = new Date();
      announcement.updatedBy = publishedBy;

      const saved = await manager.save(EventAnnouncement, announcement);

      const recipients = await this.getRecipientUserIds(manager, event.id, saved.audience);

      // Send notifications asynchronously to eligible recipients
      for (const userId of recipients) {
        await this.notificationService.create({
          recipientId: userId,
          type: NotificationType.SYSTEM,
          title: saved.title,
          message: saved.message,
          channel: NotificationChannel.IN_APP,
          priority: NotificationPriority.NORMAL,
          entityType: 'EVENT_ANNOUNCEMENT',
          entityId: saved.id,
          metadata: { eventId: event.id },
        });
      }

      await this.auditLogsService.record({
        actorUserId: publishedBy,
        action: 'EVENT_ANNOUNCEMENT_PUBLISHED',
        entityType: 'EVENT_ANNOUNCEMENT',
        entityId: saved.id,
        description: `Published announcement "${saved.title}" to ${recipients.length} recipients`,
        ...requestInfo,
      });

      return saved;
    });
  }

  async archive(id: string, archivedBy: string, requestInfo: AuditRequestInfo) {
    const announcement = await this.findOne(id);

    if (announcement.status === EventAnnouncementStatus.ARCHIVED) {
      throw new BadRequestException('Announcement is already archived.');
    }

    const oldValues = {
      title: announcement.title,
      message: announcement.message,
      audience: announcement.audience,
      status: announcement.status,
    };

    announcement.status = EventAnnouncementStatus.ARCHIVED;
    announcement.updatedBy = archivedBy;

    const saved = await this.announcementRepository.save(announcement);

    await this.auditLogsService.record({
      actorUserId: archivedBy,
      action: 'EVENT_ANNOUNCEMENT_ARCHIVED',
      entityType: 'EVENT_ANNOUNCEMENT',
      entityId: saved.id,
      description: `Archived announcement "${saved.title}"`,
      oldValues,
      newValues: {
        status: saved.status,
      },
      ...requestInfo,
    });

    return saved;
  }

  async remove(id: string, removedBy: string, requestInfo: AuditRequestInfo) {
    const announcement = await this.findOne(id);

    if (announcement.status === EventAnnouncementStatus.PUBLISHED) {
      throw new BadRequestException(
        'Published announcements cannot be deleted. Archive them instead.',
      );
    }

    const oldValues = {
      title: announcement.title,
      message: announcement.message,
      audience: announcement.audience,
      status: announcement.status,
    };

    await this.announcementRepository.softRemove(announcement);

    await this.auditLogsService.record({
      actorUserId: removedBy,
      action: 'EVENT_ANNOUNCEMENT_DELETED',
      entityType: 'EVENT_ANNOUNCEMENT',
      entityId: announcement.id,
      description: `Deleted announcement "${announcement.title}"`,
      oldValues,
      ...requestInfo,
    });
  }

  private async getRecipientUserIds(
    manager: EntityManager,
    eventId: string,
    audience: EventAnnouncementAudience,
  ): Promise<string[]> {
    let qb = manager
      .getRepository(EventRegistration)
      .createQueryBuilder('registration')
      .select('registration.user_id', 'userId')
      .where('registration.event_id = :eventId', { eventId })
      .andWhere('registration.deleted_at IS NULL')
      .andWhere('registration.user_id IS NOT NULL');

    switch (audience) {
      case EventAnnouncementAudience.APPROVED:
        qb.andWhere('registration.status = :status', {
          status: EventRegistrationStatus.APPROVED,
        });
        break;
      case EventAnnouncementAudience.WAITLISTED:
        qb.andWhere('registration.status = :status', {
          status: EventRegistrationStatus.WAITLISTED,
        });
        break;
      case EventAnnouncementAudience.INVITED:
        // Invitations are tracked separately; return registered users for now
        break;
      case EventAnnouncementAudience.ALL_REGISTERED:
      default:
        qb.andWhere(
          'registration.status IN (:...statuses)',
          {
            statuses: [
              EventRegistrationStatus.APPROVED,
              EventRegistrationStatus.PENDING,
              EventRegistrationStatus.WAITLISTED,
            ],
          },
        );
        break;
    }

    const rows = await qb.getRawMany();
    return rows.map((row) => row.userId).filter(Boolean);
  }
}
