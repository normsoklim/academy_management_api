import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CategoriesService } from './categories.service.js';
import { EventCategory } from '../../entities/event-category.entity.js';
import { Event } from '../../entities/event.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { CreateEventCategoryDto } from '../dto/create-event-category.dto.js';
import type { UpdateEventCategoryDto } from '../dto/update-event-category.dto.js';

const CATEGORY_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildCategory(overrides: Partial<EventCategory> = {}): EventCategory {
  return {
    id: CATEGORY_ID,
    name: 'Workshop',
    slug: 'workshop',
    description: null,
    isActive: true,
    displayOrder: 0,
    createdBy: null,
    updatedBy: null,
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

function buildQb() {
  return {
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    withDeleted: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(null),
    getMany: vi.fn().mockResolvedValue([]),
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    getCount: vi.fn().mockResolvedValue(0),
    getRawMany: vi.fn().mockResolvedValue([]),
  };
}

describe('CategoriesService', () => {
  let service: CategoriesService;

  let categoryRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
  };
  let eventRepository: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    categoryRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
      save: vi.fn(async (category: EventCategory) => category),
      softRemove: vi.fn().mockResolvedValue(undefined),
    };

    eventRepository = {
      createQueryBuilder: vi.fn(),
    };

    const qbCat = buildQb();
    const qbEvent = buildQb();
    categoryRepository.createQueryBuilder.mockReturnValue(qbCat);
    eventRepository.createQueryBuilder.mockReturnValue(qbEvent);

    manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === EventCategory ? categoryRepository : eventRepository,
      ),
      findOne: vi.fn(),
      save: vi.fn(async (category: EventCategory) => category),
      create: vi.fn((entity: unknown, input: unknown) => input),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: getRepositoryToken(EventCategory),
          useValue: categoryRepository,
        },
        {
          provide: getRepositoryToken(Event),
          useValue: eventRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  describe('create', () => {
    const dto: CreateEventCategoryDto = {
      name: 'Workshop',
      slug: 'workshop',
      description: 'Practical training',
      isActive: true,
      displayOrder: 1,
    };

    it('creates a category, generates a slug, and records an audit event', async () => {
      const saved = buildCategory();
      categoryRepository.findOne.mockResolvedValue(null);
      manager.save.mockResolvedValue(saved);

      const result = await service.create(dto, ACTOR_ID, {
        ipAddress: '127.0.0.1',
        requestId: 'request-1',
      });

      expect(result).toBe(saved);
      expect(manager.create).toHaveBeenCalledWith(EventCategory, {
        name: 'Workshop',
        slug: 'workshop',
        description: 'Practical training',
        isActive: true,
        displayOrder: 1,
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'EVENT_CATEGORY_CREATED',
          entityType: 'EVENT_CATEGORY',
          entityId: saved.id,
        }),
      );
    });

    it('derives the slug from the name when no slug is provided', async () => {
      const saved = buildCategory();
      categoryRepository.findOne.mockResolvedValue(null);
      manager.save.mockResolvedValue(saved);

      await service.create({ ...dto, slug: undefined as unknown as string }, ACTOR_ID, {});

      expect(manager.create).toHaveBeenCalledWith(
        EventCategory,
        expect.objectContaining({ slug: 'workshop' }),
      );
    });

    it('rejects a name without letters or numbers', async () => {
      await expect(
        service.create(
          { ...dto, name: '   ---   ', slug: undefined as unknown as string },
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('maps a unique violation to a conflict', async () => {
      categoryRepository.findOne.mockResolvedValue(null);
      manager.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.create(dto, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns paginated categories ordered by display order and name', async () => {
      const items = [buildCategory()];
      const qb = categoryRepository.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([items, 1]);

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result).toEqual({
        items,
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      expect(qb.orderBy).toHaveBeenCalledWith(
        'category.display_order',
        'ASC',
      );
      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(10);
    });

    it('applies search and isActive filters', async () => {
      const qb = categoryRepository.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({
        search: 'workshop',
        isActive: true,
      });

      expect(qb.where).toHaveBeenCalledWith(
        'category.name ILIKE :search',
        { search: '%workshop%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'category.is_active = :isActive',
        { isActive: true },
      );
    });
  });

  describe('findOne', () => {
    it('returns a category', async () => {
      const category = buildCategory();
      categoryRepository.findOne.mockResolvedValue(category);

      await expect(service.findOne(CATEGORY_ID)).resolves.toBe(category);
    });

    it('throws NotFoundException when missing', async () => {
      categoryRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne(CATEGORY_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const dto: UpdateEventCategoryDto = {
      name: 'Workshop Revised',
      displayOrder: 5,
    };

    it('updates provided fields and records old/new values', async () => {
      const category = buildCategory();
      const saved = buildCategory({ name: 'Workshop Revised' });
      manager.findOne.mockResolvedValue(category);
      manager.save.mockResolvedValue(saved);

      const result = await service.update(CATEGORY_ID, dto, ACTOR_ID, {});

      expect(result).toBe(saved);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'EVENT_CATEGORY_UPDATED',
          entityType: 'EVENT_CATEGORY',
          entityId: CATEGORY_ID,
          oldValues: expect.objectContaining({ name: 'Workshop' }),
          newValues: expect.objectContaining({ name: 'Workshop Revised' }),
        }),
      );
    });

    it('throws NotFoundException when missing', async () => {
      manager.findOne.mockResolvedValue(null);

      await expect(
        service.update(CATEGORY_ID, dto, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a unique violation to a conflict', async () => {
      const category = buildCategory();
      manager.findOne.mockResolvedValue(category);
      manager.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(CATEGORY_ID, dto, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('activate', () => {
    it('activates an inactive category and records an audit event', async () => {
      const category = buildCategory({ isActive: false });
      const saved = buildCategory({ isActive: true });
      manager.findOne.mockResolvedValue(category);
      manager.save.mockResolvedValue(saved);

      const result = await service.activate(CATEGORY_ID, ACTOR_ID, {});

      expect(result.isActive).toBe(true);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_CATEGORY_ACTIVATED',
          entityId: CATEGORY_ID,
        }),
      );
    });

    it('rejects activating an already active category', async () => {
      manager.findOne.mockResolvedValue(buildCategory({ isActive: true }));

      await expect(
        service.activate(CATEGORY_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('deactivate', () => {
    it('deactivates an active category and records an audit event', async () => {
      const category = buildCategory({ isActive: true });
      const saved = buildCategory({ isActive: false });
      manager.findOne.mockResolvedValue(category);
      manager.save.mockResolvedValue(saved);

      const result = await service.deactivate(CATEGORY_ID, ACTOR_ID, {});

      expect(result.isActive).toBe(false);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_CATEGORY_DEACTIVATED',
          entityId: CATEGORY_ID,
        }),
      );
    });

    it('rejects deactivating an already inactive category', async () => {
      manager.findOne.mockResolvedValue(buildCategory({ isActive: false }));

      await expect(
        service.deactivate(CATEGORY_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('soft-removes a category with no events and records an audit event', async () => {
      const category = buildCategory();
      categoryRepository.findOne.mockResolvedValue(category);
      const qb = eventRepository.createQueryBuilder();
      qb.getCount.mockResolvedValue(0);

      await expect(
        service.remove(CATEGORY_ID, ACTOR_ID, {}),
      ).resolves.toBeUndefined();

      expect(categoryRepository.softRemove).toHaveBeenCalledWith(category);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'EVENT_CATEGORY_DELETED',
          entityId: CATEGORY_ID,
        }),
      );
    });

    it('rejects removing a category that still has events', async () => {
      const category = buildCategory();
      categoryRepository.findOne.mockResolvedValue(category);
      const qb = eventRepository.createQueryBuilder();
      qb.getCount.mockResolvedValue(3);

      await expect(
        service.remove(CATEGORY_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(categoryRepository.softRemove).not.toHaveBeenCalled();
    });
  });
});
