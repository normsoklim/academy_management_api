import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { BatchesService } from './batches.service.js';
import { Batch } from './entities/batch.entity.js';
import { BatchStatusHistory } from './entities/batch-status-history.entity.js';
import { BatchTrainer } from './entities/batch-trainer.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { Course } from '../courses/entities/course.entity.js';
import { CourseStatus } from '../courses/enums/course-status.enum.js';
import { CourseCurrency } from '../courses/enums/course-currency.enum.js';
import { BatchStatus } from './enums/batch-status.enum.js';
import { getAcademyToday } from './utils/academy-date.util.js';

const BATCH_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f801';
const COURSE_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c02';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function addDays(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const TODAY = getAcademyToday();
const FUTURE_START = addDays(TODAY, 30);
const PAST_START = addDays(TODAY, -30);

function buildBatch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: BATCH_ID,
    batchCode: 'BAT-2026-000001',
    courseId: COURSE_ID,
    course: {
      id: COURSE_ID,
      currency: CourseCurrency.USD,
      status: CourseStatus.PUBLISHED,
    } as Course,
    name: 'Full Stack Web Development - Batch A',
    description: null,
    startDate: FUTURE_START,
    endDate: addDays(FUTURE_START, 60),
    enrollmentStartDate: addDays(TODAY, -10),
    enrollmentEndDate: addDays(TODAY, -1),
    capacity: 25,
    price: '150.00',
    currency: 'USD',
    status: BatchStatus.DRAFT,
    createdBy: ACTOR_ID,
    updatedBy: null,
    trainers: [],
    schedules: [],
    statusHistory: [],
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  } as Batch;
}

function createQueryBuilder() {
  const qb = {
    where: vi.fn().mockReturnThis(),
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([[buildBatch()], 1]),
  };

  return qb;
}

describe('BatchesService', () => {
  let service: BatchesService;

  let batchRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
  };
  let courseRepository: { findOne: ReturnType<typeof vi.fn> };
  let batchTrainerRepository: { findOne: ReturnType<typeof vi.fn> };
  let historyRepository: { create: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn>; getEffectiveScope: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    batchRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
      create: vi.fn((input: Partial<Batch>) => input as Batch),
      save: vi.fn(async (batch: Batch) => batch),
      softRemove: vi.fn(async (batch: Batch) => batch),
    };
    courseRepository = { findOne: vi.fn() };
    batchTrainerRepository = { findOne: vi.fn() };
    historyRepository = {
      create: vi.fn((input: Partial<BatchStatusHistory>) => input),
      save: vi.fn(async (history: BatchStatusHistory) => history),
    };

    manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Batch) return batchRepository;
        if (entity === Course) return courseRepository;
        if (entity === BatchTrainer) return batchTrainerRepository;
        if (entity === BatchStatusHistory) return historyRepository;
        throw new Error('Repository not mocked');
      }),
      // Default: the sequence returns the next value and no historical child
      // tables exist.
      query: vi
        .fn()
        .mockResolvedValueOnce([{ sequence: '7' }])
        .mockResolvedValue([{ table_name: null }]),
    };

    const dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
      getEffectiveScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BatchesService,
        { provide: getRepositoryToken(Batch), useValue: batchRepository },
        { provide: getRepositoryToken(Course), useValue: courseRepository },
        {
          provide: getRepositoryToken(BatchTrainer),
          useValue: batchTrainerRepository,
        },
        {
          provide: getRepositoryToken(BatchStatusHistory),
          useValue: historyRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: DataScopeService, useValue: dataScopeService },
      ],
    }).compile();

    service = module.get<BatchesService>(BatchesService);
  });

  describe('create', () => {
    const dto = {
      courseId: COURSE_ID,
      name: 'Full Stack Web Development - Batch A',
      description: 'Weekend full-stack development class.',
      startDate: FUTURE_START,
      endDate: addDays(FUTURE_START, 60),
      enrollmentStartDate: addDays(TODAY, -10),
      enrollmentEndDate: addDays(TODAY, -1),
      capacity: 25,
      price: '150.00',
      currency: CourseCurrency.USD,
    };

    it('generates a batch code, starts as draft, and records an audit event', async () => {
      courseRepository.findOne.mockResolvedValue(buildBatch().course);
      const saved = buildBatch();
      batchRepository.save.mockResolvedValue(saved);

      const result = await service.create(dto, ACTOR_ID, {
        ipAddress: '127.0.0.1',
        requestId: 'request-1',
      });

      expect(result).toBe(saved);
      expect(manager.query).toHaveBeenCalledWith(
        `SELECT nextval('batch_code_seq') AS sequence`,
      );
      expect(batchRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          batchCode: `BAT-${new Date().getFullYear()}-000007`,
          courseId: COURSE_ID,
          status: BatchStatus.DRAFT,
          price: '150.00',
          currency: CourseCurrency.USD,
          createdBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'BATCH_CREATED',
          entityType: 'BATCH',
          entityId: saved.id,
          description: 'Batch created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
    });

    it('falls back to the course currency and omits the batch price', async () => {
      courseRepository.findOne.mockResolvedValue({
        id: COURSE_ID,
        currency: CourseCurrency.KHR,
        status: CourseStatus.PUBLISHED,
      } as Course);

      await service.create(
        {
          ...dto,
          price: undefined,
          currency: undefined,
        },
        ACTOR_ID,
      );

      expect(batchRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          price: null,
          currency: CourseCurrency.KHR,
        }),
      );
    });

    it('rejects a missing or unpublished course', async () => {
      courseRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(batchRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a batch end date before the start date', async () => {
      await expect(
        service.create(
          { ...dto, endDate: addDays(FUTURE_START, -1) },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(batchRepository.save).not.toHaveBeenCalled();
    });

    it('rejects an enrollment window that closes after the batch starts', async () => {
      await expect(
        service.create(
          { ...dto, enrollmentEndDate: addDays(FUTURE_START, 1) },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(batchRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      courseRepository.findOne.mockResolvedValue(buildBatch().course);
      batchRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    it('applies search, filters, and pagination', async () => {
      const qb = createQueryBuilder();
      batchRepository.createQueryBuilder.mockReturnValue(qb);

      await expect(
        service.findAll(
          {
            page: 2,
            limit: 5,
            search: '  Web ',
            courseId: COURSE_ID,
            status: BatchStatus.DRAFT,
            startDateFrom: FUTURE_START,
            startDateTo: addDays(FUTURE_START, 10),
          },
          ACTOR_ID,
        ),
      ).resolves.toEqual({
        data: [buildBatch()],
        pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('batch.batchCode ILIKE :search'),
        { search: '%Web%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'batch.courseId = :courseId',
        { courseId: COURSE_ID },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('batch.status = :status', {
        status: BatchStatus.DRAFT,
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'batch.startDate >= :startDateFrom',
        { startDateFrom: FUTURE_START },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'batch.startDate <= :startDateTo',
        { startDateTo: addDays(FUTURE_START, 10) },
      );
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
    });

    it('restricts the list to batches assigned to the trainer', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      const qb = createQueryBuilder();
      batchRepository.createQueryBuilder.mockReturnValue(qb);

      await service.findAll({ page: 1, limit: 10 }, ACTOR_ID);

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('EXISTS ('),
        { actorUserId: ACTOR_ID },
      );
    });

    it('restricts the list to batches created by the actor for OWN scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      const qb = createQueryBuilder();
      batchRepository.createQueryBuilder.mockReturnValue(qb);

      await service.findAll({ page: 1, limit: 10 }, ACTOR_ID);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'batch.createdBy = :actorUserId',
        { actorUserId: ACTOR_ID },
      );
    });
  });

  describe('findOne', () => {
    it('returns a batch with its relations', async () => {
      const batch = buildBatch();
      batchRepository.findOne.mockResolvedValue(batch);

      await expect(service.findOne(BATCH_ID, ACTOR_ID)).resolves.toBe(batch);
      expect(batchRepository.findOne).toHaveBeenCalledWith({
        where: { id: BATCH_ID },
        relations: {
          course: true,
          trainers: { trainer: true },
          schedules: true,
          statusHistory: true,
        },
      });
    });

    it('throws NotFoundException when the batch does not exist', async () => {
      batchRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(BATCH_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('forbids a trainer who is not assigned to the batch', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchRepository.findOne.mockResolvedValue(buildBatch());
      batchTrainerRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(BATCH_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('update', () => {
    it('updates only provided fields and records before-and-after audit values', async () => {
      const batch = buildBatch();
      batchRepository.findOne.mockResolvedValue(batch);

      const result = await service.update(
        BATCH_ID,
        { capacity: 30, description: 'Updated batch information.' },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.capacity).toBe(30);
      expect(result.description).toBe('Updated batch information.');
      expect(result.startDate).toBe(FUTURE_START);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'BATCH_UPDATED',
          entityType: 'BATCH',
          entityId: BATCH_ID,
          description: 'Batch information updated.',
          oldValues: expect.objectContaining({ capacity: 25 }),
          newValues: expect.objectContaining({ capacity: 30 }),
          requestId: 'request-2',
        }),
        manager,
      );
    });

    it('rejects edits to completed or cancelled batches', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ status: BatchStatus.COMPLETED }),
      );

      await expect(
        service.update(BATCH_ID, { capacity: 30 }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(batchRepository.save).not.toHaveBeenCalled();
    });

    it('validates merged dates when only one date is provided', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ endDate: addDays(FUTURE_START, -10) }),
      );

      await expect(
        service.update(BATCH_ID, { startDate: addDays(FUTURE_START, 10) }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('validates the course when it changes', async () => {
      batchRepository.findOne.mockResolvedValue(buildBatch());
      courseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(BATCH_ID, { courseId: '4c0d9e8f-7a6b-5c5d-8e4f-3a2b1c0d9e04' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when the batch does not exist', async () => {
      batchRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(BATCH_ID, { capacity: 30 }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('changeStatus', () => {
    it('transitions draft to upcoming, writes history, and audits', async () => {
      const batch = buildBatch({ status: BatchStatus.DRAFT });
      batchRepository.findOne.mockResolvedValue(batch);

      const result = await service.changeStatus(
        BATCH_ID,
        BatchStatus.UPCOMING,
        ACTOR_ID,
        'Class registration is ready.',
        { requestId: 'request-3' },
      );

      expect(result.status).toBe(BatchStatus.UPCOMING);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          batchId: BATCH_ID,
          oldStatus: BatchStatus.DRAFT,
          newStatus: BatchStatus.UPCOMING,
          changedBy: ACTOR_ID,
          reason: 'Class registration is ready.',
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'BATCH_STATUS_CHANGED',
          entityType: 'BATCH',
          entityId: BATCH_ID,
          metadata: { reason: 'Class registration is ready.' },
        }),
        manager,
      );
    });

    it('rejects an invalid transition from draft to ongoing', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ status: BatchStatus.DRAFT }),
      );

      await expect(
        service.changeStatus(BATCH_ID, BatchStatus.ONGOING, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(batchRepository.save).not.toHaveBeenCalled();
      expect(historyRepository.save).not.toHaveBeenCalled();
    });

    it('rejects becoming upcoming after the batch start date', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({
          status: BatchStatus.DRAFT,
          startDate: addDays(TODAY, -1),
        }),
      );

      await expect(
        service.changeStatus(BATCH_ID, BatchStatus.UPCOMING, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects starting outside the batch dates', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({
          status: BatchStatus.UPCOMING,
          startDate: addDays(TODAY, 10),
          endDate: addDays(TODAY, 40),
        }),
      );

      await expect(
        service.changeStatus(BATCH_ID, BatchStatus.ONGOING, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts ongoing within the batch dates and writes history', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({
          status: BatchStatus.UPCOMING,
          startDate: PAST_START,
          endDate: addDays(TODAY, 30),
        }),
      );

      const result = await service.changeStatus(
        BATCH_ID,
        BatchStatus.ONGOING,
        ACTOR_ID,
      );

      expect(result.status).toBe(BatchStatus.ONGOING);
      expect(historyRepository.save).toHaveBeenCalledTimes(1);
    });

    it('rejects changing to the current status', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ status: BatchStatus.DRAFT }),
      );

      await expect(
        service.changeStatus(BATCH_ID, BatchStatus.DRAFT, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when the batch does not exist', async () => {
      batchRepository.findOne.mockResolvedValue(null);

      await expect(
        service.changeStatus(BATCH_ID, BatchStatus.UPCOMING, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-deletes a draft batch and audits the deletion', async () => {
      const batch = buildBatch({ status: BatchStatus.DRAFT });
      batchRepository.findOne.mockResolvedValue(batch);

      await expect(service.remove(BATCH_ID, ACTOR_ID)).resolves.toEqual({
        message: 'Batch deleted successfully.',
      });

      expect(batchRepository.softRemove).toHaveBeenCalledWith(batch);
      expect(batch.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'BATCH_DELETED',
          entityType: 'BATCH',
          entityId: BATCH_ID,
          description: 'Batch soft-deleted.',
        }),
        manager,
      );
    });

    it('rejects deleting an ongoing or upcoming batch', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ status: BatchStatus.ONGOING }),
      );

      await expect(service.remove(BATCH_ID, ACTOR_ID)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(batchRepository.softRemove).not.toHaveBeenCalled();
    });

    it('rejects deletion when historical enrollments exist', async () => {
      batchRepository.findOne.mockResolvedValue(
        buildBatch({ status: BatchStatus.COMPLETED }),
      );
      manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('to_regclass')) {
          return [{ table_name: 'public.enrollments' }];
        }
        return [{ count: 2 }];
      });

      await expect(service.remove(BATCH_ID, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(batchRepository.softRemove).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the batch does not exist', async () => {
      batchRepository.findOne.mockResolvedValue(null);

      await expect(service.remove(BATCH_ID, ACTOR_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});