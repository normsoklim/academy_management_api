import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Event } from '../../entities/event.entity.js';
import { EventRegistration } from '../../entities/event-registration.entity.js';
import { EventRegistrationStatus } from '../../enums/event-registration-status.enum.js';
import { EventParticipantType } from '../../enums/event-participant-type.enum.js';
import { EventCategory } from '../../entities/event-category.entity.js';

import { EventReportFilterDto } from '../dto/event-report-filter.dto.js';
import { EventRegistrationReportFilterDto } from '../dto/event-registration-report-filter.dto.js';

interface CapacityUtilization {
  eventId: string;
  title: string;
  category: string | null;
  eventType: string | null;
  capacity: number | null;
  approvedCount: number;
  utilization: number | null;
}

interface PopularEvent {
  eventId: string;
  title: string;
  category: string | null;
  startDate: Date | null;
  approvedCount: number;
  pendingCount: number;
  waitlistedCount: number;
}

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(EventRegistration)
    private readonly registrationRepository: Repository<EventRegistration>,
    @InjectRepository(EventCategory)
    private readonly categoryRepository: Repository<EventCategory>,
  ) {}

  async overview(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .where('event.deleted_at IS NULL');

    this.applyEventFilters(qb, filter);

    const [events, registrationStats] = await Promise.all([
      qb.getMany(),
      this.registrationRepository
        .createQueryBuilder('registration')
        .where('registration.deleted_at IS NULL')
        .getMany(),
    ]);

    const totalEvents = events.length;
    const statusCounts = events.reduce(
      (acc, event) => {
        acc[event.status] = (acc[event.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    const registrationCounts = registrationStats.reduce(
      (acc, reg) => {
        acc[reg.status] = (acc[reg.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    return {
      totalEvents,
      draftEvents: statusCounts['DRAFT'] || 0,
      publishedEvents: statusCounts['PUBLISHED'] || 0,
      cancelledEvents: statusCounts['CANCELLED'] || 0,
      completedEvents: statusCounts['COMPLETED'] || 0,
      totalRegistrations: registrationStats.length,
      approvedRegistrations: registrationCounts['APPROVED'] || 0,
      pendingRegistrations: registrationCounts['PENDING'] || 0,
      waitlistedRegistrations: registrationCounts['WAITLISTED'] || 0,
      cancelledRegistrations: registrationCounts['CANCELLED'] || 0,
      rejectedRegistrations: registrationCounts['REJECTED'] || 0,
    };
  }

  async byStatus(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .select('event.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('event.deleted_at IS NULL')
      .groupBy('event.status');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row) => ({
      status: row.status,
      count: parseInt(row.count, 10),
    }));
  }

  async byCategory(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .select('category.name', 'category')
      .addSelect('COUNT(*)', 'count')
      .leftJoin('event.category', 'category')
      .where('event.deleted_at IS NULL')
      .groupBy('category.name');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row) => ({
      category: row.category,
      count: parseInt(row.count, 10),
    }));
  }

  async byMonth(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .select("DATE_TRUNC('month', event.event_start_at)", 'month')
      .addSelect("COUNT(*)", 'eventCount')
      .addSelect(
        "COUNT(*) FILTER (WHERE event.status = 'PUBLISHED')",
        'publishedCount',
      )
      .addSelect(
        "COUNT(*) FILTER (WHERE event.status = 'COMPLETED')",
        'completedCount',
      )
      .where('event.deleted_at IS NULL')
      .groupBy('month')
      .orderBy('month', 'ASC');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row) => ({
      month: row.month,
      events: parseInt(row.eventCount, 10),
      published: parseInt(row.publishedCount, 10),
      completed: parseInt(row.completedCount, 10),
    }));
  }

  async registrations(filter?: EventRegistrationReportFilterDto) {
    const qb = this.registrationRepository
      .createQueryBuilder('registration')
      .select('registration.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('registration.deleted_at IS NULL')
      .groupBy('registration.status');

    if (filter?.eventId) {
      qb.andWhere('registration.event_id = :eventId', { eventId: filter.eventId });
    }

    if (filter?.startDate) {
      qb.andWhere('registration.registered_at >= :startDate', { startDate: filter.startDate });
    }

    if (filter?.endDate) {
      qb.andWhere('registration.registered_at <= :endDate', { endDate: filter.endDate });
    }

    if (filter?.participantType) {
      qb.andWhere('registration.participant_type = :participantType', { participantType: filter.participantType });
    }

    if (filter?.status) {
      qb.andWhere('registration.status = :status', { status: filter.status });
    }

    const result = await qb.getRawMany();

    return result.map((row) => ({
      status: row.status,
      count: parseInt(row.count, 10),
    }));
  }

  async participants(filter?: EventRegistrationReportFilterDto) {
    const qb = this.registrationRepository
      .createQueryBuilder('registration')
      .select('registration.participant_type', 'participantType')
      .addSelect('COUNT(*)', 'count')
      .where('registration.deleted_at IS NULL')
      .groupBy('registration.participant_type');

    if (filter?.eventId) {
      qb.andWhere('registration.event_id = :eventId', { eventId: filter.eventId });
    }

    if (filter?.startDate) {
      qb.andWhere('registration.registered_at >= :startDate', { startDate: filter.startDate });
    }

    if (filter?.endDate) {
      qb.andWhere('registration.registered_at <= :endDate', { endDate: filter.endDate });
    }

    const result = await qb.getRawMany();

    return result.map((row) => ({
      participantType: row.participantType,
      count: parseInt(row.count, 10),
    }));
  }

  async popularEvents(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .leftJoin('event.category', 'category')
      .leftJoin(
        'event.registrations',
        'registration',
        'registration.deleted_at IS NULL',
      )
      .select('event.id', 'eventId')
      .addSelect('event.title', 'title')
      .addSelect('category.name', 'category')
      .addSelect('event.event_start_at', 'startDate')
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'APPROVED')",
        'approvedCount',
      )
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'PENDING')",
        'pendingCount',
      )
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'WAITLISTED')",
        'waitlistedCount',
      )
      .where('event.deleted_at IS NULL')
      .groupBy('event.id, category.name, event.event_start_at')
      .orderBy('approvedCount', 'DESC');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row, index) => ({
      rank: index + 1,
      eventId: row.eventId,
      title: row.title,
      category: row.category,
      startDate: row.startDate,
      approvedCount: parseInt(row.approvedCount, 10),
      pendingCount: parseInt(row.pendingCount, 10),
      waitlistedCount: parseInt(row.waitlistedCount, 10),
    }));
  }

  async capacity(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .leftJoin('event.category', 'category')
      .leftJoin(
        'event.registrations',
        'registration',
        "registration.deleted_at IS NULL AND registration.status = 'APPROVED'",
      )
      .select('event.id', 'eventId')
      .addSelect('event.title', 'title')
      .addSelect('category.name', 'category')
      .addSelect('event.event_type', 'eventType')
      .addSelect('event.capacity', 'capacity')
      .addSelect('COUNT(registration.id)', 'approvedCount')
      .where('event.deleted_at IS NULL')
      .groupBy('event.id, category.name, event.event_type, event.capacity')
      .orderBy('event.title', 'ASC');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row) => ({
      eventId: row.eventId,
      title: row.title,
      category: row.category,
      eventType: row.eventType,
      capacity: row.capacity ? parseInt(row.capacity, 10) : null,
      approvedCount: parseInt(row.approvedCount, 10),
      utilization:
        row.capacity && parseInt(row.capacity, 10) > 0
          ? Math.round(
              (parseInt(row.approvedCount, 10) / parseInt(row.capacity, 10)) * 100,
            )
          : null,
    }));
  }

  async export(filter?: EventReportFilterDto) {
    const qb = this.eventRepository
      .createQueryBuilder('event')
      .leftJoin('event.category', 'category')
      .leftJoin(
        'event.registrations',
        'registration',
        'registration.deleted_at IS NULL',
      )
      .select('event.title', 'eventTitle')
      .addSelect('category.name', 'category')
      .addSelect('event.event_type', 'eventType')
      .addSelect('event.event_start_at', 'startDate')
      .addSelect('event.event_end_at', 'endDate')
      .addSelect('event.capacity', 'capacity')
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'APPROVED')",
        'approved',
      )
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'PENDING')",
        'pending',
      )
      .addSelect(
        "COUNT(*) FILTER (WHERE registration.status = 'WAITLISTED')",
        'waitlisted',
      )
      .addSelect('event.status', 'status')
      .where('event.deleted_at IS NULL')
      .groupBy(
        'event.id, category.name, event.event_type, event.event_start_at, event.event_end_at, event.capacity, event.status',
      )
      .orderBy('event.title', 'ASC');

    this.applyEventFilters(qb, filter);

    const result = await qb.getRawMany();

    return result.map((row) => ({
      eventTitle: row.eventTitle,
      category: row.category,
      eventType: row.eventType,
      startDate: row.startDate,
      endDate: row.endDate,
      capacity: row.capacity ? parseInt(row.capacity, 10) : 'Unlimited',
      approved: parseInt(row.approved, 10),
      pending: parseInt(row.pending, 10),
      waitlisted: parseInt(row.waitlisted, 10),
      status: row.status,
    }));
  }

  private applyEventFilters(qb: any, filter?: EventReportFilterDto): void {
    if (filter?.startDate) {
      qb.andWhere('event.event_start_at >= :startDate', { startDate: filter.startDate });
    }

    if (filter?.endDate) {
      qb.andWhere('event.event_start_at <= :endDate', { endDate: filter.endDate });
    }

    if (filter?.categoryId) {
      qb.andWhere('event.category_id = :categoryId', { categoryId: filter.categoryId });
    }

    if (filter?.status) {
      qb.andWhere('event.status = :status', { status: filter.status });
    }

    if (filter?.eventType) {
      qb.andWhere('event.event_type = :eventType', { eventType: filter.eventType });
    }

    if (filter?.visibility) {
      qb.andWhere('event.visibility = :visibility', { visibility: filter.visibility });
    }

    if (filter?.search) {
      qb.andWhere('event.title ILIKE :search', { search: `%${filter.search}%` });
    }
  }
}
