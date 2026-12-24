import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AttendanceService } from './attendance.service.js';
import { AttendanceSession } from './entities/attendance-session.entity.js';
import { AttendanceRecord } from './entities/attendance-record.entity.js';
import { AttendanceStatusHistory } from './entities/attendance-status-history.entity.js';
import { AttendanceExcuse } from './entities/attendance-excuse.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';
import { Trainer } from '../trainers/entities/trainer.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { NotificationService } from '../notifications/services/notification.service.js';
import { AttendanceReportCalculationService } from './services/attendance-report-calculation.service.js';

import { AttendanceStatus } from './enums/attendance-status.enum.js';
import { AttendanceSessionStatus } from './enums/attendance-session-status.enum.js';
import { ExcuseStatus } from './enums/excuse-status.enum.js';
import { AttendanceActionType } from './enums/attendance-action-type.enum.js';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_2_ID = '44444444-4444-4444-8444-444444444444';
const ACTOR_ID = '99999999-9999-4999-8999-999999999999';

function buildSession(overrides: Partial<AttendanceSession> = {}): AttendanceSession {
  return {
    id: SESSION_ID,
    batchId: BATCH_ID,
    courseId: null,
    trainerId: null,
    sessionTitle: null,
    sessionDate: '2026-12-23',
    startTime: null,
    endTime: null,
    status: AttendanceSessionStatus.DRAFT,
    notes: null,
    createdBy: ACTOR_ID,
    updatedBy: ACTOR_ID,
    submittedAt: null,
    submittedBy: null,
    lockedAt: null,
    createdAt: new Date('2026-12-23T00:00:00.000Z'),
    updatedAt: new Date('2026-12-23T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  } as AttendanceSession;
}

function buildRecord(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    sessionId: SESSION_ID,
    studentId: STUDENT_ID,
    status: null,
    arrivalTime: null,
    remarks: null,
    markedBy: null,
    markedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  } as AttendanceRecord;
}

function buildStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: STUDENT_ID,
    studentCode: 'STU-001',
    userId: ACTOR_ID,
    firstName: 'Jane',
    lastName: 'Doe',
    status: 'active',
    deletedAt: null,
    ...overrides,
  } as Student;
}

function buildEnrollment(overrides: Partial<Enrollment> = {}): Enrollment {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    studentId: STUDENT_ID,
    batchId: BATCH_ID,
    student: buildStudent(),
    status: EnrollmentStatus.CONFIRMED,
    deletedAt: null,
    ...overrides,
  } as Enrollment;
}

function buildBatch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: BATCH_ID,
    batchCode: 'BAT-2026-000001',
    ...overrides,
  } as Batch;
}

type MockRepository = {
  findOne: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
  create: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  count: ReturnType<typeof vi.fn>;
  getMany: ReturnType<typeof vi.fn>;
  createQueryBuilder: ReturnType<typeof vi.fn>;
};

function buildRepository(
  overrides: Partial<MockRepository> = {},
): MockRepository {
  return {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn((input: unknown) => input),
    save: vi.fn(async (input: unknown) => input),
    count: vi.fn(),
    getMany: vi.fn(),
    createQueryBuilder: vi.fn(),
    ...overrides,
  };
}

function buildQueryBuilderMock(overrides: Record<string, ReturnType<typeof vi.fn>> = {}) {
  const qb = {
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    getMany: vi.fn().mockResolvedValue([]),
    getRawMany: vi.fn().mockResolvedValue([]),
    getOne: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
  return qb;
}

describe('AttendanceService', () => {
  let service: AttendanceService;

  let sessionRepository: MockRepository;
  let recordRepository: MockRepository;
  let studentRepository: MockRepository;
  let batchRepository: MockRepository;
  let enrollmentRepository: MockRepository;
  let historyRepository: MockRepository;
  let excuseRepository: MockRepository;
  let batchTrainerRepository: MockRepository;
  let trainerRepository: MockRepository;

  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };

  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: {
    requireScope: ReturnType<typeof vi.fn>;
    getEffectiveScope: ReturnType<typeof vi.fn>;
  };
  let notificationService: { sendNotification: ReturnType<typeof vi.fn> };
  let calculationService: AttendanceReportCalculationService;

  beforeEach(async () => {
    sessionRepository = buildRepository();
    recordRepository = buildRepository();
    studentRepository = buildRepository();
    batchRepository = buildRepository();
    enrollmentRepository = buildRepository();
    excuseRepository = buildRepository();
    historyRepository = buildRepository();
    batchTrainerRepository = buildRepository();
    trainerRepository = buildRepository();

    const repositoryFor = (entity: unknown) => {
      if (entity === AttendanceSession) return sessionRepository;
      if (entity === AttendanceRecord) return recordRepository;
      if (entity === AttendanceStatusHistory) return historyRepository;
      if (entity === AttendanceExcuse) return excuseRepository;
      if (entity === Enrollment) return enrollmentRepository;
      if (entity === Student) return studentRepository;
      if (entity === Batch) return batchRepository;
      if (entity === BatchTrainer) return batchTrainerRepository;
      if (entity === Trainer) return trainerRepository;
      throw new Error('Repository not mocked: ' + String(entity));
    };

    manager = {
      getRepository: vi.fn(repositoryFor),
      query: vi.fn(),
    };

    const dataSource = {
      manager,
      transaction: vi.fn(async (work: (entityManager: unknown) => Promise<unknown>) =>
        work(manager),
    ),
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
      getEffectiveScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };
    notificationService = { sendNotification: vi.fn().mockResolvedValue(undefined) };
    calculationService = new AttendanceReportCalculationService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceService,
        {
          provide: getRepositoryToken(AttendanceSession),
          useValue: sessionRepository,
        },
        {
          provide: getRepositoryToken(AttendanceRecord),
          useValue: recordRepository,
        },
        {
          provide: getRepositoryToken(Student),
          useValue: studentRepository,
        },
        {
          provide: getRepositoryToken(Batch),
          useValue: batchRepository,
        },
        {
          provide: getRepositoryToken(Enrollment),
          useValue: enrollmentRepository,
        },
        {
          provide: getRepositoryToken(AttendanceExcuse),
          useValue: excuseRepository,
        },
        {
          provide: getRepositoryToken(Trainer),
          useValue: trainerRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: DataScopeService, useValue: dataScopeService },
        { provide: NotificationService, useValue: notificationService },
        { provide: AttendanceReportCalculationService, useValue: calculationService },
      ],
    }).compile();

    service = module.get<AttendanceService>(AttendanceService);
  });

  describe('createSession', () => {
    const dto = {
      batchId: BATCH_ID,
      sessionDate: '2026-12-23',
      status: AttendanceSessionStatus.DRAFT,
    };

    it('creates a session and one record per enrolled student', async () => {
      batchRepository.findOne.mockResolvedValue(buildBatch());
      sessionRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValue(buildSession());
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      enrollmentRepository.find.mockResolvedValue([
        buildEnrollment(),
        buildEnrollment({ student: buildStudent({ id: STUDENT_2_ID }) }),
      ]);
      sessionRepository.create.mockImplementation((input: any) => ({
        ...input,
        id: SESSION_ID,
      }));
      sessionRepository.save.mockImplementation(async (input: any) => input);
      recordRepository.save.mockResolvedValue([]);

      const result = await service.createSession(dto as any, ACTOR_ID, {});

      expect(sessionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          batchId: BATCH_ID,
          sessionDate: '2026-12-23',
          status: AttendanceSessionStatus.DRAFT,
        }),
      );
      expect(recordRepository.save).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ sessionId: SESSION_ID, studentId: STUDENT_ID, status: null }),
          expect.objectContaining({ sessionId: SESSION_ID, studentId: STUDENT_2_ID, status: null }),
        ]),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_SESSION_CREATED' }),
        manager,
      );
      expect(result.id).toBe(SESSION_ID);
    });

    it('conflicts when a session already exists for the batch and date', async () => {
      batchRepository.findOne.mockResolvedValue(buildBatch());
      sessionRepository.findOne.mockResolvedValue(buildSession());

      await expect(
        service.createSession(dto as any, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('markAttendance', () => {
    it('marks records and writes history', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const record = buildRecord({ status: null });
      recordRepository.find.mockResolvedValue([record]);
      recordRepository.save.mockResolvedValue([record]);
      historyRepository.save.mockResolvedValue({});
      auditLogsService.record.mockResolvedValue(undefined);
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({ getManyAndCount: vi.fn().mockResolvedValue([[], 0]) }),
      );

      const dto = {
        sessionId: SESSION_ID,
        records: [{ studentId: STUDENT_ID, status: AttendanceStatus.PRESENT }],
      };

      const result = await service.markAttendance(dto as any, ACTOR_ID, {});

      expect(recordRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          id: record.id,
          status: AttendanceStatus.PRESENT,
          markedBy: ACTOR_ID,
        }),
      ]);
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          previousStatus: null,
          newStatus: AttendanceStatus.PRESENT,
          changedBy: ACTOR_ID,
        }),
      );
      expect(result.session.id).toBe(SESSION_ID);
    });

    it('rejects marking on a submitted session', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      const dto = {
        sessionId: SESSION_ID,
        records: [{ studentId: STUDENT_ID, status: AttendanceStatus.PRESENT }],
      };

      await expect(
        service.markAttendance(dto as any, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('markAllPresent', () => {
    it('marks every unmarked record as present and writes history', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const unmarked = [buildRecord({ status: null, studentId: STUDENT_ID })];
      recordRepository.find.mockResolvedValue(unmarked);
      recordRepository.save.mockResolvedValue([]);
      historyRepository.save.mockResolvedValue({});
      auditLogsService.record.mockResolvedValue(undefined);

      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({ getManyAndCount: vi.fn().mockResolvedValue([unmarked, 1]) }),
      );

      const result = await service.markAllPresent(SESSION_ID, ACTOR_ID, {});

      expect(recordRepository.save).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            studentId: STUDENT_ID,
            status: AttendanceStatus.PRESENT,
            markedBy: ACTOR_ID,
          }),
        ]),
      );
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          previousStatus: null,
          newStatus: AttendanceStatus.PRESENT,
          changedBy: ACTOR_ID,
        }),
      );
      expect(result.session.id).toBe(SESSION_ID);
    });

    it('marks all unmarked students present with remarks', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      const unmarked = [buildRecord({ status: null, studentId: STUDENT_ID })];
      recordRepository.find.mockResolvedValue(unmarked);
      recordRepository.save.mockResolvedValue([]);
      historyRepository.save.mockResolvedValue({});
      auditLogsService.record.mockResolvedValue(undefined);

      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({ getManyAndCount: vi.fn().mockResolvedValue([unmarked, 1]) }),
      );

      await service.markAllPresent(
        SESSION_ID,
        ACTOR_ID,
        {},
        { remarks: 'Morning class' },
      );

      expect(recordRepository.save).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            studentId: STUDENT_ID,
            status: AttendanceStatus.PRESENT,
            remarks: 'Morning class',
            markedBy: ACTOR_ID,
          }),
        ]),
      );
    });
  });

  describe('updateAttendanceRecord', () => {
    it('updates a single record on a draft session and writes history', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      const record = buildRecord({ status: null, studentId: STUDENT_ID });
      recordRepository.findOne.mockResolvedValue(record);
      recordRepository.save.mockResolvedValue(record);
      historyRepository.save.mockResolvedValue({});
      auditLogsService.record.mockResolvedValue(undefined);

      const dto = {
        status: AttendanceStatus.LATE,
        arrivalTime: '2026-12-23T08:30:00+07:00',
        remarks: 'Late arrival',
      };

      const result = await service.updateAttendanceRecord(
        SESSION_ID,
        record.id,
        dto as any,
        ACTOR_ID,
        {},
      );

      expect(record.status).toBe(AttendanceStatus.LATE);
      expect(record.markedBy).toBe(ACTOR_ID);
      expect(record.arrivalTime).toBeInstanceOf(Date);
      expect(record.remarks).toBe('Late arrival');
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          previousStatus: null,
          newStatus: AttendanceStatus.LATE,
          actionType: AttendanceActionType.INDIVIDUAL_UPDATE,
          changedBy: ACTOR_ID,
        }),
      );
      expect(result.status).toBe(AttendanceStatus.LATE);
      expect(result.message).toBe('Attendance updated successfully.');
    });

    it('rejects updating a record on a non-draft session', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.updateAttendanceRecord(
          SESSION_ID,
          'r-1',
          { status: AttendanceStatus.PRESENT } as any,
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects invalid arrival time', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      const record = buildRecord({ status: null });
      recordRepository.findOne.mockResolvedValue(record);

      await expect(
        service.updateAttendanceRecord(
          SESSION_ID,
          record.id,
          { status: AttendanceStatus.PRESENT, arrivalTime: 'not-a-time' } as any,
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('does not create history when status is unchanged', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      const record = buildRecord({ status: AttendanceStatus.PRESENT });
      recordRepository.findOne.mockResolvedValue(record);
      recordRepository.save.mockResolvedValue(record);
      historyRepository.save.mockResolvedValue({});

      await service.updateAttendanceRecord(
        SESSION_ID,
        record.id,
        { status: AttendanceStatus.PRESENT, remarks: 'same' } as any,
        ACTOR_ID,
        {},
      );

      expect(historyRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('getReview', () => {
    it('returns eligible student counts and unmarked records', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      enrollmentRepository.find.mockResolvedValue([
        { studentId: STUDENT_ID },
        { studentId: STUDENT_2_ID },
      ]);
      recordRepository.find.mockResolvedValue([
        buildRecord({ studentId: STUDENT_ID, status: AttendanceStatus.PRESENT }),
        buildRecord({ studentId: STUDENT_2_ID, status: null }),
      ]);

      const result = await service.getReview(SESSION_ID, ACTOR_ID);

      expect(result.sessionId).toBe(SESSION_ID);
      expect(result.sessionStatus).toBe(AttendanceSessionStatus.DRAFT);
      expect(result.totalStudents).toBe(2);
      expect(result.counts).toEqual({
        present: 1,
        absent: 0,
        late: 0,
        excused: 0,
        unmarked: 1,
      });
      expect(result.readyForSubmission).toBe(false);
      expect(result.missingRecords).toEqual([STUDENT_2_ID]);
    });

    it('reports readyForSubmission true when all students are marked', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      enrollmentRepository.find.mockResolvedValue([{ studentId: STUDENT_ID }]);
      recordRepository.find.mockResolvedValue([
        buildRecord({ studentId: STUDENT_ID, status: AttendanceStatus.PRESENT }),
      ]);

      const result = await service.getReview(SESSION_ID, ACTOR_ID);

      expect(result.readyForSubmission).toBe(true);
    });

    it('reports not ready when session is not draft', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      enrollmentRepository.find.mockResolvedValue([]);
      recordRepository.find.mockResolvedValue([]);

      const result = await service.getReview(SESSION_ID, ACTOR_ID);

      expect(result.readyForSubmission).toBe(false);
    });
  });

  describe('lockSession', () => {
    it('locks a submitted session and audits it', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      recordRepository.find.mockResolvedValue([]);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const result = await service.lockSession(SESSION_ID, ACTOR_ID, {});

      expect(result.status).toBe(AttendanceSessionStatus.LOCKED);
      expect(result.lockedAt).toBeInstanceOf(Date);
      expect(sessionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: SESSION_ID,
          status: AttendanceSessionStatus.LOCKED,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_SESSION_LOCKED' }),
        manager,
      );
    });

    it('notifies students when session is locked', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const records = [
        buildRecord({
          studentId: STUDENT_ID,
          student: buildStudent({ user: { id: ACTOR_ID } as any }),
        }),
      ];
      recordRepository.find.mockResolvedValue(records);

      await service.lockSession(SESSION_ID, ACTOR_ID, {});

      expect(notificationService.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACTOR_ID,
          eventKey: 'attendance.session.locked',
        }),
      );
    });

    it('rejects locking a non-submitted session', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.lockSession(SESSION_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getMyExcuses', () => {
    it('returns own excuses when scope is OWN', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      studentRepository.findOne.mockResolvedValue(buildStudent());
      excuseRepository.find.mockResolvedValue([
        { id: 'excuse-1', studentId: STUDENT_ID, status: ExcuseStatus.PENDING },
      ]);

      const result = await service.getMyExcuses(ACTOR_ID);

      expect(result).toHaveLength(1);
      expect(result[0].studentId).toBe(STUDENT_ID);
    });
  });

  describe('listExcuses', () => {
    it('lists all excuses for staff with ALL scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ALL);

      const excuses = [{ id: 'excuse-1', studentId: STUDENT_ID }];
      vi.mocked(excuseRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getManyAndCount: vi.fn().mockResolvedValue([excuses, 1]),
        }),
      );

      const result = await service.listExcuses(
        { status: ExcuseStatus.PENDING },
        ACTOR_ID,
      );

      expect(result.data).toEqual(excuses);
      expect(result.pagination.total).toBe(1);
    });
  });

  describe('getExcuse', () => {
    it('returns an excuse by id for staff', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ALL);

      const excuse = {
        id: 'excuse-1',
        studentId: STUDENT_ID,
        status: ExcuseStatus.PENDING,
      };
      excuseRepository.findOne.mockResolvedValue(excuse);

      const result = await service.getExcuse('excuse-1', ACTOR_ID);

      expect(result).toEqual(excuse);
    });

    it('returns 404 when excuse not found', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ALL);
      excuseRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getExcuse('excuse-1', ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('rejectExcuse', () => {
    it('rejects a pending excuse with a review note', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const excuse = {
        id: 'excuse-1',
        studentId: STUDENT_ID,
        status: ExcuseStatus.PENDING,
      };
      excuseRepository.findOne.mockResolvedValue(excuse);
      excuseRepository.save.mockResolvedValue(excuse);
      auditLogsService.record.mockResolvedValue(undefined);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const dto = { reviewNote: 'Reason not valid' };

      const result = await service.rejectExcuse(
        'excuse-1',
        ACTOR_ID,
        dto as any,
        {},
      );

      expect(result.status).toBe(ExcuseStatus.REJECTED);
      expect(result.reviewNote).toBe('Reason not valid');
      expect(result.reviewedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_EXCUSE_REJECTED' }),
        manager,
      );
    });

    it('requires a review note when rejecting', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      await expect(
        service.rejectExcuse('excuse-1', ACTOR_ID, { reviewNote: '' } as any, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when excuse is not pending', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const excuse = {
        id: 'excuse-1',
        studentId: STUDENT_ID,
        status: ExcuseStatus.APPROVED,
      };
      excuseRepository.findOne.mockResolvedValue(excuse);

      await expect(
        service.rejectExcuse('excuse-1', ACTOR_ID, { reviewNote: 'x' } as any, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('submitSession', () => {
    it('submits when every record has a status', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      recordRepository.count.mockResolvedValue(0);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      recordRepository.find.mockResolvedValue([]);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const dto = { sessionId: SESSION_ID, note: null };

      const result = await service.submitSession(dto as any, ACTOR_ID, {});

      expect(result.status).toBe(AttendanceSessionStatus.SUBMITTED);
      expect(result.submittedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_SESSION_SUBMITTED' }),
        manager,
      );
    });

    it('rejects when attendance is incomplete', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      recordRepository.count.mockResolvedValue(3);

      await expect(
        service.submitSession({ sessionId: SESSION_ID } as any, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an already submitted session', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.submitSession({ sessionId: SESSION_ID } as any, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('notifies students of attendance result after submission', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      recordRepository.count.mockResolvedValue(0);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const records = [
        buildRecord({
          studentId: STUDENT_ID,
          status: AttendanceStatus.PRESENT,
          student: buildStudent({ user: { id: ACTOR_ID } as any }),
        }),
        buildRecord({
          studentId: STUDENT_2_ID,
          status: AttendanceStatus.ABSENT,
          student: buildStudent({ user: { id: ACTOR_ID } as any }),
        }),
      ];
      recordRepository.find.mockResolvedValue(records);

      await service.submitSession(
        { sessionId: SESSION_ID, note: null },
        ACTOR_ID,
        {},
      );

      expect(notificationService.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACTOR_ID,
          eventKey: 'attendance.submitted',
        }),
      );
      expect(notificationService.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACTOR_ID,
          eventKey: 'attendance.absence.recorded',
        }),
      );
    });
  });

  describe('getReportOverview', () => {
    it('returns aggregate attendance summary for submitted/locked sessions', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.ABSENT }),
        buildRecord({ status: AttendanceStatus.LATE }),
        buildRecord({ status: AttendanceStatus.EXCUSED }),
        buildRecord({ status: null }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getMany: vi.fn().mockResolvedValue(records),
        }),
      );
      sessionRepository.count.mockResolvedValue(2);

      const result = await service.getReportOverview(
        {},
        ACTOR_ID,
      );

      expect(result.totalSessions).toBe(2);
      expect(result.summary).toEqual({
        totalRecords: 5,
        present: 2,
        absent: 1,
        late: 1,
        excused: 1,
        unmarked: 1,
        attended: 3,
        attendanceRate: 60,
      });
    });
  });

  describe('getStudentReport', () => {
    it('returns per-student attendance summary', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.ABSENT }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getMany: vi.fn().mockResolvedValue(records),
        }),
      );

      const result = await service.getStudentReport(
        STUDENT_ID,
        {},
        ACTOR_ID,
      );

      expect(result.studentId).toBe(STUDENT_ID);
      expect(result.summary).toEqual({
        totalRecords: 3,
        present: 2,
        absent: 1,
        late: 0,
        excused: 0,
        unmarked: 0,
        attended: 2,
        attendanceRate: 66.67,
      });
    });

    it('rejects when student views another student report with OWN scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(
        service.getStudentReport(STUDENT_2_ID, {}, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('getAbsenceReport', () => {
    it('returns absence records with pagination', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.ABSENT }),
        buildRecord({ status: AttendanceStatus.ABSENT }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getManyAndCount: vi.fn().mockResolvedValue([records, 2]),
        }),
      );

      const result = await service.getAbsenceReport({}, ACTOR_ID);

      expect(result.pagination.total).toBe(2);
      expect(result.items).toHaveLength(2);
    });
  });

  describe('getLateReport', () => {
    it('returns late records with pagination', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.LATE }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getManyAndCount: vi.fn().mockResolvedValue([records, 1]),
        }),
      );

      const result = await service.getLateReport({}, ACTOR_ID);

      expect(result.pagination.total).toBe(1);
      expect(result.items).toHaveLength(1);
    });
  });

  describe('getCourseReport', () => {
    it('returns course attendance summary', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.ABSENT }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getMany: vi.fn().mockResolvedValue(records),
        }),
      );
      sessionRepository.count.mockResolvedValue(1);

      const result = await service.getCourseReport(
        'course-1',
        {},
        ACTOR_ID,
      );

      expect(result.id).toBe('course-1');
      expect(result.summary).toEqual({
        totalRecords: 3,
        present: 2,
        absent: 1,
        late: 0,
        excused: 0,
        unmarked: 0,
        attended: 2,
        attendanceRate: 66.67,
      });
    });
  });

  describe('getBatchReport', () => {
    it('returns batch attendance summary', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const records = [
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.PRESENT }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getMany: vi.fn().mockResolvedValue(records),
        }),
      );
      sessionRepository.count.mockResolvedValue(1);

      const result = await service.getBatchReport('batch-1', {}, ACTOR_ID);

      expect(result.id).toBe('batch-1');
      expect(result.summary.attendanceRate).toBe(100);
    });
  });

  describe('getTrainerReport', () => {
    it('returns trainer attendance summary with ALL scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ALL);

      const records = [
        buildRecord({ status: AttendanceStatus.PRESENT }),
        buildRecord({ status: AttendanceStatus.ABSENT }),
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getMany: vi.fn().mockResolvedValue(records),
        }),
      );
      sessionRepository.count.mockResolvedValue(1);

      const result = await service.getTrainerReport('trainer-1', {}, ACTOR_ID);

      expect(result.trainerId).toBe('trainer-1');
      expect(result.summary.attendanceRate).toBe(50);
    });

    it('rejects when trainer views another trainer report with OWN scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      trainerRepository.findOne.mockResolvedValue({ id: ACTOR_ID });

      await expect(
        service.getTrainerReport('trainer-2', {}, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('getTrends', () => {
    it('returns attendance trends over time', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const rows = [
        {
          date: '2026-12-01',
          present: '10',
          absent: '2',
          late: '1',
          excused: '0',
        },
        {
          date: '2026-12-02',
          present: '12',
          absent: '1',
          late: '0',
          excused: '0',
        },
      ];
      vi.mocked(recordRepository.createQueryBuilder).mockReturnValue(
        buildQueryBuilderMock({
          getRawMany: vi.fn().mockResolvedValue(rows),
        }),
      );

      const result = await service.getTrends({}, ACTOR_ID);

      expect(result).toHaveLength(2);
      expect(result[0].date).toBe('2026-12-01');
      expect(result[0].attendanceRate).toBe(84.62);
      expect(result[1].date).toBe('2026-12-02');
      expect(result[1].attendanceRate).toBe(92.31);
    });
  });

  describe('updateSession', () => {
    it('updates a draft session fields and audits it', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);

      const dto = {
        sessionId: SESSION_ID,
        sessionTitle: 'Updated title',
        notes: 'New notes',
      };

      const result = await service.updateSession(
        SESSION_ID,
        dto as any,
        ACTOR_ID,
        {},
      );

      expect(result.sessionTitle).toBe('Updated title');
      expect(result.notes).toBe('New notes');
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(sessionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: SESSION_ID,
          sessionTitle: 'Updated title',
          notes: 'New notes',
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_SESSION_UPDATED' }),
        manager,
      );
    });

    it('rejects updating a non-draft session', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.updateSession(
          SESSION_ID,
          { sessionTitle: 'x' } as any,
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects end time before start time', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.updateSession(
          SESSION_ID,
          {
            startTime: '2026-12-23T10:00:00+07:00',
            endTime: '2026-12-23T08:00:00+07:00',
          } as any,
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('cancelSession', () => {
    it('cancels a draft session and audits it', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      recordRepository.find.mockResolvedValue([]);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const result = await service.cancelSession(SESSION_ID, ACTOR_ID, {});

      expect(result.status).toBe(AttendanceSessionStatus.CANCELLED);
      expect(result.lockedAt).toBeInstanceOf(Date);
      expect(sessionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: SESSION_ID,
          status: AttendanceSessionStatus.CANCELLED,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_SESSION_CANCELLED' }),
        manager,
      );
    });

    it('notifies students when session is cancelled', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      sessionRepository.save.mockImplementation(async (input: any) => input);
      auditLogsService.record.mockResolvedValue(undefined);
      notificationService.sendNotification.mockResolvedValue(undefined);

      const records = [
        buildRecord({
          studentId: STUDENT_ID,
          student: buildStudent({ user: { id: ACTOR_ID } as any }),
        }),
      ];
      recordRepository.find.mockResolvedValue(records);

      await service.cancelSession(SESSION_ID, ACTOR_ID, {});

      expect(notificationService.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACTOR_ID,
          eventKey: 'attendance.session.cancelled',
        }),
      );
    });

    it('rejects cancelling a non-draft session', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const session = buildSession({ status: AttendanceSessionStatus.SUBMITTED });
      sessionRepository.findOne.mockResolvedValue(session);

      await expect(
        service.cancelSession(SESSION_ID, ACTOR_ID, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('correctAttendance', () => {
    it('corrects a submitted record with a reason and writes history', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const record = buildRecord({
        status: AttendanceStatus.ABSENT,
      });
      recordRepository.findOne.mockResolvedValue(record);
      sessionRepository.findOne.mockResolvedValue(
        buildSession({ status: AttendanceSessionStatus.SUBMITTED }),
      );
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      recordRepository.save.mockResolvedValue(record);
      historyRepository.save.mockResolvedValue({});

      const dto = {
        recordId: record.id,
        status: AttendanceStatus.PRESENT,
        reason: 'Trainer error',
      };

      const result = await service.correctAttendance(dto as any, ACTOR_ID, {});

      expect(result.status).toBe(AttendanceStatus.PRESENT);
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          previousStatus: AttendanceStatus.ABSENT,
          newStatus: AttendanceStatus.PRESENT,
          actionType: AttendanceActionType.CORRECTION,
          reason: 'Trainer error',
          changedBy: ACTOR_ID,
        }),
      );
    });

    it('notifies student when attendance is corrected', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);

      const record = buildRecord({
        status: AttendanceStatus.ABSENT,
        studentId: STUDENT_ID,
        student: buildStudent({ user: { id: ACTOR_ID } as any }),
      });
      recordRepository.findOne.mockResolvedValue(record);
      sessionRepository.findOne.mockResolvedValue(
        buildSession({ status: AttendanceSessionStatus.SUBMITTED }),
      );
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      studentRepository.findOne.mockResolvedValue(
        buildStudent({ user: { id: ACTOR_ID } as any }),
      );
      recordRepository.save.mockResolvedValue(record);
      historyRepository.save.mockResolvedValue({});
      auditLogsService.record.mockResolvedValue(undefined);
      notificationService.sendNotification.mockResolvedValue(undefined);

      await service.correctAttendance(
        { recordId: record.id, status: AttendanceStatus.PRESENT, reason: 'Fixed' } as any,
        ACTOR_ID,
        {},
      );

      expect(notificationService.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACTOR_ID,
          eventKey: 'attendance.corrected',
        }),
      );
    });

    it('rejects correction on a non-submitted session', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const record = buildRecord({
        status: AttendanceStatus.ABSENT,
      });
      recordRepository.findOne.mockResolvedValue(record);
      sessionRepository.findOne.mockResolvedValue(
        buildSession({ status: AttendanceSessionStatus.DRAFT }),
      );

      await expect(
        service.correctAttendance(
          { recordId: record.id, status: AttendanceStatus.PRESENT, reason: 'x' } as any,
          ACTOR_ID,
          {},
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('requestExcuse', () => {
    it('creates a pending excuse and audits it', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ALL);
      studentRepository.findOne.mockResolvedValue(buildStudent());
      sessionRepository.findOne.mockResolvedValue(buildSession());
      recordRepository.findOne.mockResolvedValue(
        buildRecord({ studentId: STUDENT_ID }),
      );
      excuseRepository.save.mockResolvedValue({ id: 'excuse-1' });

      const dto = {
        attendanceRecordId: '66666666-6666-4666-8666-666666666666',
        reason: 'Sick',
      };

      const result = await service.requestExcuse(dto as any, ACTOR_ID, {});

      expect(excuseRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ExcuseStatus.PENDING,
          reason: 'Sick',
          requestedBy: ACTOR_ID,
          attendanceRecordId: '66666666-6666-4666-8666-666666666666',
        }),
      );
      expect(result.id).toBe('excuse-1');
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_EXCUSE_REQUESTED' }),
        manager,
      );
    });
  });

  describe('approveExcuse', () => {
    it('approves an excuse and updates the record to excused', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      const excuse = {
        id: 'excuse-1',
        attendanceRecordId: '66666666-6666-4666-8666-666666666666',
        studentId: STUDENT_ID,
        status: ExcuseStatus.PENDING,
      };
      excuseRepository.findOne.mockResolvedValue(excuse);
      excuseRepository.save.mockResolvedValue(excuse);

      const record = buildRecord({ status: AttendanceStatus.ABSENT });
      recordRepository.findOne.mockResolvedValue(record);
      recordRepository.save.mockResolvedValue(record);
      historyRepository.save.mockResolvedValue({});

      const dto = {
        excuseId: 'excuse-1',
        status: ExcuseStatus.APPROVED,
      };

      const result = await service.approveExcuse(dto as any, ACTOR_ID, {});

      expect(result.status).toBe(ExcuseStatus.APPROVED);
      expect(record.status).toBe(AttendanceStatus.EXCUSED);
      expect(notificationService.sendNotification).toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ATTENDANCE_EXCUSE_REVIEWED' }),
        manager,
      );
    });
  });

  describe('getMyRecords', () => {
    it('returns the authenticated student\'s attendance history', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      studentRepository.findOne.mockResolvedValue(buildStudent());
      recordRepository.find.mockResolvedValue([
        buildRecord({ studentId: STUDENT_ID, status: AttendanceStatus.PRESENT }),
      ]);

      const result = await service.getMyRecords(ACTOR_ID);

      expect(result.student.id).toBe(STUDENT_ID);
      expect(result.records[0].status).toBe(AttendanceStatus.PRESENT);
    });
  });
});
