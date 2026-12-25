import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AnnouncementsService } from './announcements.service.js';
import { EventAnnouncement } from '../../entities/event-announcement.entity.js';
import { Event } from '../../entities/event.entity.js';
import { EventRegistration } from '../../entities/event-registration.entity.js';
import { User } from '../../../users/entities/user.entity.js';
import { EventAnnouncementStatus } from '../../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../../enums/event-announcement-audience.enum.js';
import { NotificationService } from '../../../notifications/services/notification.service.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { CreateEventAnnouncementDto } from '../dto/create-event-announcement.dto.js';
import type { UpdateEventAnnouncementDto } from '../dto/update-event-announcement.dto.js';

const ANNOUNCEMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const EVENT_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildAnnouncement(overrides: Partial<EventAnnouncement> = {}) {
  return {
    id: ANNOUNCEMENT_ID,
    eventId: EVENT_ID,
    title: 'Venue change notice',
    message: 'The venue has been changed to Building B.',
    audience: EventAnnouncementAudience.ALL_REGISTERED,
    status: EventAnnouncementStatus.DRAFT,
    createdBy: ACTOR_ID,
    updatedBy: ACTOR_ID,
    publishedBy: null,
    publishedAt: null,
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

function buildQb() {
  return {
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(null),
    getMany: vi.fn().mockResolvedValue([]),
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    getCount: vi.fn().mockResolvedValue(0),
    getRawMany: vi.fn().mockResolvedValue([]),
  };
}

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;

  let announcementRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
  };
  let eventRepository: { findOne: ReturnType<typeof vi.fn> };
  let registrationRepository: { createQueryBuilder: ReturnType<typeof vi.fn> };
  let userRepository: { findOne: ReturnType<typeof vi.fn> };
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    getRepository: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let notificationService: { create: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    announcementRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
      create: vi.fn((input: unknown) => input),
      save: vi.fn(async (announcement: unknown) => announcement),
      softRemove: vi.fn().mockResolvedValue(undefined),
    };

    eventRepository = { findOne: vi.fn() };
    registrationRepository = { createQueryBuilder: vi.fn() };
    userRepository = { findOne: vi.fn() };

    const qbAnn = buildQb();
    const qbReg = buildQb();
    announcementRepository.createQueryBuilder.mockReturnValue(qbAnn);
    registrationRepository.createQueryBuilder.mockReturnValue(qbReg);

    manager = {
      findOne: vi.fn(),
      getRepository: vi.fn((entity: unknown) => {
        if (entity === EventRegistration) return registrationRepository;
        if (entity === User) return userRepository;
        return announcementRepository;
      }),
      save: vi.fn(async (announcement: unknown) => announcement),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    notificationService = { create: vi.fn().mockResolvedValue(undefined) };
    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnouncementsService,
        {
          provide: getRepositoryToken(EventAnnouncement),
          useValue: announcementRepository,
        },
        { provide: getRepositoryToken(Event), useValue: eventRepository },
        {
          provide: getRepositoryToken(EventRegistration),
          useValue: registrationRepository,
        },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: NotificationService, useValue: notificationService },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<AnnouncementsService>(AnnouncementsService);
  });

  describe('create', () => {
    const dto: CreateEventAnnouncementDto = {
      eventId: EVENT_ID,
      title: 'Venue change notice',
      message: 'The venue has been changed to Building B.',
      audience: EventAnnouncementAudience.ALL_REGISTERED,
    };

    it('creates a draft announcement and records an audit event', async () => {
      const event = { id: EVENT_ID };
      const saved = buildAnnouncement();
      eventRepository.findOne.mockResolvedValue(event);
      announcementRepository.create.mockReturnValue(saved);
      announcementRepository.save.mockResolvedValue(saved);

      const result = await service.create(dto, ACTOR_ID, {
        ipAddress: '127.0.0.1',
        requestId: 'request-1',
      });

      expect(result).toBe(saved);
      expect(announcementRepository.create).toHaveBeenCalledWith({
        ...dto,
        status: EventAnnouncementStatus.DRAFT,
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'EVENT_ANNOUNCEMENT_CREATED',
          entityType: 'EVENT_ANNOUNCEMENT',
          entityId: saved.id,
        }),
      );
    });

    it('throws NotFoundException when the event does not exist', async () => {
      eventRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto, ACTOR_ID, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findAll', () => {
    it('returns paginated announcements ordered by createdAt desc', async () => {
      const items = [buildAnnouncement()];
      const qb = announcementRepository.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([items, 1]);

      const result = await service.findAll({ page: 2, limit: 5 });

      expect(result).toEqual({
        items,
        total: 1,
        page: 2,
        limit: 5,
        totalPages: 1,
      });
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
      expect(qb.orderBy).toHaveBeenCalledWith(
        'announcement.created_at',
        'DESC',
      );
    });

    it('applies event, status, audience, isPublished, and search filters', async () => {
      const qb = announcementRepository.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({
        eventId: EVENT_ID,
        status: EventAnnouncementStatus.PUBLISHED,
        audience: EventAnnouncementAudience.APPROVED,
        isPublished: true,
        search: 'venue',
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        'announcement.event_id = :eventId',
        { eventId: EVENT_ID },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'announcement.status = :status',
        { status: EventAnnouncementStatus.PUBLISHED },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'announcement.audience = :audience',
        { audience: EventAnnouncementAudience.APPROVED },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'announcement.status = :published',
        { published: EventAnnouncementStatus.PUBLISHED },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(announcement.title ILIKE :search OR announcement.message ILIKE :search)',
        { search: '%venue%' },
      );
    });
  });

  describe('findOne', () => {
    it('returns an announcement', async () => {
      const announcement = buildAnnouncement();
      announcementRepository.findOne.mockResolvedValue(announcement);

      await expect(service.findOne(ANNOUNCEMENT_ID)).resolves.toBe(
        announcement,
      );
    });

    it('throws NotFoundException when missing', async () => {
      announcementRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne(ANNOUNCEMENT_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const dto: UpdateEventAnnouncementDto = {
      title: 'Venue change notice revised',
    };

    it('updates provided fields and records old/new values', async () => {
      const announcement = buildAnnouncement();
      const saved = buildAnnouncement({ title: 'Venue change notice revised' });
      announcementRepository.findOne.mockResolvedValue(announcement);
      announcementRepository.save.mockResolvedValue(saved);

      const result = await service.update(
        ANNOUNCEMENT_ID,
        dto,
        ACTOR_ID,
        {},
      );

      expect(result).toBe(saved);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'EVENT_ANNOUNCEMENT_UPDATED',
          entityType: 'EVENT_ANNOUNCEMENT',
          entityId: ANNOUNCEMENT_ID,
          oldValues: expect.objectContaining({ title: 'Venue change notice' }),
          newValues: expect.objectContaining({
            title: 'Venue change notice revised',
          }),
        }),
      );
    });

    it('throws NotFoundException when missing', async () => {
      announcementRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(ANNOUNCEMENT_ID, dto, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('publish', () => {
    it('publishes a draft announcement, sends notifications, and records audit', async () => {
      const announcement = buildAnnouncement({ status: EventAnnouncementStatus.DRAFT });
      const saved = buildAnnouncement({
        status: EventAnnouncementStatus.PUBLISHED,
        publishedBy: ACTOR_ID,
      });
      const event = { id: EVENT_ID };
      manager.findOne
        .mockResolvedValueOnce(announcement)
        .mockResolvedValueOnce(event);
      manager.save.mockResolvedValue(saved);
      registrationRepository.createQueryBuilder.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getRawMany: vi.fn().mockResolvedValue([{ userId: 'user-1' }]),
      });

      notificationService.create.mockResolvedValue(undefined);

      const result = await service.publish(ANNOUNCEMENT_ID, ACTOR_ID, {});

      expect(result).toBe(saved);
      expect(notificationService.create).toHaveBeenCalledWith({
        recipientId: 'user-1',
        type: expect.anything(),
        title: saved.title,
        message: saved.message,
        channel: expect.anything(),
        priority: expect.anything(),
        entityType: 'EVENT_ANNOUNCEMENT',
        entityId: saved.id,
        metadata: { eventId: EVENT_ID },
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_ANNOUNCEMENT_PUBLISHED',
          entityId: ANNOUNCEMENT_ID,
        }),
      );
    });

    it('rejects publishing a non-draft announcement', async () => {
      manager.findOne.mockResolvedValue(
        buildAnnouncement({ status: EventAnnouncementStatus.PUBLISHED }),
      );

      await expect(
        service.publish(ANNOUNCEMENT_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when the announcement is missing', async () => {
      manager.findOne.mockResolvedValue(null);

      await expect(
        service.publish(ANNOUNCEMENT_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('archive', () => {
    it('archives a non-archived announcement and records an audit event', async () => {
      const announcement = buildAnnouncement({
        status: EventAnnouncementStatus.PUBLISHED,
      });
      const saved = buildAnnouncement({ status: EventAnnouncementStatus.ARCHIVED });
      announcementRepository.findOne.mockResolvedValue(announcement);
      announcementRepository.save.mockResolvedValue(saved);

      const result = await service.archive(ANNOUNCEMENT_ID, ACTOR_ID, {});

      expect(result.status).toBe(EventAnnouncementStatus.ARCHIVED);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_ANNOUNCEMENT_ARCHIVED',
          entityId: ANNOUNCEMENT_ID,
        }),
      );
    });

    it('rejects archiving an already archived announcement', async () => {
      announcementRepository.findOne.mockResolvedValue(
        buildAnnouncement({ status: EventAnnouncementStatus.ARCHIVED }),
      );

      await expect(
        service.archive(ANNOUNCEMENT_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('removes a non-published announcement and records an audit event', async () => {
      const announcement = buildAnnouncement({ status: EventAnnouncementStatus.DRAFT });
      announcementRepository.findOne.mockResolvedValue(announcement);

      await expect(
        service.remove(ANNOUNCEMENT_ID, ACTOR_ID, {}),
      ).resolves.toBeUndefined();

      expect(announcementRepository.softRemove).toHaveBeenCalledWith(
        announcement,
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_ANNOUNCEMENT_DELETED',
          entityId: ANNOUNCEMENT_ID,
        }),
      );
    });

    it('rejects removing a published announcement', async () => {
      announcementRepository.findOne.mockResolvedValue(
        buildAnnouncement({ status: EventAnnouncementStatus.PUBLISHED }),
      );

      await expect(
        service.remove(ANNOUNCEMENT_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(announcementRepository.softRemove).not.toHaveBeenCalled();
    });
  });
});
