import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CoursesService } from './courses.service.js';
import { Course } from './entities/course.entity.js';
import { CourseCategory } from './entities/course-category.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { CourseLevel } from './enums/course-level.enum.js';
import { CourseStatus } from './enums/course-status.enum.js';
import { CourseCurrency } from './enums/course-currency.enum.js';

const COURSE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f801';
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

function buildCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: COURSE_ID,
    courseCode: 'CRS-2026-000001',
    categoryId: CATEGORY_ID,
    category: buildCategory(),
    title: 'Full Stack Web Development',
    slug: 'full-stack-web-development',
    shortDescription: 'Learn frontend and backend web development.',
    description:
      'A practical course covering HTML, CSS, JavaScript, React, Node.js, and PostgreSQL.',
    learningObjectives: ['Understand HTML and CSS'],
    level: CourseLevel.BEGINNER,
    durationHours: 120,
    price: '150.00',
    currency: CourseCurrency.USD,
    thumbnailUrl: 'https://example.com/course-thumbnail.jpg',
    learningMode: null,
    status: CourseStatus.DRAFT,
    createdBy: ACTOR_ID,
    updatedBy: null,
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

function createSlugQueryBuilder(existingSlugs: string[] = []) {
  const qb = {
    withDeleted: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn(async () => {
      const params = qb.where.mock.calls.at(-1)?.[1] as
        | { slug: string }
        | undefined;
      const slug = params?.slug;

      return slug && existingSlugs.includes(slug)
        ? buildCourse({ slug })
        : null;
    }),
  };

  return qb;
}

describe('CoursesService', () => {
  let service: CoursesService;

  let courseRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txCourseRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txCategoryRepository: { findOne: ReturnType<typeof vi.fn> };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    courseRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    txCourseRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<Course>) => input as Course),
      save: vi.fn(async (course: Course) => course),
      softRemove: vi.fn(async (course: Course) => course),
      createQueryBuilder: vi.fn(() => createSlugQueryBuilder()),
    };
    txCategoryRepository = { findOne: vi.fn() };

    manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === Course ? txCourseRepository : txCategoryRepository,
      ),
      query: vi.fn().mockResolvedValue([{ sequence: '7' }]),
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
        CoursesService,
        {
          provide: getRepositoryToken(Course),
          useValue: courseRepository,
        },
        {
          provide: getRepositoryToken(CourseCategory),
          useValue: { findOne: vi.fn() },
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<CoursesService>(CoursesService);
  });

  describe('create', () => {
    const dto = {
      categoryId: CATEGORY_ID,
      title: 'Full Stack Web Development',
      shortDescription: 'Learn frontend and backend web development.',
      description:
        'A practical course covering HTML, CSS, JavaScript, React, Node.js, and PostgreSQL.',
      learningObjectives: ['Understand HTML and CSS'],
      level: CourseLevel.BEGINNER,
      durationHours: 120,
      price: '150.00',
      currency: CourseCurrency.USD,
      thumbnailUrl: 'https://example.com/course-thumbnail.jpg',
    };

    it('generates a course code and slug, starts as draft, and records an audit event', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());
      const saved = buildCourse();
      txCourseRepository.save.mockResolvedValue(saved);

      await expect(
        service.create(dto, ACTOR_ID, {
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
      ).resolves.toBe(saved);

      const year = new Date().getFullYear();

      expect(manager.query).toHaveBeenCalledWith(
        `SELECT nextval('course_code_seq') AS sequence`,
      );
      expect(txCourseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          courseCode: `CRS-${year}-000007`,
          slug: 'full-stack-web-development',
          status: CourseStatus.DRAFT,
          createdBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'COURSE_CREATED',
          entityType: 'COURSE',
          entityId: saved.id,
          description: 'Course created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
    });

    it('applies defaults when optional fields are omitted', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());
      txCourseRepository.save.mockResolvedValue(buildCourse());

      await service.create(
        {
          categoryId: CATEGORY_ID,
          title: 'Java Programming',
          durationHours: 40,
        },
        ACTOR_ID,
      );

      expect(txCourseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          learningObjectives: [],
          level: CourseLevel.BEGINNER,
          price: '0.00',
          currency: CourseCurrency.USD,
          shortDescription: null,
          description: null,
          thumbnailUrl: null,
        }),
      );
    });

    it('appends a numeric suffix when the slug is already taken', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());
      txCourseRepository.createQueryBuilder.mockReturnValue(
        createSlugQueryBuilder([
          'full-stack-web-development',
          'full-stack-web-development-2',
        ]),
      );
      txCourseRepository.save.mockResolvedValue(buildCourse());

      await service.create(dto, ACTOR_ID);

      expect(txCourseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          slug: 'full-stack-web-development-3',
        }),
      );
    });

    it('rejects a title that produces an empty slug', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());

      await expect(
        service.create(
          { categoryId: CATEGORY_ID, title: '!!!', durationHours: 10 },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('rejects an inactive or missing category', async () => {
      txCategoryRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(txCategoryRepository.findOne).toHaveBeenCalledWith({
        where: { id: CATEGORY_ID, isActive: true },
      });
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());
      txCourseRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    function createQueryBuilder() {
      const qb = {
        leftJoinAndSelect: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        take: vi.fn().mockReturnThis(),
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[buildCourse()], 1]),
      };
      courseRepository.createQueryBuilder.mockReturnValue(qb);
      return qb;
    }

    it('applies search, filters, and pagination', async () => {
      const qb = createQueryBuilder();

      await expect(
        service.findAll({
          page: 2,
          limit: 5,
          search: '  Web ',
          categoryId: CATEGORY_ID,
          level: CourseLevel.BEGINNER,
          status: CourseStatus.DRAFT,
        }),
      ).resolves.toEqual({
        data: [buildCourse()],
        pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('course.courseCode ILIKE :search'),
        { search: '%Web%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('course.title ILIKE :search'),
        { search: '%Web%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'course.categoryId = :categoryId',
        { categoryId: CATEGORY_ID },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('course.level = :level', {
        level: CourseLevel.BEGINNER,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('course.status = :status', {
        status: CourseStatus.DRAFT,
      });
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
    });

    it('uses default pagination when no query values are provided', async () => {
      const qb = createQueryBuilder();

      await service.findAll({ page: 1, limit: 10 });

      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(10);
    });
  });

  describe('findOne', () => {
    it('returns a course with its category', async () => {
      const course = buildCourse();
      courseRepository.findOne.mockResolvedValue(course);

      await expect(service.findOne(COURSE_ID)).resolves.toBe(course);
      expect(courseRepository.findOne).toHaveBeenCalledWith({
        where: { id: COURSE_ID },
        relations: { category: true },
      });
    });

    it('throws NotFoundException when the course does not exist', async () => {
      courseRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne(COURSE_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates only provided fields and records before-and-after audit values', async () => {
      const course = buildCourse();
      txCourseRepository.findOne.mockResolvedValue(course);

      const result = await service.update(
        COURSE_ID,
        {
          price: '200.00',
          title: undefined as unknown as string,
        },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.price).toBe('200.00');
      expect(result.title).toBe('Full Stack Web Development');
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'COURSE_UPDATED',
          entityType: 'COURSE',
          entityId: COURSE_ID,
          description: 'Course information updated.',
          oldValues: expect.objectContaining({ price: '150.00' }),
          newValues: expect.objectContaining({ price: '200.00' }),
          requestId: 'request-2',
        }),
        manager,
      );
    });

    it('regenerates the slug when the title changes', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());
      txCourseRepository.createQueryBuilder.mockReturnValue(
        createSlugQueryBuilder(['java-programming']),
      );

      const result = await service.update(
        COURSE_ID,
        { title: 'Java Programming' },
        ACTOR_ID,
      );

      expect(result.slug).toBe('java-programming-2');
    });

    it('keeps the slug when the title is unchanged', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());

      const result = await service.update(
        COURSE_ID,
        { title: 'Full Stack Web Development' },
        ACTOR_ID,
      );

      expect(result.slug).toBe('full-stack-web-development');
      expect(txCourseRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('validates the category when it changes', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());
      txCategoryRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(
          COURSE_ID,
          { categoryId: '3b9c8d7e-6f5a-4b4c-9d3e-2f1a0b9c8d03' },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the course does not exist', async () => {
      txCourseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(COURSE_ID, { price: '200.00' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());
      txCourseRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(COURSE_ID, { price: '200.00' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('publish', () => {
    it('publishes a complete draft course and records an audit event', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());
      txCategoryRepository.findOne.mockResolvedValue(buildCategory());

      const result = await service.publish(COURSE_ID, ACTOR_ID);

      expect(result.status).toBe(CourseStatus.PUBLISHED);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'COURSE_PUBLISHED',
          entityType: 'COURSE',
          entityId: COURSE_ID,
          newValues: expect.objectContaining({
            status: CourseStatus.PUBLISHED,
          }),
        }),
        manager,
      );
    });

    it('rejects publishing an incomplete course', async () => {
      txCourseRepository.findOne.mockResolvedValue(
        buildCourse({ description: null }),
      );

      await expect(
        service.publish(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('rejects publishing an archived course', async () => {
      txCourseRepository.findOne.mockResolvedValue(
        buildCourse({ status: CourseStatus.ARCHIVED }),
      );

      await expect(
        service.publish(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('rejects publishing when the category is inactive', async () => {
      txCourseRepository.findOne.mockResolvedValue(buildCourse());
      txCategoryRepository.findOne.mockResolvedValue(null);

      await expect(
        service.publish(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txCourseRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the course does not exist', async () => {
      txCourseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.publish(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('archive', () => {
    it('archives a course and records an audit event', async () => {
      txCourseRepository.findOne.mockResolvedValue(
        buildCourse({ status: CourseStatus.PUBLISHED }),
      );

      const result = await service.archive(COURSE_ID, ACTOR_ID);

      expect(result.status).toBe(CourseStatus.ARCHIVED);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'COURSE_ARCHIVED',
          entityType: 'COURSE',
          entityId: COURSE_ID,
          newValues: expect.objectContaining({
            status: CourseStatus.ARCHIVED,
          }),
        }),
        manager,
      );
    });

    it('throws NotFoundException when the course does not exist', async () => {
      txCourseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.archive(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-removes the course and records an audit event', async () => {
      const course = buildCourse();
      txCourseRepository.findOne.mockResolvedValue(course);

      await expect(
        service.remove(COURSE_ID, ACTOR_ID),
      ).resolves.toBeUndefined();

      expect(txCourseRepository.softRemove).toHaveBeenCalledWith(course);
      expect(course.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'COURSE_DELETED',
          entityType: 'COURSE',
          entityId: COURSE_ID,
        }),
        manager,
      );
    });

    it('throws NotFoundException when the course does not exist', async () => {
      txCourseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.remove(COURSE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
