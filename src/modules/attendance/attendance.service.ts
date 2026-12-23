import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  IsNull,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';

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
import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '../notifications/common/enums/notification.enums.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateAttendanceSessionDto } from './dto/create-attendance-session.dto.js';
import { MarkAllPresentDto } from './dto/mark-all-present.dto.js';
import { MarkAttendanceDto } from './dto/mark-attendance.dto.js';
import { SubmitAttendanceSessionDto } from './dto/submit-attendance-session.dto.js';
import { UpdateAttendanceRecordDto } from './dto/update-attendance-record.dto.js';
import { UpdateAttendanceSessionDto } from './dto/update-attendance-session.dto.js';
import { CorrectAttendanceDto } from './dto/submit-attendance-session.dto.js';
import { RequestAttendanceExcuseDto } from './dto/attendance-excuse.dto.js';
import { ApproveAttendanceExcuseDto } from './dto/attendance-excuse.dto.js';
import { QueryAttendanceSessionsDto } from './dto/query-attendance-sessions.dto.js';
import { QueryAttendanceRecordsDto } from './dto/query-attendance-records.dto.js';
import { QueryAttendanceReportDto } from './dto/query-attendance-report.dto.js';
import { AttendanceStatus } from './enums/attendance-status.enum.js';
import { AttendanceSessionStatus } from './enums/attendance-session-status.enum.js';
import { ExcuseStatus } from './enums/excuse-status.enum.js';
import { AttendanceActionType } from './enums/attendance-action-type.enum.js';

const AUDIT_ENTITY_TYPE = 'ATTENDANCE_SESSION';
const AUDIT_RECORD_ENTITY_TYPE = 'ATTENDANCE_RECORD';
const AUDIT_EXCUSE_ENTITY_TYPE = 'ATTENDANCE_EXCUSE';

const ELIGIBLE_ENROLLMENT_STATUSES = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.CONFIRMED,
  EnrollmentStatus.ACTIVE,
];

/**
 * Exists-subquery restricting a trainer to the batches they are assigned to.
 */
const ASSIGNED_BATCH_EXISTS = `
  EXISTS (
    SELECT 1
    FROM batch_trainers bt
    INNER JOIN trainers t ON t.id = bt.trainer_id
    WHERE bt.batch_id = attendance_sessions.batch_id
      AND t.user_id = :actorUserId
  )
`;

interface AttendanceRecordRow {
  id: string;
  studentId: string;
  studentCode: string | null;
  studentName: string | null;
  email: string | null;
  status: AttendanceStatus | null;
  arrivalTime: Date | null;
  markedBy: string | null;
  markedAt: Date | null;
  remarks: string | null;
}

interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  unmarked: number;
}

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(AttendanceSession)
    private readonly sessionRepository: Repository<AttendanceSession>,
    @InjectRepository(AttendanceRecord)
    private readonly recordRepository: Repository<AttendanceRecord>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly notificationService: NotificationService,
  ) {}

  async createSession(
    dto: CreateAttendanceSessionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const batchRepository = manager.getRepository(Batch);
      const batch = await batchRepository.findOne({
        where: { id: dto.batchId, deletedAt: IsNull() },
      });

      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }

      if (dto.courseId && batch.courseId !== dto.courseId) {
        throw new BadRequestException(
          'The selected course does not belong to this batch.',
        );
      }

      await this.assertSessionAccess(
        manager,
        { batchId: batch.id } as AttendanceSession,
        actorUserId,
        'attendance.create',
      );

      const existing = await manager.getRepository(AttendanceSession).findOne({
        where: {
          batchId: dto.batchId,
          sessionDate: dto.sessionDate,
          deletedAt: IsNull(),
        },
      });

      if (existing) {
        throw new ConflictException(
          'An attendance session already exists for this batch and session date.',
        );
      }

      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = sessionRepository.create({
        batchId: batch.id,
        courseId: dto.courseId ?? null,
        trainerId: dto.trainerId ?? null,
        sessionTitle: dto.sessionTitle ?? null,
        sessionDate: dto.sessionDate,
        startTime: dto.startTime ?? null,
        endTime: dto.endTime ?? null,
        status: dto.status ?? AttendanceSessionStatus.DRAFT,
        notes: dto.notes ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      const savedSession = await sessionRepository.save(session);

      const enrollments = await manager.getRepository(Enrollment).find({
        where: {
          batchId: batch.id,
          status: In(ELIGIBLE_ENROLLMENT_STATUSES),
          deletedAt: IsNull(),
        },
        relations: { student: true },
      });

      const records = enrollments.map((enrollment) =>
        manager.getRepository(AttendanceRecord).create({
          sessionId: savedSession.id,
          studentId: enrollment.student.id,
          status: null,
        }),
      );

      if (records.length > 0) {
        await manager.getRepository(AttendanceRecord).save(records);
      }

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_SESSION_CREATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedSession.id,
          description: 'Attendance session opened.',
          newValues: {
            batchId: savedSession.batchId,
            sessionDate: savedSession.sessionDate,
            courseId: savedSession.courseId,
            trainerId: savedSession.trainerId,
            status: savedSession.status,
            studentCount: records.length,
          },
          ...requestInfo,
        },
        manager,
      );

      return this.findOne(savedSession.id, actorUserId);
    });
  }

  async findSessions(
    query: QueryAttendanceSessionsDto,
    actorUserId: string,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const queryBuilder = this.sessionRepository
      .createQueryBuilder('session')
      .where('session.deletedAt IS NULL');

    await this.applySessionListScope(queryBuilder, actorUserId, 'attendance.read');

    if (query.batchId) {
      queryBuilder.andWhere('session.batchId = :batchId', {
        batchId: query.batchId,
      });
    }

    if (query.courseId) {
      queryBuilder.andWhere('session.courseId = :courseId', {
        courseId: query.courseId,
      });
    }

    if (query.trainerId) {
      queryBuilder.andWhere('session.trainerId = :trainerId', {
        trainerId: query.trainerId,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('session.status = :status', {
        status: query.status,
      });
    }

    if (query.classDateFrom) {
      queryBuilder.andWhere('session.sessionDate >= :classDateFrom', {
        classDateFrom: query.classDateFrom,
      });
    }

    if (query.classDateTo) {
      queryBuilder.andWhere('session.sessionDate <= :classDateTo', {
        classDateTo: query.classDateTo,
      });
    }

    const [data, total] = await queryBuilder
      .orderBy('session.sessionDate', 'DESC')
      .addOrderBy('session.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, actorUserId: string): Promise<AttendanceSession> {
    const session = await this.sessionRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!session) {
      throw new NotFoundException('Attendance session not found.');
    }

    await this.assertSessionAccess(
      this.dataSource.manager,
      session,
      actorUserId,
      'attendance.read',
    );

    return session;
  }

  async getReview(
    sessionId: string,
    actorUserId: string,
  ) {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, deletedAt: IsNull() },
    });

    if (!session) {
      throw new NotFoundException('Attendance session not found.');
    }

    await this.assertSessionAccess(
      this.dataSource.manager,
      session,
      actorUserId,
      'attendance.read',
    );

    const enrollments = await this.enrollmentRepository.find({
      where: {
        batchId: session.batchId,
        deletedAt: IsNull(),
      },
    });

    const eligibleStudentIds = [
      ...new Set(enrollments.map((e) => e.studentId)),
    ];

    const records = await this.recordRepository.find({
      where: {
        sessionId,
        deletedAt: IsNull(),
      },
    });

    const recordByStudent = new Map(
      records.map((r) => [r.studentId, r]),
    );

    const counts = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      unmarked: 0,
    };

    const missingRecords: string[] = [];

    for (const studentId of eligibleStudentIds) {
      const record = recordByStudent.get(studentId);

      if (!record || record.status === null) {
        counts.unmarked++;
        missingRecords.push(studentId);
      } else if (record.status === AttendanceStatus.PRESENT) {
        counts.present++;
      } else if (record.status === AttendanceStatus.ABSENT) {
        counts.absent++;
      } else if (record.status === AttendanceStatus.LATE) {
        counts.late++;
      } else if (record.status === AttendanceStatus.EXCUSED) {
        counts.excused++;
      }
    }

    return {
      sessionId: session.id,
      sessionStatus: session.status,
      totalStudents: eligibleStudentIds.length,
      counts,
      readyForSubmission:
        eligibleStudentIds.length > 0 &&
        counts.unmarked === 0 &&
        session.status === AttendanceSessionStatus.DRAFT,
      missingRecords,
    };
  }

  async getSessionRecords(
    sessionId: string,
    actorUserId: string,
    query: QueryAttendanceRecordsDto,
  ) {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, deletedAt: IsNull() },
    });

    if (!session) {
      throw new NotFoundException('Attendance session not found.');
    }

    await this.assertSessionAccess(
      this.dataSource.manager,
      session,
      actorUserId,
      'attendance.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    const queryBuilder = this.recordRepository
      .createQueryBuilder('record')
      .where('record.sessionId = :sessionId', { sessionId })
      .andWhere('record.deletedAt IS NULL');

    if (query.studentId) {
      queryBuilder.andWhere('record.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('record.status = :status', {
        status: query.status,
      });
    }

    if (query.isUnmarked === true) {
      queryBuilder.andWhere('record.status IS NULL');
    } else if (query.isUnmarked === false) {
      queryBuilder.andWhere('record.status IS NOT NULL');
    }

    const [data, total] = await queryBuilder
      .orderBy('record.createdAt', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const summary = this.computeSummary(data);

    return {
      session,
      records: data.map((record) => this.mapRecordToRow(record)),
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async markAttendance(
    dto: MarkAttendanceDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: dto.sessionId, deletedAt: IsNull() },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (
        session.status !== AttendanceSessionStatus.DRAFT &&
        session.status !== AttendanceSessionStatus.SUBMITTED
      ) {
        throw new BadRequestException(
          'Cannot mark attendance on a locked or cancelled session.',
        );
      }

      if (session.status === AttendanceSessionStatus.SUBMITTED) {
        throw new BadRequestException(
          'Cannot mark attendance on a submitted session. Use attendance correction instead.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      const recordRepository = manager.getRepository(AttendanceRecord);
      const historyRepository = manager.getRepository(AttendanceStatusHistory);

      const studentIds = new Set(
        dto.records.map((item) => item.studentId),
      );

      if (studentIds.size !== dto.records.length) {
        throw new BadRequestException('Duplicate student in marking request.');
      }

      const records = await recordRepository.find({
        where: {
          sessionId: dto.sessionId,
          studentId: In([...studentIds]),
          deletedAt: IsNull(),
        },
      });

      const recordByStudent = new Map(
        records.map((record) => [record.studentId, record]),
      );

      const changes: Array<{
        record: AttendanceRecord;
        oldStatus: AttendanceStatus | null;
        newStatus: AttendanceStatus;
      }> = [];

      for (const item of dto.records) {
        const record = recordByStudent.get(item.studentId);

        if (!record) {
          throw new NotFoundException(
            `No attendance record for student ${item.studentId} in this session.`,
          );
        }

        if (record.status === item.status) {
          continue;
        }

        changes.push({
          record,
          oldStatus: record.status,
          newStatus: item.status,
        });

        record.status = item.status;
        record.markedBy = actorUserId;
        record.markedAt = new Date();
        record.arrivalTime = item.arrivalTime
          ? new Date(item.arrivalTime)
          : null;
        record.remarks = item.remarks ?? null;
      }

      if (changes.length > 0) {
        await recordRepository.save(
          changes.map((change) => change.record),
        );

        const now = new Date();
        await manager.query(
          `UPDATE attendance_records SET updated_at = $1 WHERE id = ANY($2)`,
          [
            now,
            changes.map((change) => change.record.id),
          ],
        );

        for (const change of changes) {
          await historyRepository.save(
            historyRepository.create({
              attendanceRecordId: change.record.id,
              previousStatus: change.oldStatus,
              newStatus: change.newStatus,
              actionType:
                changes.length > 1
                  ? AttendanceActionType.BULK_MARK
                  : AttendanceActionType.INDIVIDUAL_UPDATE,
              changedBy: actorUserId,
              reason: dto.note ?? null,
            }),
          );
        }
      }

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_MARKED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: dto.sessionId,
          description: `Attendance marked for ${changes.length} student(s).`,
          newValues: {
            sessionId: dto.sessionId,
            markedCount: changes.length,
            note: dto.note ?? null,
          },
          ...requestInfo,
        },
        manager,
      );

      return this.getSessionRecords(dto.sessionId, actorUserId, {
        page: 1,
        limit: 1000,
      });
    });
  }

  async markAllPresent(
    sessionId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
    dto?: MarkAllPresentDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: sessionId, deletedAt: IsNull() },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.DRAFT) {
        throw new BadRequestException(
          'Cannot mark attendance on a submitted, locked or cancelled session.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      const recordRepository = manager.getRepository(AttendanceRecord);
      const unmarked = await recordRepository.find({
        where: {
          sessionId,
          status: IsNull(),
          deletedAt: IsNull(),
        },
      });

      const markDto: MarkAttendanceDto = {
        sessionId,
        records: unmarked.map((record) => ({
          studentId: record.studentId,
          status: AttendanceStatus.PRESENT,
          remarks: dto?.remarks ?? null,
        })),
        note: 'Mark all present',
      };

      return this.markAttendance(markDto, actorUserId, requestInfo);
    });
  }

  async updateAttendanceRecord(
    sessionId: string,
    recordId: string,
    dto: UpdateAttendanceRecordDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: sessionId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.DRAFT) {
        throw new BadRequestException(
          'Attendance can only be modified while the session is in DRAFT status.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      const recordRepository = manager.getRepository(AttendanceRecord);
      const historyRepository = manager.getRepository(AttendanceStatusHistory);

      const record = await recordRepository.findOne({
        where: {
          id: recordId,
          sessionId,
          deletedAt: IsNull(),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!record) {
        throw new NotFoundException(
          'Attendance record not found in this session.',
        );
      }

      const previousStatus = record.status;
      const newStatus = dto.status;
      const statusChanged = previousStatus !== newStatus;

      if (dto.arrivalTime !== undefined && dto.arrivalTime !== null) {
        const arrivalTime = new Date(dto.arrivalTime);

        if (Number.isNaN(arrivalTime.getTime())) {
          throw new BadRequestException('Invalid arrival time.');
        }

        record.arrivalTime = arrivalTime;
      }

      if (dto.remarks !== undefined) {
        record.remarks = dto.remarks;
      }

      record.status = newStatus;
      record.markedBy = actorUserId;
      record.markedAt = new Date();

      await recordRepository.save(record);

      const now = new Date();
      await manager.query(
        `UPDATE attendance_records SET updated_at = $1 WHERE id = $2`,
        [now, record.id],
      );

      if (statusChanged) {
        await historyRepository.save(
          historyRepository.create({
            attendanceRecordId: record.id,
            previousStatus,
            newStatus,
            actionType: AttendanceActionType.INDIVIDUAL_UPDATE,
            reason: dto.remarks ?? 'Attendance status updated by trainer.',
            changedBy: actorUserId,
          }),
        );
      }

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_RECORD_UPDATED',
          entityType: AUDIT_RECORD_ENTITY_TYPE,
          entityId: record.id,
          description: `Attendance record updated for student ${record.studentId}.`,
          oldValues: {
            sessionId,
            studentId: record.studentId,
            status: previousStatus,
          },
          newValues: {
            sessionId,
            studentId: record.studentId,
            status: newStatus,
            arrivalTime: record.arrivalTime,
            remarks: record.remarks,
          },
          ...requestInfo,
        },
        manager,
      );

      return {
        attendanceRecordId: record.id,
        studentId: record.studentId,
        previousStatus,
        status: record.status,
        arrivalTime: record.arrivalTime,
        remarks: record.remarks,
        message: 'Attendance updated successfully.',
      };
    });
  }

  async lockSession(
    sessionId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: sessionId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.SUBMITTED) {
        throw new BadRequestException(
          'Only submitted attendance sessions can be locked.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      session.status = AttendanceSessionStatus.LOCKED;
      session.lockedAt = new Date();
      session.updatedBy = actorUserId;

      const savedSession = await sessionRepository.save(session);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_SESSION_LOCKED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: sessionId,
          description: 'Attendance session locked.',
          newValues: {
            sessionId,
            status: savedSession.status,
            lockedAt: savedSession.lockedAt,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedSession;
    });
  }

  async submitSession(
    dto: SubmitAttendanceSessionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: dto.sessionId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status === AttendanceSessionStatus.SUBMITTED) {
        throw new BadRequestException('Attendance session is already submitted.');
      }

      if (
        session.status === AttendanceSessionStatus.LOCKED ||
        session.status === AttendanceSessionStatus.CANCELLED
      ) {
        throw new BadRequestException(
          'Cannot submit a locked or cancelled session.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.submit',
      );

      const recordRepository = manager.getRepository(AttendanceRecord);
      const unmarkedCount = await recordRepository.count({
        where: {
          sessionId: dto.sessionId,
          status: IsNull(),
          deletedAt: IsNull(),
        },
      });

      if (unmarkedCount > 0) {
        throw new BadRequestException(
          `Attendance is incomplete. ${unmarkedCount} student(s) still have no status.`,
        );
      }

      session.status = AttendanceSessionStatus.SUBMITTED;
      session.submittedAt = new Date();
      session.submittedBy = actorUserId;
      session.updatedBy = actorUserId;

      const savedSession = await sessionRepository.save(session);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_SESSION_SUBMITTED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: dto.sessionId,
          description: 'Attendance session submitted.',
          newValues: {
            sessionId: dto.sessionId,
            status: savedSession.status,
            submittedAt: savedSession.submittedAt,
            note: dto.note ?? null,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedSession;
    });
  }

  async updateSession(
    sessionId: string,
    dto: UpdateAttendanceSessionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: sessionId, deletedAt: IsNull() },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.DRAFT) {
        throw new BadRequestException(
          'Only draft attendance sessions can be updated.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      if (dto.sessionDate !== undefined && dto.sessionDate !== null) {
        session.sessionDate = dto.sessionDate;
      }

      if (dto.startTime !== undefined || dto.endTime !== undefined) {
        const startTime =
          dto.startTime ?? session.startTime?.toISOString() ?? null;
        const endTime =
          dto.endTime ?? session.endTime?.toISOString() ?? null;

        if (!startTime || !endTime) {
          throw new BadRequestException(
            'Start time and end time are required.',
          );
        }

        const start = new Date(startTime);
        const end = new Date(endTime);

        if (
          Number.isNaN(start.getTime()) ||
          Number.isNaN(end.getTime()) ||
          end.getTime() <= start.getTime()
        ) {
          throw new BadRequestException(
            'Session end time must be after start time.',
          );
        }

        session.startTime = start;
        session.endTime = end;
      }

      if (dto.sessionTitle !== undefined) {
        session.sessionTitle = dto.sessionTitle;
      }

      if (dto.notes !== undefined) {
        session.notes = dto.notes;
      }

      session.updatedBy = actorUserId;

      const savedSession = await sessionRepository.save(session);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_SESSION_UPDATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: sessionId,
          description: 'Attendance session updated.',
          newValues: {
            sessionId,
            sessionTitle: savedSession.sessionTitle,
            sessionDate: savedSession.sessionDate,
            startTime: savedSession.startTime,
            endTime: savedSession.endTime,
            notes: savedSession.notes,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedSession;
    });
  }

  async cancelSession(
    sessionId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AttendanceSession);
      const session = await sessionRepository.findOne({
        where: { id: sessionId, deletedAt: IsNull() },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.DRAFT) {
        throw new BadRequestException(
          'Only draft sessions can be cancelled.',
        );
      }

      await this.assertSessionAccess(
        manager,
        session,
        actorUserId,
        'attendance.update',
      );

      session.status = AttendanceSessionStatus.CANCELLED;
      session.lockedAt = new Date();
      session.updatedBy = actorUserId;

      const savedSession = await sessionRepository.save(session);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_SESSION_CANCELLED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: sessionId,
          description: 'Attendance session cancelled.',
          newValues: {
            sessionId,
            status: savedSession.status,
            cancelledAt: savedSession.lockedAt,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedSession;
    });
  }

  async correctAttendance(
    dto: CorrectAttendanceDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'attendance.correct',
    );

    if (scope !== DataScope.ALL && scope !== DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You do not have permission to correct attendance.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const recordRepository = manager.getRepository(AttendanceRecord);
      const historyRepository = manager.getRepository(AttendanceStatusHistory);

      const record = await recordRepository.findOne({
        where: { id: dto.recordId, deletedAt: IsNull() },
      });

      if (!record) {
        throw new NotFoundException('Attendance record not found.');
      }

      const session = await manager.getRepository(AttendanceSession).findOne({
        where: { id: record.sessionId, deletedAt: IsNull() },
      });

      if (!session) {
        throw new NotFoundException('Attendance session not found.');
      }

      if (session.status !== AttendanceSessionStatus.SUBMITTED) {
        throw new BadRequestException(
          'Corrections are only allowed on submitted sessions.',
        );
      }

      await this.assertBatchAccess(
        manager,
        { id: session.batchId } as Batch,
        actorUserId,
        'attendance.correct',
      );

      const newStatus = dto.status as AttendanceStatus;

      if (!Object.values(AttendanceStatus).includes(newStatus)) {
        throw new BadRequestException('Invalid attendance status.');
      }

      if (record.status === newStatus) {
        throw new BadRequestException('Record already has this status.');
      }

      const oldStatus = record.status;
      record.status = newStatus;
      record.markedBy = actorUserId;
      record.markedAt = new Date();

      await recordRepository.save(record);

      await historyRepository.save(
        historyRepository.create({
          attendanceRecordId: record.id,
          previousStatus: oldStatus,
          newStatus,
          actionType: AttendanceActionType.CORRECTION,
          changedBy: actorUserId,
          reason: dto.reason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_CORRECTED',
          entityType: AUDIT_RECORD_ENTITY_TYPE,
          entityId: record.id,
          description: `Attendance corrected for student ${record.studentId}.`,
          oldValues: {
            sessionId: record.sessionId,
            studentId: record.studentId,
            status: oldStatus,
          },
          newValues: {
            sessionId: record.sessionId,
            studentId: record.studentId,
            status: newStatus,
            reason: dto.reason,
          },
          ...requestInfo,
        },
        manager,
      );

      return record;
    });
  }

  async requestExcuse(
    dto: RequestAttendanceExcuseDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'attendance.excuse.request',
    );

    if (scope === DataScope.OWN) {
      const actorStudentId = await this.resolveStudentId(actorUserId);
      const record = await this.recordRepository.findOne({
        where: {
          id: dto.attendanceRecordId,
          deletedAt: IsNull(),
        },
      });
      if (!record || record.studentId !== actorStudentId) {
        throw new ForbiddenException(
          'Students can only request excuses for their own attendance records.',
        );
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const excuseRepository = manager.getRepository(AttendanceExcuse);

      const record = await manager.getRepository(AttendanceRecord).findOne({
        where: { id: dto.attendanceRecordId, deletedAt: IsNull() },
      });

      if (!record) {
        throw new NotFoundException('Attendance record not found.');
      }

      const excuse = excuseRepository.create({
        attendanceRecordId: dto.attendanceRecordId,
        studentId: record.studentId,
        reason: dto.reason,
        status: ExcuseStatus.PENDING,
        requestedBy: actorUserId,
      });

      const saved = await excuseRepository.save(excuse);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_EXCUSE_REQUESTED',
          entityType: AUDIT_EXCUSE_ENTITY_TYPE,
          entityId: saved.id,
          description: 'Absence excuse requested.',
          newValues: {
            attendanceRecordId: dto.attendanceRecordId,
            studentId: record.studentId,
          },
          ...requestInfo,
        },
        manager,
      );

      await this.notifyUser(
        record.studentId,
        'attendance.excuse.requested',
        'Absence excuse requested',
        'Your absence excuse request has been submitted for review.',
      );

      return saved;
    });
  }

  async approveExcuse(
    dto: ApproveAttendanceExcuseDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'attendance.excuse.approve',
    );

    if (scope !== DataScope.ALL && scope !== DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You do not have permission to approve excuses.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const excuseRepository = manager.getRepository(AttendanceExcuse);
      const recordRepository = manager.getRepository(AttendanceRecord);
      const historyRepository = manager.getRepository(AttendanceStatusHistory);

      const excuse = await excuseRepository.findOne({
        where: { id: dto.excuseId, deletedAt: IsNull() },
      });

      if (!excuse) {
        throw new NotFoundException('Excuse request not found.');
      }

      if (excuse.status !== ExcuseStatus.PENDING) {
        throw new BadRequestException(
          `Excuse is already ${excuse.status.toLowerCase()}.`,
        );
      }

      excuse.status = dto.status;
      excuse.reviewedBy = actorUserId;
      excuse.reviewedAt = new Date();
      excuse.reviewNote =
        dto.status === ExcuseStatus.REJECTED ? dto.reviewNote ?? null : null;

      const savedExcuse = await excuseRepository.save(excuse);

      if (dto.status === ExcuseStatus.APPROVED) {
        const record = await recordRepository.findOne({
          where: { id: excuse.attendanceRecordId, deletedAt: IsNull() },
        });

        if (record) {
          const oldStatus = record.status;
          record.status = AttendanceStatus.EXCUSED;
          record.markedBy = actorUserId;
          record.markedAt = new Date();

          await recordRepository.save(record);

          await manager.query(
            `UPDATE attendance_records SET updated_at = $1 WHERE id = $2`,
            [new Date(), record.id],
          );

          await historyRepository.save(
            historyRepository.create({
              attendanceRecordId: record.id,
              previousStatus: oldStatus,
              newStatus: AttendanceStatus.EXCUSED,
              actionType: AttendanceActionType.EXCUSE_APPROVED,
              changedBy: actorUserId,
              reason: 'Excuse approved',
            }),
          );
        }
      }

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ATTENDANCE_EXCUSE_REVIEWED',
          entityType: AUDIT_EXCUSE_ENTITY_TYPE,
          entityId: savedExcuse.id,
          description: `Absence excuse ${dto.status.toLowerCase()}.`,
          newValues: {
            excuseId: savedExcuse.id,
            studentId: excuse.studentId,
            status: savedExcuse.status,
            reviewNote: savedExcuse.reviewNote ?? null,
          },
          ...requestInfo,
        },
        manager,
      );

      await this.notifyUser(
        excuse.studentId,
        'attendance.excuse.reviewed',
        `Absence excuse ${dto.status.toLowerCase()}`,
        `Your absence excuse request has been ${dto.status.toLowerCase()}.${dto.status === ExcuseStatus.REJECTED && dto.reviewNote ? ` Reason: ${dto.reviewNote}` : ''}`,
      );

      return savedExcuse;
    });
  }

  async getStudentHistory(
    studentId: string,
    actorUserId: string,
  ) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'attendance.read',
    );

    if (scope === DataScope.OWN) {
      const actorStudentId = await this.resolveStudentId(actorUserId);
      if (actorStudentId !== studentId) {
        throw new ForbiddenException(
          'Students can only view their own attendance history.',
        );
      }
    }

    const student = await this.studentRepository.findOne({
      where: { id: studentId, deletedAt: IsNull() },
    });

    if (!student) {
      throw new NotFoundException('Student not found.');
    }

    const records = await this.recordRepository.find({
      where: { studentId, deletedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });

    return {
      student: {
        id: student.id,
        studentCode: student.studentCode,
        firstName: student.firstName,
        lastName: student.lastName,
      },
      records: records.map((record) => ({
        id: record.id,
        sessionId: record.sessionId,
        classDate: null,
        batchId: null,
        batchCode: null,
        courseTitle: null,
        status: record.status,
        markedAt: record.markedAt,
        excuseReason: null,
      })),
    };
  }

  async getMyRecords(actorUserId: string) {
    const studentId = await this.resolveStudentId(actorUserId);

    if (!studentId) {
      throw new NotFoundException('Student profile not found for this user.');
    }

    return this.getStudentHistory(studentId, actorUserId);
  }

  async getReport(
    query: QueryAttendanceReportDto,
    actorUserId: string,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    const queryBuilder = this.recordRepository
      .createQueryBuilder('record')
      .innerJoin(
        'attendance_sessions',
        'session',
        'session.id = record.sessionId',
      )
      .where('record.deletedAt IS NULL')
      .andWhere('session.deletedAt IS NULL');

    await this.applyRecordListScope(queryBuilder, actorUserId, 'attendance.reports.read');

    if (query.studentId) {
      queryBuilder.andWhere('record.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    if (query.trainerId) {
      queryBuilder.andWhere(
        `EXISTS (
          SELECT 1 FROM batch_trainers bt
          INNER JOIN trainers t ON t.id = bt.trainer_id
          WHERE bt.batch_id = session.batch_id
            AND t.user_id = :trainerId
        )`,
        { trainerId: query.trainerId },
      );
    }

    if (query.status) {
      queryBuilder.andWhere('record.status = :status', {
        status: query.status,
      });
    }

    if (query.dateFrom) {
      queryBuilder.andWhere('session.sessionDate >= :dateFrom', {
        dateFrom: query.dateFrom,
      });
    }

    if (query.dateTo) {
      queryBuilder.andWhere('session.sessionDate <= :dateTo', {
        dateTo: query.dateTo,
      });
    }

    const [data, total] = await queryBuilder
      .orderBy('session.sessionDate', 'DESC')
      .addOrderBy('record.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const summary = this.computeSummary(data);

    return {
      items: data.map((record) => ({
        id: record.id,
        sessionId: record.sessionId,
        studentId: record.studentId,
        status: record.status,
        markedAt: record.markedAt,
        markedBy: record.markedBy,
      })),
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private computeSummary(records: AttendanceRecord[]): AttendanceSummary {
    const summary: AttendanceSummary = {
      total: records.length,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      unmarked: 0,
    };

    for (const record of records) {
      switch (record.status) {
        case AttendanceStatus.PRESENT:
          summary.present++;
          break;
        case AttendanceStatus.ABSENT:
          summary.absent++;
          break;
        case AttendanceStatus.LATE:
          summary.late++;
          break;
        case AttendanceStatus.EXCUSED:
          summary.excused++;
          break;
        default:
          summary.unmarked++;
      }
    }

    return summary;
  }

  private mapRecordToRow(record: AttendanceRecord): AttendanceRecordRow {
    const student = record.student;
    const studentName = student
      ? `${student.firstName} ${student.lastName}`.trim() || null
      : null;

    return {
      id: record.id,
      studentId: record.studentId,
      studentCode: student?.studentCode ?? null,
      studentName,
      email: student?.email ?? null,
      status: record.status,
      arrivalTime: record.arrivalTime,
      markedBy: record.markedBy,
      markedAt: record.markedAt,
      remarks: record.remarks,
    };
  }

  private async resolveStudentId(userId: string): Promise<string | null> {
    const student = await this.studentRepository.findOne({
      where: { userId, deletedAt: IsNull() },
    });
    return student?.id ?? null;
  }

  private async applySessionListScope(
    queryBuilder: SelectQueryBuilder<AttendanceSession>,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.ASSIGNED) {
      queryBuilder.andWhere(ASSIGNED_BATCH_EXISTS, { actorUserId });
      return;
    }

    const actorStudentId = await this.resolveStudentId(actorUserId);

    if (actorStudentId) {
      queryBuilder.andWhere(
        `EXISTS (
          SELECT 1 FROM attendance_records ar
          WHERE ar.session_id = session.id
            AND ar.student_id = :actorStudentId
            AND ar.deleted_at IS NULL
        )`,
        { actorStudentId },
      );
    } else {
      queryBuilder.andWhere('1 = 0');
    }
  }

  private async applyRecordListScope(
    queryBuilder: SelectQueryBuilder<AttendanceRecord>,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.ASSIGNED) {
      queryBuilder.andWhere(
        `EXISTS (
          SELECT 1 FROM batch_trainers bt
          INNER JOIN trainers t ON t.id = bt.trainer_id
          WHERE bt.batch_id = session.batch_id
            AND t.user_id = :actorUserId
        )`,
        { actorUserId },
      );
      return;
    }

    const actorStudentId = await this.resolveStudentId(actorUserId);

    if (actorStudentId) {
      queryBuilder.andWhere('record.studentId = :actorStudentId', {
        actorStudentId,
      });
    } else {
      queryBuilder.andWhere('1 = 0');
    }
  }

  private async assertSessionAccess(
    manager: EntityManager,
    session: AttendanceSession,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      const actorStudentId = await this.resolveStudentId(actorUserId);
      const hasRecord = await manager.getRepository(AttendanceRecord).count({
        where: {
          sessionId: session.id,
          studentId: actorStudentId ?? '',
          deletedAt: IsNull(),
        },
      });

      if (hasRecord > 0) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this attendance session.',
      );
    }

    const batchTrainerRepo = manager.getRepository(BatchTrainer);
    const assigned = await batchTrainerRepo.findOne({
      where: {
        batchId: session.batchId,
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException(
        'You do not have access to this attendance session.',
      );
    }
  }

  private async assertBatchAccess(
    manager: EntityManager,
    batch: Batch,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    const batchTrainerRepo = manager.getRepository(BatchTrainer);
    const assigned = await batchTrainerRepo.findOne({
      where: {
        batchId: batch.id,
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException(
        'You do not have access to this batch.',
      );
    }
  }

  private async notifyUser(
    userId: string,
    eventKey: string,
    title: string,
    message: string,
  ): Promise<void> {
    try {
      await this.notificationService.sendNotification({
        userId,
        category: NotificationCategory.STUDENT,
        eventKey,
        title,
        message,
        channels: [NotificationChannel.IN_APP],
        priority: NotificationPriority.NORMAL,
      });
    } catch {
      // Notification failures must not break attendance operations.
    }
  }
}
