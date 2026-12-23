import {
  BadRequestException,
  ConflictException,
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
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { NotificationService } from '../notifications/services/notification.service.js';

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
    getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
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

  beforeEach(async () => {
    sessionRepository = buildRepository();
    recordRepository = buildRepository();
    studentRepository = buildRepository();
    batchRepository = buildRepository();
    enrollmentRepository = buildRepository();
    historyRepository = buildRepository();
    excuseRepository = buildRepository();
    batchTrainerRepository = buildRepository();

    const repositoryFor = (entity: unknown) => {
      if (entity === AttendanceSession) return sessionRepository;
      if (entity === AttendanceRecord) return recordRepository;
      if (entity === AttendanceStatusHistory) return historyRepository;
      if (entity === AttendanceExcuse) return excuseRepository;
      if (entity === Enrollment) return enrollmentRepository;
      if (entity === Student) return studentRepository;
      if (entity === Batch) return batchRepository;
      if (entity === BatchTrainer) return batchTrainerRepository;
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
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: DataScopeService, useValue: dataScopeService },
        { provide: NotificationService, useValue: notificationService },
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

  describe('submitSession', () => {
    it('submits when every record has a status', async () => {
      const session = buildSession({ status: AttendanceSessionStatus.DRAFT });
      sessionRepository.findOne.mockResolvedValue(session);
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      batchTrainerRepository.findOne.mockResolvedValue({} as BatchTrainer);
      recordRepository.count.mockResolvedValue(0);
      sessionRepository.save.mockImplementation(async (input: any) => input);

      const dto = { sessionId: SESSION_ID };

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
