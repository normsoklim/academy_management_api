import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CourseCategoriesService } from './course-categories.service.js';
import { CourseCategory } from './entities/course-category.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

const CATEGORY_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c02';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildCategory(
  overrides: Partial<CourseCategory> = {},
): CourseCategory {
  return {
    id: CATEGORY_ID,
    name: 'Web Development',
    code: 'WEB_DEVELOPMENT',
    description: 'Courses related to modern web development.',
    isActive: true,
    courses: [],
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    ...overrides,
  };
}

describe('CourseCategoriesService', () => {
  let service: CourseCategoriesService;

  let categoryRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let txCategoryRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let manager: { getRepository: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    categoryRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    txCategoryRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<CourseCategory>) => input as CourseCategory),
      save: vi.fn(async (category: CourseCategory) => category),
    };

    manager = {
      getRepository: vi.fn(() => txCategoryRepository),
    };

    const dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CourseCategoriesService,
        {
          provide: getRepositoryToken(CourseCategory),
          useValue: categoryRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<CourseCategoriesService>(CourseCategoriesService);
  });

  describe('create', () => {
    const dto = {
      name: 'Web Development',
      code: 'WEB_DEVELOPMENT',
      description: 'Courses related to modern web development.',
    };

    it('creates an active category and records an audit event', async () => {
      txCategoryRepository.findOne.mockResolvedValue(null);
      const saved = buildCategory();
      txCategoryRepository.save.mockResolvedValue(saved);

      await expect(
        service.create(dto, ACTOR_ID, {
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
      ).resolves.toBe(saved);

      expect(txCategoryRepository.create).toHaveBeenCalledWith({
        name: 'Web Development',
        code: 'WEB_DEVELOPMENT',
        description: 'Courses related to modern web development.',
        isActive: true,
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'COURSE_CATEGORY_CREATED',
          entityType: 'COURSE_CATEGORY',
          entityId: saved.id,
          description: 'Course category created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
    });

    it('rejects a duplicate category name or code', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(txCategoryRepository.findOne).toHaveBeenCalledWith({
        where: [{ code: 'WEB_DEVELOPMENT' }, { name: 'Web Development' }],
      });
      expect(txCategoryRepository.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txCategoryRepository.findOne.mockResolvedValue(null);
      txCategoryRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    it('returns categories ordered by name', async () => {
      const categories = [buildCategory()];
      categoryRepository.find.mockResolvedValue(categories);

      await expect(service.findAll()).resolves.toBe(categories);
      expect(categoryRepository.find).toHaveBeenCalledWith({
        order: { name: 'ASC' },
      });
    });
  });

  describe('findOne', () => {
    it('returns a category by id', async () => {
      const category = buildCategory();
      categoryRepository.findOne.mockResolvedValue(category);

      await expect(service.findOne(CATEGORY_ID)).resolves.toBe(category);
      expect(categoryRepository.findOne).toHaveBeenCalledWith({
        where: { id: CATEGORY_ID },
      });
    });

    it('throws NotFoundException when the category does not exist', async () => {
      categoryRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne(CATEGORY_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates only provided fields and records before-and-after audit values', async () => {
      const category = buildCategory();
      txCategoryRepository.findOne.mockResolvedValue(category);

      const result = await service.update(
        CATEGORY_ID,
        {
          isActive: false,
          name: undefined as unknown as string,
        },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.isActive).toBe(false);
      expect(result.name).toBe('Web Development');
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'COURSE_CATEGORY_UPDATED',
          entityType: 'COURSE_CATEGORY',
          entityId: CATEGORY_ID,
          description: 'Course category updated.',
          oldValues: expect.objectContaining({ isActive: true }),
          newValues: expect.objectContaining({ isActive: false }),
          requestId: 'request-2',
        }),
        manager,
      );
    });

    it('throws NotFoundException when the category does not exist', async () => {
      txCategoryRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(CATEGORY_ID, { isActive: false }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txCategoryRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());
      txCategoryRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(CATEGORY_ID, { name: 'Programming' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
