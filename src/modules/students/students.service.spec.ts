import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { StudentsService } from './students.service.js';
import { Student } from './entities/student.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { QueryStudentDto } from './dto/query-student.dto.js';
import { StudentGender } from './enums/student-gender.enum.js';
import { StudentStatus } from './enums/student-status.enum.js';

const STUDENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const OTHER_STUDENT_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f602';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: STUDENT_ID,
    studentCode: 'STU-2026-000001',
    userId: null,
    user: null,
    firstName: 'Sok',
    lastName: 'Dara',
    gender: StudentGender.MALE,
    dateOfBirth: '2004-05-20',
    email: 'sok.dara@example.com',
    phone: '012345678',
    organization: null,
    position: null,
    address: 'Phnom Penh, Cambodia',
    guardianName: 'Sok Vanna',
    guardianPhone: '098765432',
    guardianRelationship: 'Father',
    status: StudentStatus.ACTIVE,
    notes: 'New student',
    createdBy: ACTOR_ID,
    updatedBy: null,
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

describe('StudentsService', () => {
  let service: StudentsService;

  let studentRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txStudentRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
    restore: ReturnType<typeof vi.fn>;
  };
  let txUserRepository: { findOne: ReturnType<typeof vi.fn> };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    studentRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    txStudentRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<Student>) => input as Student),
      save: vi.fn(async (student: Student) => student),
      softRemove: vi.fn(async (student: Student) => student),
      restore: vi.fn().mockResolvedValue(undefined),
    };
    txUserRepository = { findOne: vi.fn() };

    manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === Student ? txStudentRepository : txUserRepository,
      ),
      query: vi.fn().mockResolvedValue([{ sequence: '42' }]),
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
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsService,
        {
          provide: getRepositoryToken(Student),
          useValue: studentRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: DataScopeService, useValue: dataScopeService },
      ],
    }).compile();

    service = module.get<StudentsService>(StudentsService);
  });

  describe('create', () => {
    const dto = {
      firstName: 'Sok',
      lastName: 'Dara',
      gender: StudentGender.MALE,
      email: 'sok.dara@example.com',
    };

    it('generates a student code from the sequence and records an audit event', async () => {
      const saved = buildStudent();
      txStudentRepository.save.mockResolvedValue(saved);

      await expect(
        service.create(dto, ACTOR_ID, {
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
      ).resolves.toBe(saved);

      const year = new Date().getFullYear();

      expect(manager.query).toHaveBeenCalledWith(
        `SELECT nextval('student_code_seq') AS sequence`,
      );
      expect(txStudentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          studentCode: `STU-${year}-000042`,
          firstName: 'Sok',
          lastName: 'Dara',
          createdBy: ACTOR_ID,
          userId: null,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'STUDENT_CREATED',
          entityType: 'STUDENT',
          entityId: saved.id,
          description: 'Student profile created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
    });

    it('links a user account when it exists and is not already linked', async () => {
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });
      txStudentRepository.findOne.mockResolvedValue(null);

      await service.create({ ...dto, userId: USER_ID }, ACTOR_ID);

      expect(txStudentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
      );
    });

    it('rejects a missing linked user account', async () => {
      txUserRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create({ ...dto, userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txStudentRepository.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('rejects a user account already linked to another student', async () => {
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });
      txStudentRepository.findOne.mockResolvedValue(
        buildStudent({ id: OTHER_STUDENT_ID, userId: USER_ID }),
      );

      await expect(
        service.create({ ...dto, userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(txStudentRepository.findOne).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        withDeleted: true,
      });
      expect(txStudentRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txStudentRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    function createQueryBuilder() {
      const qb = {
        orderBy: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        take: vi.fn().mockReturnThis(),
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[buildStudent()], 1]),
      };
      studentRepository.createQueryBuilder.mockReturnValue(qb);
      return qb;
    }

    it('applies search, status, gender filters, and pagination', async () => {
      const qb = createQueryBuilder();

      await expect(
        service.findAll(
          {
            page: 2,
            limit: 5,
            search: '  Sok ',
            status: StudentStatus.ACTIVE,
            gender: StudentGender.MALE,
          },
          ACTOR_ID,
        ),
      ).resolves.toEqual({
        data: [buildStudent()],
        pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('student.studentCode ILIKE :search'),
        { search: '%Sok%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'student.status = :status',
        { status: StudentStatus.ACTIVE },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'student.gender = :gender',
        { gender: StudentGender.MALE },
      );
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
    });

    it('restricts an OWN scope to the actor student profile', async () => {
      const qb = createQueryBuilder();
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await service.findAll({} as QueryStudentDto, ACTOR_ID);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'student.userId = :actorUserId',
        { actorUserId: ACTOR_ID },
      );
      expect(dataScopeService.requireScope).toHaveBeenCalledWith(
        ACTOR_ID,
        'students.read',
      );
    });

    it('denies the ASSIGNED scope until enrollments exist', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      await expect(
        service.findAll({} as QueryStudentDto, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(studentRepository.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('returns a student for an ALL scope actor', async () => {
      const student = buildStudent();
      studentRepository.findOne.mockResolvedValue(student);

      await expect(service.findOne(STUDENT_ID, ACTOR_ID)).resolves.toBe(
        student,
      );
    });

    it('throws NotFoundException when the student does not exist', async () => {
      studentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(STUDENT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a student outside the actor OWN scope', async () => {
      studentRepository.findOne.mockResolvedValue(
        buildStudent({ userId: USER_ID }),
      );
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(
        service.findOne(STUDENT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows the actor own profile under OWN scope', async () => {
      const student = buildStudent({ userId: ACTOR_ID });
      studentRepository.findOne.mockResolvedValue(student);
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(service.findOne(STUDENT_ID, ACTOR_ID)).resolves.toBe(
        student,
      );
    });

    it('denies the ASSIGNED scope', async () => {
      studentRepository.findOne.mockResolvedValue(buildStudent());
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      await expect(
        service.findOne(STUDENT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('update', () => {
    it('updates only provided fields and records before-and-after audit values', async () => {
      const student = buildStudent();
      txStudentRepository.findOne.mockResolvedValue(student);

      const result = await service.update(
        STUDENT_ID,
        { firstName: 'Sokheng', lastName: undefined as unknown as string },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.firstName).toBe('Sokheng');
      expect(result.lastName).toBe('Dara');
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'STUDENT_UPDATED',
          entityType: 'STUDENT',
          entityId: STUDENT_ID,
          description: 'Student profile updated.',
          oldValues: expect.objectContaining({ firstName: 'Sok' }),
          newValues: expect.objectContaining({ firstName: 'Sokheng' }),
          requestId: 'request-2',
        }),
        manager,
      );

      const auditInput = auditLogsService.record.mock.calls[0][0] as {
        oldValues: Record<string, unknown>;
        newValues: Record<string, unknown>;
      };
      expect(auditInput.oldValues).not.toHaveProperty('address');
      expect(auditInput.oldValues).not.toHaveProperty('notes');
    });

    it('links a free user account and records an account-linked audit event', async () => {
      txStudentRepository.findOne
        .mockResolvedValueOnce(buildStudent())
        .mockResolvedValueOnce(null);
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });

      const result = await service.update(
        STUDENT_ID,
        { userId: USER_ID },
        ACTOR_ID,
      );

      expect(result.userId).toBe(USER_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'STUDENT_ACCOUNT_LINKED',
          entityId: STUDENT_ID,
          oldValues: { userId: null },
          newValues: { userId: USER_ID },
        }),
        manager,
      );
    });

    it('rejects linking a user account already used by another student', async () => {
      txStudentRepository.findOne
        .mockResolvedValueOnce(buildStudent())
        .mockResolvedValueOnce(
          buildStudent({ id: OTHER_STUDENT_ID, userId: USER_ID }),
        );
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });

      await expect(
        service.update(STUDENT_ID, { userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(txStudentRepository.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('allows unlinking a user account with null', async () => {
      txStudentRepository.findOne.mockResolvedValue(
        buildStudent({ userId: USER_ID }),
      );

      const result = await service.update(
        STUDENT_ID,
        { userId: null as unknown as string },
        ACTOR_ID,
      );

      expect(result.userId).toBeNull();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'STUDENT_ACCOUNT_LINKED',
          description: 'User account unlinked from student.',
        }),
        manager,
      );
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txStudentRepository.findOne.mockResolvedValue(buildStudent());
      txStudentRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(STUDENT_ID, { firstName: 'Sokheng' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('deactivate', () => {
    it('sets the status to inactive and records an audit event', async () => {
      txStudentRepository.findOne.mockResolvedValue(buildStudent());

      const result = await service.deactivate(STUDENT_ID, ACTOR_ID);

      expect(result.status).toBe(StudentStatus.INACTIVE);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'STUDENT_DEACTIVATED',
          entityType: 'STUDENT',
          entityId: STUDENT_ID,
          newValues: expect.objectContaining({
            status: StudentStatus.INACTIVE,
          }),
        }),
        manager,
      );
    });
  });

  describe('remove', () => {
    it('soft-removes the student and records an audit event', async () => {
      const student = buildStudent();
      txStudentRepository.findOne.mockResolvedValue(student);

      await expect(
        service.remove(STUDENT_ID, ACTOR_ID),
      ).resolves.toBeUndefined();

      expect(txStudentRepository.softRemove).toHaveBeenCalledWith(student);
      expect(student.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'STUDENT_DELETED',
          entityType: 'STUDENT',
          entityId: STUDENT_ID,
        }),
        manager,
      );
    });
  });

  describe('restore', () => {
    it('restores a soft-deleted student and records an audit event', async () => {
      const deletedStudent = buildStudent({
        deletedAt: new Date('2026-12-17T00:00:00.000Z'),
      });
      const restoredStudent = buildStudent();
      txStudentRepository.findOne
        .mockResolvedValueOnce(deletedStudent)
        .mockResolvedValueOnce(restoredStudent);

      const result = await service.restore(STUDENT_ID, ACTOR_ID);

      expect(txStudentRepository.restore).toHaveBeenCalledWith(STUDENT_ID);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'STUDENT_RESTORED',
          entityType: 'STUDENT',
          entityId: STUDENT_ID,
        }),
        manager,
      );
    });

    it('rejects restoring a student that is not deleted', async () => {
      txStudentRepository.findOne.mockResolvedValue(buildStudent());

      await expect(
        service.restore(STUDENT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txStudentRepository.restore).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the student record is missing', async () => {
      txStudentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.restore(STUDENT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
