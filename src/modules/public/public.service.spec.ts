import { Test, TestingModule } from '@nestjs/testing';

import { PublicService } from './public.service.js';
import { CoursesService } from '../courses/courses.service.js';
import { BatchesService } from '../batches/batches.service.js';
import { CourseLevel } from '../courses/enums/course-level.enum.js';
import { LearningMode } from '../courses/dto/public-course-query.dto.js';
import type { PublicCourseQueryDto } from './dto/public-course-query.dto.js';

describe('PublicService', () => {
  let service: PublicService;

  let coursesService: {
    findPublic: ReturnType<typeof vi.fn>;
    findPublicBySlug: ReturnType<typeof vi.fn>;
  };
  let batchesService: {
    findPublicByCourseSlug: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    coursesService = {
      findPublic: vi.fn().mockResolvedValue({
        data: [{ id: 'course-1', title: 'Course One' }],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      }),
      findPublicBySlug: vi.fn().mockResolvedValue({
        id: 'course-1',
        courseCode: 'CS101',
        title: 'Course One',
        slug: 'course-one',
        shortDescription: null,
        description: null,
        level: 'beginner',
        learningMode: 'online',
        durationHours: 40,
        price: '100.00',
        currency: 'USD',
        thumbnailUrl: null,
        category: { id: 'cat-1', name: 'Tech', code: 'TECH' },
        createdAt: new Date('2026-12-16T00:00:00.000Z'),
      }),
    };

    batchesService = {
      findPublicByCourseSlug: vi.fn().mockResolvedValue([
        { id: 'batch-1', batchCode: 'BATCH-001' },
      ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PublicService,
        { provide: CoursesService, useValue: coursesService },
        { provide: BatchesService, useValue: batchesService },
      ],
    }).compile();

    service = module.get<PublicService>(PublicService);
  });

  describe('getCourses', () => {
    it('delegates to coursesService.findPublic with mapped sort fields', async () => {
      const result = await service.getCourses({
        search: '  web  ',
        categoryId: 'cat-1',
        level: CourseLevel.BEGINNER,
        learningMode: LearningMode.ONLINE,
        page: 2,
        limit: 5,
        sort: 'name',
      });

      expect(coursesService.findPublic).toHaveBeenCalledWith({
        search: '  web  ',
        categoryId: 'cat-1',
        level: 'beginner',
        learningMode: 'online',
        page: 2,
        limit: 5,
        sortBy: 'title',
        sortOrder: 'ASC',
      });
      expect(result).toEqual({
        items: [{ id: 'course-1', title: 'Course One' }],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    });

    it('maps newest sort to createdAt DESC', async () => {
      await service.getCourses({ sort: 'newest' } as PublicCourseQueryDto);

      expect(coursesService.findPublic).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'DESC' }),
      );
    });
  });

  describe('getCourseBySlug', () => {
    it('projects a safe public view', async () => {
      const result = await service.getCourseBySlug('course-one');

      expect(coursesService.findPublicBySlug).toHaveBeenCalledWith('course-one');
      expect(result).toEqual({
        id: 'course-1',
        courseCode: 'CS101',
        name: 'Course One',
        slug: 'course-one',
        shortDescription: null,
        description: null,
        level: 'beginner',
        mode: 'online',
        durationHours: 40,
        price: '100.00',
        currency: 'USD',
        thumbnailUrl: null,
        category: { id: 'cat-1', name: 'Tech', code: 'TECH' },
        createdAt: new Date('2026-12-16T00:00:00.000Z'),
      });
      // Administrative fields must not be exposed.
      expect(result).not.toHaveProperty('createdBy');
      expect(result).not.toHaveProperty('updatedBy');
    });

    it('throws when the course slug is not found', async () => {
      coursesService.findPublicBySlug.mockResolvedValue(null);

      await expect(service.getCourseBySlug('nope')).rejects.toThrow();
    });
  });

  describe('getCourseBatches', () => {
    it('delegates to batchesService.findPublicByCourseSlug', async () => {
      const result = await service.getCourseBatches('course-one', {
        page: 1,
        limit: 10,
      });

      expect(batchesService.findPublicByCourseSlug).toHaveBeenCalledWith(
        'course-one',
        { page: 1, limit: 10 },
      );
      expect(result).toEqual([{ id: 'batch-1', batchCode: 'BATCH-001' }]);
    });
  });
});
