import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import supertest from 'supertest';

import { AppModule } from '../../src/app.module.js';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor.js';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter.js';
import { User, UserStatus } from '../../src/modules/users/entities/user.entity.js';
import { UserRole } from '../../src/modules/roles/entities/user-role.entity.js';
import { Role } from '../../src/modules/roles/entities/role.entity.js';
import { Trainer } from '../../src/modules/trainers/entities/trainer.entity.js';
import { TrainerStatus } from '../../src/modules/trainers/enums/trainer-status.enum.js';
import { Student } from '../../src/modules/students/entities/student.entity.js';
import { StudentStatus } from '../../src/modules/students/enums/student-status.enum.js';
import { CourseCategory } from '../../src/modules/courses/entities/course-category.entity.js';
import { Course } from '../../src/modules/courses/entities/course.entity.js';
import { CourseLevel } from '../../src/modules/courses/enums/course-level.enum.js';
import { CourseCurrency } from '../../src/modules/courses/enums/course-currency.enum.js';
import { CourseStatus } from '../../src/modules/courses/enums/course-status.enum.js';
import { LearningMode } from '../../src/modules/courses/dto/public-course-query.dto.js';
import { Batch } from '../../src/modules/batches/entities/batch.entity.js';
import { BatchStatus } from '../../src/modules/batches/enums/batch-status.enum.js';
import { BatchTrainer } from '../../src/modules/batches/entities/batch-trainer.entity.js';
import { Enrollment } from '../../src/modules/enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../src/modules/enrollments/enums/enrollment-status.enum.js';

const TEST_PASSWORD = 'StrongPassword123';
const PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$YsHUdChuk00gBrvCpyb/lw$LWV6decIU4xKuHfT/NuP35SpMLg2/9u5cVhdVDK6CIE';

function offsetDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function login(http: Parameters<typeof supertest>[0], email: string) {
  const res = await supertest(http)
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);
  return res.body.data.accessToken as string;
}

describe('Attendance Management (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let http: Parameters<typeof supertest>[0];

  let trainerUserId: string;
  let trainerId: string;
  let _studentUserId: string;
  let studentId: string;
  let _adminUserId: string;
  let courseId: string;
  let batchId: string;
  let sessionId: string;
  let recordId: string;

  let trainerToken: string;
  let studentToken: string;
  let adminToken: string;

  let suffix: number;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));

    dataSource = app.get(DataSource);
    http = app.getHttpServer();

    suffix = Date.now();

    const userRepo = dataSource.getRepository(User);
    const roleRepo = dataSource.getRepository(Role);
    const userRoleRepo = dataSource.getRepository(UserRole);
    const trainerRepo = dataSource.getRepository(Trainer);
    const studentRepo = dataSource.getRepository(Student);
    const categoryRepo = dataSource.getRepository(CourseCategory);
    const courseRepo = dataSource.getRepository(Course);
    const batchRepo = dataSource.getRepository(Batch);
    const batchTrainerRepo = dataSource.getRepository(BatchTrainer);
    const enrollmentRepo = dataSource.getRepository(Enrollment);

    const trainerRole = await roleRepo.findOne({ where: { code: 'TRAINER' } });
    const studentRole = await roleRepo.findOne({ where: { code: 'STUDENT' } });
    const adminRole = await roleRepo.findOne({ where: { code: 'SUPER_ADMIN' } });

    // --- Trainer ---
    const trainerUser = await userRepo.save(
      userRepo.create({
        firstName: 'Trainer',
        lastName: 'One',
        email: `trainer.e2e.${suffix}@example.com`,
        passwordHash: PASSWORD_HASH,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
      }),
    );
    trainerUserId = trainerUser.id;

    await userRoleRepo.save(
      userRoleRepo.create({ userId: trainerUser.id, roleId: trainerRole!.id }),
    );

    const trainer = await trainerRepo.save(
      trainerRepo.create({
        trainerCode: `TR_E2E_${suffix}`,
        userId: trainerUser.id,
        firstName: 'Trainer',
        lastName: 'One',
        status: TrainerStatus.ACTIVE,
      }),
    );
    trainerId = trainer.id;

    // --- Student ---
    const studentUser = await userRepo.save(
      userRepo.create({
        firstName: 'Student',
        lastName: 'One',
        email: `student.e2e.${suffix}@example.com`,
        passwordHash: PASSWORD_HASH,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
      }),
    );
    _studentUserId = studentUser.id;

    await userRoleRepo.save(
      userRoleRepo.create({ userId: studentUser.id, roleId: studentRole!.id }),
    );

    const student = await studentRepo.save(
      studentRepo.create({
        studentCode: `ST_E2E_${suffix}`,
        userId: studentUser.id,
        firstName: 'Student',
        lastName: 'One',
        status: StudentStatus.ACTIVE,
      }),
    );
    studentId = student.id;

    // --- Admin ---
    const adminUser = await userRepo.save(
      userRepo.create({
        firstName: 'Admin',
        lastName: 'User',
        email: `admin.e2e.${suffix}@example.com`,
        passwordHash: PASSWORD_HASH,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
      }),
    );
    _adminUserId = adminUser.id;

    if (adminRole) {
      await userRoleRepo.save(
        userRoleRepo.create({ userId: adminUser.id, roleId: adminRole.id }),
      );
    }

    // --- Course / Batch ---
    const category = await categoryRepo.save(
      categoryRepo.create({
        name: 'E2E Category',
        code: `E2E_CAT_${suffix}`,
        isActive: true,
      }),
    );

    const course = await courseRepo.save(
      courseRepo.create({
        courseCode: `E2E_${suffix}`,
        categoryId: category.id,
        title: 'E2E Course',
        slug: `e2e-course-${suffix}`,
        shortDescription: 'E2E course.',
        description: 'Full description.',
        learningObjectives: ['Learn'],
        level: CourseLevel.BEGINNER,
        durationHours: 40,
        price: '100.00',
        currency: CourseCurrency.USD,
        learningMode: LearningMode.ONLINE,
        status: CourseStatus.PUBLISHED,
      }),
    );
    courseId = course.id;

    const batch = await batchRepo.save(
      batchRepo.create({
        batchCode: `E2E_BATCH_${suffix}`,
        courseId: course.id,
        name: 'E2E Batch',
        startDate: offsetDate(-30),
        endDate: offsetDate(90),
        enrollmentStartDate: offsetDate(-30),
        enrollmentEndDate: offsetDate(90),
        capacity: 10,
        currency: 'USD',
        status: BatchStatus.ONGOING,
      }),
    );
    batchId = batch.id;

    // Trainer assigned to batch
    await batchTrainerRepo.save(
      batchTrainerRepo.create({ batchId, trainerId }),
    );

    // Student enrolled
    await enrollmentRepo.save(
      enrollmentRepo.create({
        studentId,
        batchId,
        status: EnrollmentStatus.CONFIRMED,
      }),
    );

    // Login tokens
    trainerToken = await login(http, `trainer.e2e.${suffix}@example.com`);
    studentToken = await login(http, `student.e2e.${suffix}@example.com`);
    adminToken = await login(http, `admin.e2e.${suffix}@example.com`);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Authentication', () => {
    it('logs in as trainer', async () => {
      const token = await login(http, `trainer.e2e.${suffix}@example.com`);
      expect(token).toBeDefined();
    });

    it('logs in as student', async () => {
      const token = await login(http, `student.e2e.${suffix}@example.com`);
      expect(token).toBeDefined();
    });

    it('logs in as admin', async () => {
      const token = await login(http, `admin.e2e.${suffix}@example.com`);
      expect(token).toBeDefined();
    });
  });

  describe('Session management', () => {
    it('creates an attendance session for an assigned batch', async () => {
      const res = await supertest(http)
        .post('/api/v1/attendance/sessions')
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({
          batchId,
          courseId,
          sessionTitle: 'E2E Session 01',
          sessionDate: offsetDate(1),
          startTime: `${offsetDate(1)}T08:00:00+07:00`,
          endTime: `${offsetDate(1)}T10:00:00+07:00`,
          notes: 'E2E introduction session.',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('DRAFT');
      sessionId = res.body.data.id;
      expect(sessionId).toBeDefined();
    });

    it('rejects session creation for an unassigned batch', async () => {
      // Create another batch not assigned to this trainer
      const otherBatch = await dataSource
        .getRepository(Batch)
        .save(
          dataSource.getRepository(Batch).create({
            batchCode: `E2E_OTHER_${suffix}`,
            courseId,
            name: 'Other Batch',
            startDate: offsetDate(-30),
            endDate: offsetDate(90),
            enrollmentStartDate: offsetDate(-30),
            enrollmentEndDate: offsetDate(90),
            capacity: 10,
            currency: 'USD',
            status: BatchStatus.ONGOING,
          }),
        );

      await supertest(http)
        .post('/api/v1/attendance/sessions')
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({
          batchId: otherBatch.id,
          courseId,
          sessionTitle: 'Other Session',
          sessionDate: offsetDate(1),
          startTime: `${offsetDate(1)}T08:00:00+07:00`,
          endTime: `${offsetDate(1)}T10:00:00+07:00`,
        })
        .expect(403);
    });

    it('lists attendance sessions', async () => {
      const res = await supertest(http)
        .get('/api/v1/attendance/sessions')
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('gets session details', async () => {
      const res = await supertest(http)
        .get(`/api/v1/attendance/sessions/${sessionId}`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(sessionId);
    });
  });

  describe('Student attendance list', () => {
    it('returns enrolled students with NULL status', async () => {
      const res = await supertest(http)
        .get(`/api/v1/attendance/sessions/${sessionId}/students`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.totalStudents).toBe(1);
      expect(res.body.data.students).toHaveLength(1);
      expect(res.body.data.students[0].studentId).toBe(studentId);
      expect(res.body.data.students[0].status).toBeNull();
      recordId = res.body.data.students[0].attendanceRecordId;
      expect(recordId).toBeDefined();
    });

    it('does not create duplicate records on repeat calls', async () => {
      const res1 = await supertest(http)
        .get(`/api/v1/attendance/sessions/${sessionId}/students`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      const res2 = await supertest(http)
        .get(`/api/v1/attendance/sessions/${sessionId}/students`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      expect(res2.body.data.totalStudents).toBe(res1.body.data.totalStudents);
    });
  });

  describe('Manual attendance recording', () => {
    it('marks all unmarked students present', async () => {
      const res = await supertest(http)
        .patch(
          `/api/v1/attendance/sessions/${sessionId}/mark-all-present`,
        )
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({ remarks: 'E2E mark all present' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PRESENT');
      expect(res.body.data.updatedCount).toBeGreaterThanOrEqual(0);
    });

    it('marks an individual student absent', async () => {
      const res = await supertest(http)
        .patch(
          `/api/v1/attendance/sessions/${sessionId}/records/${recordId}`,
        )
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({
          status: 'ABSENT',
          arrivalTime: `${offsetDate(1)}T08:15:00+07:00`,
          remarks: 'Student absent.',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ABSENT');
    });
  });

  describe('Submission', () => {
    it('reviews attendance before submission (draft session)', async () => {
      const review = await supertest(http)
        .get(`/api/v1/attendance/sessions/${sessionId}/review`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(200);

      expect(review.body.success).toBe(true);
      expect(review.body.data.readyForSubmission).toBe(true);
    });

    it('submits the attendance session', async () => {
      const res = await supertest(http)
        .post(`/api/v1/attendance/sessions/${sessionId}/submit`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({ note: 'E2E submission.' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('SUBMITTED');
      expect(res.body.data.submittedBy).toBe(trainerUserId);
    });

    it('rejects submitting an already submitted session', async () => {
      await supertest(http)
        .post(`/api/v1/attendance/sessions/${sessionId}/submit`)
        .set('Authorization', `Bearer ${trainerToken}`)
        .expect(400);
    });

    it('rejects marking on a submitted session', async () => {
      await supertest(http)
        .patch(
          `/api/v1/attendance/sessions/${sessionId}/records/${recordId}`,
        )
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({ status: 'PRESENT' })
        .expect(400);
    });
  });

  describe('Locking', () => {
    it('locks a submitted session as admin', async () => {
      const res = await supertest(http)
        .post(`/api/v1/attendance/sessions/${sessionId}/lock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('LOCKED');
    });
  });

  describe('Excuses', () => {
    it('student submits an excuse request', async () => {
      const res = await supertest(http)
        .post('/api/v1/attendance/excuses')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          attendanceRecordId: recordId,
          reason: 'I was sick and could not attend.',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PENDING');
    });

    it('student views own excuse requests', async () => {
      const res = await supertest(http)
        .get('/api/v1/attendance/excuses/my')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
    });

    it('staff lists excuse requests', async () => {
      const res = await supertest(http)
        .get('/api/v1/admin/attendance/excuses?status=PENDING')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.data).toBeInstanceOf(Array);
    });
  });

  describe('Reports', () => {
    it('gets attendance overview report', async () => {
      const res = await supertest(http)
        .get('/api/v1/attendance/reports/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.summary).toBeDefined();
    });

    it('gets absence report', async () => {
      const res = await supertest(http)
        .get('/api/v1/attendance/reports/absences')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toBeInstanceOf(Array);
    });

    it('gets student attendance report', async () => {
      const res = await supertest(http)
        .get(`/api/v1/attendance/reports/students/${studentId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.summary).toBeDefined();
    });
  });
});
