import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Student } from './entities/student.entity.js';
import { User } from '../users/entities/user.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateStudentDto } from './dto/create-student.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { QueryStudentDto } from './dto/query-student.dto.js';

import { StudentStatus } from './enums/student-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'STUDENT';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class StudentsService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
  ) {}

  /**
   * Audit snapshot. Free-text fields such as `address` and `notes` are left
   * out on purpose: they can hold unnecessary personal information and are
   * not needed to explain a change.
   */
  private snapshotStudent(student: Student): Record<string, unknown> {
    return {
      studentCode: student.studentCode,
      firstName: student.firstName,
      lastName: student.lastName,
      gender: student.gender ?? null,
      dateOfBirth: student.dateOfBirth ?? null,
      email: student.email ?? null,
      phone: student.phone ?? null,
      guardianName: student.guardianName ?? null,
      guardianPhone: student.guardianPhone ?? null,
      guardianRelationship: student.guardianRelationship ?? null,
      status: student.status,
      userId: student.userId ?? null,
    };
  }

  /**
   * Requests the next value from a PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   */
  private async generateStudentCode(manager: EntityManager): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('student_code_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a student code.');
    }

    const year = new Date().getFullYear();

    return `STU-${year}-${String(sequence).padStart(6, '0')}`;
  }

  private async assertUserCanBeLinked(
    manager: EntityManager,
    userId: string,
    currentStudentId?: string,
  ): Promise<void> {
    const userRepository = manager.getRepository(User);
    const studentRepository = manager.getRepository(Student);

    const user = await userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Linked user account not found.');
    }

    // Include soft-deleted profiles: the unique index still reserves the
    // account, so a clear conflict is better than a raw database error.
    const existingStudent = await studentRepository.findOne({
      where: { userId },
      withDeleted: true,
    });

    if (existingStudent && existingStudent.id !== currentStudentId) {
      throw new ConflictException(
        'This user is already linked to a student profile.',
      );
    }
  }

  private async requireListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'Assigned student access is not available until batches and enrollments are configured.',
      );
    }

    return scope;
  }

  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    student: Student,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN && student.userId === actorUserId) {
      return;
    }

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'Assigned student access is not available until batches and enrollments are configured.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this student.',
    );
  }

  /**
   * Keeps only values the client actually sent. DTO instances expose every
   * declared field, so an unfiltered `Object.assign` would overwrite columns
   * with `undefined`. `null` is kept only for `userId`, the one field that
   * can be cleared through the API.
   */
  private pickDefinedFields(dto: object): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(dto).filter(
        ([key, value]) =>
          value !== undefined &&
          (value !== null || key === 'userId'),
      ),
    );
  }

  async create(
    dto: CreateStudentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Student> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const studentRepository = manager.getRepository(Student);

        if (dto.userId) {
          await this.assertUserCanBeLinked(manager, dto.userId);
        }

        const studentCode = await this.generateStudentCode(manager);

        const student = studentRepository.create({
          studentCode,
          userId: dto.userId ?? null,
          firstName: dto.firstName,
          lastName: dto.lastName,
          gender: dto.gender ?? null,
          dateOfBirth: dto.dateOfBirth ?? null,
          email: dto.email ?? null,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          guardianName: dto.guardianName ?? null,
          guardianPhone: dto.guardianPhone ?? null,
          guardianRelationship: dto.guardianRelationship ?? null,
          notes: dto.notes ?? null,
          createdBy: actorUserId,
        });

        const savedStudent = await studentRepository.save(student);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedStudent.id,
            description: 'Student profile created.',
            newValues: this.snapshotStudent(savedStudent),
            ...requestInfo,
          },
          manager,
        );

        return savedStudent;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A student with the same unique information already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(query: QueryStudentDto, actorUserId: string) {
    const scope = await this.requireListScope(
      actorUserId,
      'students.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.studentRepository
      .createQueryBuilder('student')
      .orderBy('student.createdAt', 'DESC');

    // Students only ever see their own profile. Trainers are denied above
    // until a trainer-to-batch-to-enrollment relationship exists.
    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('student.userId = :actorUserId', {
        actorUserId,
      });
    }

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          student.studentCode ILIKE :search OR
          student.firstName ILIKE :search OR
          student.lastName ILIKE :search OR
          student.email ILIKE :search OR
          student.phone ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.status) {
      queryBuilder.andWhere('student.status = :status', {
        status: query.status,
      });
    }

    if (query.gender) {
      queryBuilder.andWhere('student.gender = :gender', {
        gender: query.gender,
      });
    }

    const [data, total] = await queryBuilder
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

  async findOne(id: string, actorUserId: string): Promise<Student> {
    const student = await this.studentRepository.findOne({
      where: { id },
    });

    if (!student) {
      throw new NotFoundException('Student not found.');
    }

    await this.assertRecordScope(actorUserId, 'students.read', student);

    return student;
  }

  async update(
    id: string,
    dto: UpdateStudentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Student> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const studentRepository = manager.getRepository(Student);

        const student = await studentRepository.findOne({
          where: { id },
        });

        if (!student) {
          throw new NotFoundException('Student not found.');
        }

        await this.assertRecordScope(
          actorUserId,
          'students.update',
          student,
        );

        const oldValues = this.snapshotStudent(student);
        const changes = this.pickDefinedFields(dto);

        let accountLinkChanged = false;

        if (Object.prototype.hasOwnProperty.call(changes, 'userId')) {
          const nextUserId = changes.userId as string | null;

          if (nextUserId !== student.userId) {
            if (nextUserId) {
              await this.assertUserCanBeLinked(
                manager,
                nextUserId,
                id,
              );
            }

            student.userId = nextUserId;
            accountLinkChanged = true;
          }

          delete changes.userId;
        }

        Object.assign(student, changes);
        student.updatedBy = actorUserId;

        const savedStudent = await studentRepository.save(student);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Student profile updated.',
            oldValues,
            newValues: this.snapshotStudent(savedStudent),
            ...requestInfo,
          },
          manager,
        );

        if (accountLinkChanged) {
          await this.auditLogsService.record(
            {
              actorUserId,
              action: 'STUDENT_ACCOUNT_LINKED',
              entityType: AUDIT_ENTITY_TYPE,
              entityId: id,
              description: savedStudent.userId
                ? 'User account linked to student.'
                : 'User account unlinked from student.',
              oldValues: { userId: oldValues.userId },
              newValues: { userId: savedStudent.userId ?? null },
              ...requestInfo,
            },
            manager,
          );
        }

        return savedStudent;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A unique value is already in use.');
      }

      throw error;
    }
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Student> {
    return this.dataSource.transaction(async (manager) => {
      const studentRepository = manager.getRepository(Student);

      const student = await studentRepository.findOne({
        where: { id },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'students.update',
        student,
      );

      const oldValues = this.snapshotStudent(student);

      student.status = StudentStatus.INACTIVE;
      student.updatedBy = actorUserId;

      const savedStudent = await studentRepository.save(student);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'STUDENT_DEACTIVATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Student deactivated.',
          oldValues,
          newValues: this.snapshotStudent(savedStudent),
          ...requestInfo,
        },
        manager,
      );

      return savedStudent;
    });
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const studentRepository = manager.getRepository(Student);

      const student = await studentRepository.findOne({
        where: { id },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'students.delete',
        student,
      );

      const oldValues = this.snapshotStudent(student);

      student.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await studentRepository.save(student);
      await studentRepository.softRemove(student);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'STUDENT_DELETED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Student soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );
    });
  }

  async restore(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Student> {
    return this.dataSource.transaction(async (manager) => {
      const studentRepository = manager.getRepository(Student);

      const student = await studentRepository.findOne({
        where: { id },
        withDeleted: true,
      });

      if (!student) {
        throw new NotFoundException('Student record not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'students.update',
        student,
      );

      if (!student.deletedAt) {
        throw new BadRequestException('Student is not deleted.');
      }

      await studentRepository.restore(id);

      const restoredStudent = await studentRepository.findOne({
        where: { id },
      });

      if (!restoredStudent) {
        throw new NotFoundException('Student not found.');
      }

      restoredStudent.updatedBy = actorUserId;

      const savedStudent = await studentRepository.save(restoredStudent);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'STUDENT_RESTORED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Student restored.',
          oldValues: { deletedAt: student.deletedAt },
          newValues: this.snapshotStudent(savedStudent),
          ...requestInfo,
        },
        manager,
      );

      return savedStudent;
    });
  }
}
