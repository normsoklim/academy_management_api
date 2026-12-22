import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { EventSchedule } from '../../entities/event-schedule.entity.js';
import { Event } from '../../entities/event.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';
import { NotificationService } from '../../../notifications/services/notification.service.js';
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '../../../notifications/enums/notification-enums.js';

import { CreateEventScheduleDto } from '../dto/create-event-schedule.dto.js';
import { UpdateEventScheduleDto } from '../dto/update-event-schedule.dto.js';
import { ReorderSchedulesDto } from '../dto/reorder-schedules.dto.js';

@Injectable()
export class SchedulesService {
  constructor(
    @InjectRepository(EventSchedule)
    private readonly scheduleRepository: Repository<EventSchedule>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationService: NotificationService,
  ) {}

  private snapshotSchedule(schedule: EventSchedule): Record<string, unknown> {
    return {
      title: schedule.title,
      startAt: schedule.startAt,
      endAt: schedule.endAt,
      venueName: schedule.venueName,
      meetingUrl: schedule.meetingUrl,
      displayOrder: schedule.displayOrder,
    };
  }

  async create(eventId: string, dto: CreateEventScheduleDto, createdBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id: eventId } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      if (event.status === 'CANCELLED' || event.status === 'COMPLETED') {
        throw new BadRequestException(
          'Cannot add sessions to a cancelled or completed event.',
        );
      }

      if (dto.startAt >= dto.endAt) {
        throw new BadRequestException('Schedule end time must be after start time.');
      }

      const start = new Date(dto.startAt);
      const end = new Date(dto.endAt);

      if (start < event.eventStartAt || end > event.eventEndAt) {
        throw new BadRequestException('Schedule must fall within the event start and end time.');
      }

      const overlap = await manager
        .getRepository(EventSchedule)
        .createQueryBuilder('schedule')
        .where('schedule.event_id = :eventId', { eventId })
        .andWhere('schedule.start_at < :end', { end })
        .andWhere('schedule.end_at > :start', { start })
        .getCount();

      if (overlap > 0) {
        throw new BadRequestException('Schedule overlaps with an existing session.');
      }

      const schedule = manager.create(EventSchedule, {
        ...dto,
        eventId,
        startAt: start,
        endAt: end,
        createdBy,
        updatedBy: createdBy,
      });

      const saved = await manager.save(EventSchedule, schedule);

      await this.auditLogsService.record({
        actorUserId: createdBy,
        action: 'EVENT_SCHEDULE_CREATED',
        entityType: 'EVENT_SCHEDULE',
        entityId: saved.id,
        description: `Created schedule "${saved.title}" for event ${eventId}`,
        newValues: this.snapshotSchedule(saved),
        ...requestInfo,
      });

      if (event.status === 'PUBLISHED') {
        await this.notifyScheduleChange(event, saved, createdBy, requestInfo);
      }

      return saved;
    });
  }

  async findAll(eventId: string) {
    return this.scheduleRepository.find({
      where: { eventId },
      order: { displayOrder: 'ASC', startAt: 'ASC' },
    });
  }

  async findOne(id: string) {
    const schedule = await this.scheduleRepository.findOne({ where: { id } });

    if (!schedule) {
      throw new NotFoundException('Event schedule not found.');
    }

    return schedule;
  }

  async update(id: string, dto: UpdateEventScheduleDto, updatedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const schedule = await manager.findOne(EventSchedule, { where: { id } });

      if (!schedule) {
        throw new NotFoundException('Event schedule not found.');
      }

      const oldValues = this.snapshotSchedule(schedule);

      const event = await manager.findOne(Event, { where: { id: schedule.eventId } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      const startAt = dto.startAt ? new Date(dto.startAt) : schedule.startAt;
      const endAt = dto.endAt ? new Date(dto.endAt) : schedule.endAt;

      if (startAt >= endAt) {
        throw new BadRequestException('Schedule end time must be after start time.');
      }

      if (startAt < event.eventStartAt || endAt > event.eventEndAt) {
        throw new BadRequestException('Schedule must fall within the event start and end time.');
      }

      const overlap = await manager
        .getRepository(EventSchedule)
        .createQueryBuilder('schedule')
        .where('schedule.event_id = :eventId', { eventId: schedule.eventId })
        .andWhere('schedule.id != :id', { id })
        .andWhere('schedule.start_at < :end', { end: endAt })
        .andWhere('schedule.end_at > :start', { start: startAt })
        .getCount();

      if (overlap > 0) {
        throw new BadRequestException('Schedule overlaps with an existing session.');
      }

      if (dto.title !== undefined) {
        schedule.title = dto.title;
      }

      if (dto.description !== undefined) {
        schedule.description = dto.description;
      }

      schedule.startAt = startAt;
      schedule.endAt = endAt;

      if (dto.venueName !== undefined) {
        schedule.venueName = dto.venueName;
      }

      if (dto.venueAddress !== undefined) {
        schedule.venueAddress = dto.venueAddress;
      }

      if (dto.meetingUrl !== undefined) {
        schedule.meetingUrl = dto.meetingUrl;
      }

      if (dto.displayOrder !== undefined) {
        schedule.displayOrder = dto.displayOrder;
      }

      schedule.updatedBy = updatedBy;

      const saved = await manager.save(EventSchedule, schedule);

      await this.auditLogsService.record({
        actorUserId: updatedBy,
        action: 'EVENT_SCHEDULE_UPDATED',
        entityType: 'EVENT_SCHEDULE',
        entityId: saved.id,
        description: `Updated schedule "${saved.title}"`,
        oldValues,
        newValues: this.snapshotSchedule(saved),
        ...requestInfo,
      });

      if (event.status === 'PUBLISHED') {
        await this.notifyScheduleChange(event, saved, updatedBy, requestInfo);
      }

      return saved;
    });
  }

  async reorder(eventId: string, dto: ReorderSchedulesDto, reorderedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const event = await manager.findOne(Event, { where: { id: eventId } });
      if (!event) {
        throw new NotFoundException('Event not found.');
      }

      const schedules = await manager.find(EventSchedule, {
        where: { eventId },
        order: { displayOrder: 'ASC' },
      });

      const scheduleIds = new Set(schedules.map((s) => s.id));
      for (const item of dto.items) {
        if (!scheduleIds.has(item.scheduleId)) {
          throw new NotFoundException(`Schedule ${item.scheduleId} not found for this event.`);
        }
      }

      const oldOrders: Record<string, number> = {};
      for (const schedule of schedules) {
        oldOrders[schedule.id] = schedule.displayOrder;
      }

      for (const item of dto.items) {
        const schedule = schedules.find((s) => s.id === item.scheduleId);
        if (schedule) {
          schedule.displayOrder = item.displayOrder;
          schedule.updatedBy = reorderedBy;
          await manager.save(EventSchedule, schedule);
        }
      }

      await this.auditLogsService.record({
        actorUserId: reorderedBy,
        action: 'EVENT_SCHEDULE_REORDERED',
        entityType: 'EVENT_SCHEDULE',
        entityId: eventId,
        description: `Reordered schedules for event ${eventId}`,
        oldValues: oldOrders,
        newValues: Object.fromEntries(
          dto.items.map((item) => [item.scheduleId, item.displayOrder]),
        ),
        ...requestInfo,
      });

      return { success: true, message: 'Schedules reordered successfully.' };
    });
  }

  async remove(id: string, removedBy: string, requestInfo: AuditRequestInfo) {
    const schedule = await this.findOne(id);

    const event = await this.eventRepository.findOne({
      where: { id: schedule.eventId },
    });

    const oldValues = this.snapshotSchedule(schedule);

    await this.scheduleRepository.softRemove(schedule);

    await this.auditLogsService.record({
      actorUserId: removedBy,
      action: 'EVENT_SCHEDULE_DELETED',
      entityType: 'EVENT_SCHEDULE',
      entityId: schedule.id,
      description: `Deleted schedule "${schedule.title}"`,
      oldValues,
      ...requestInfo,
    });

    if (event && event.status === 'PUBLISHED') {
      await this.notificationService.create({
        recipientId: '',
        type: NotificationType.SYSTEM,
        title: `Session Removed: ${schedule.title}`,
        message: `The session "${schedule.title}" has been removed from event ${event.title}.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_SCHEDULE',
        entityId: schedule.id,
        metadata: { eventId: event.id },
      });
    }
  }

  private async notifyScheduleChange(
    event: Event,
    schedule: EventSchedule,
    changedBy: string,
    requestInfo: AuditRequestInfo,
  ): Promise<void> {
    await this.notificationService.create({
      recipientId: '',
      type: NotificationType.SYSTEM,
      title: `Schedule Updated: ${schedule.title}`,
      message: `The session "${schedule.title}" for event "${event.title}" has been updated.`,
      channel: NotificationChannel.IN_APP,
      priority: NotificationPriority.NORMAL,
      entityType: 'EVENT_SCHEDULE',
      entityId: schedule.id,
      metadata: { eventId: event.id, scheduleId: schedule.id },
    });
  }
}
