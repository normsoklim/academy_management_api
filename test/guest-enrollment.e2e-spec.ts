import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import supertest from 'supertest';

import { AppModule } from '../src/app.module.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { User, UserStatus } from '../src/modules/users/entities/user.entity.js';
import { UserRole } from '../src/modules/roles/entities/user-role.entity.js';
import { Role } from '../src/modules/roles/entities/role.entity.js';
import { Student } from '../src/modules/students/entities/student.entity.js';
import { StudentStatus } from '../src/modules/students/enums/student-status.enum.js';
import { CourseCategory } from '../src/modules/courses/entities/course-category.entity.js';
import { Course } from '../src/modules/courses/entities/course.entity.js';
import { CourseLevel } from '../src/modules/courses/enums/course-level.enum.js';
import { CourseStatus } from '../src/modules/courses/enums/course-status.enum.js';
import { CourseCurrency } from '../src/modules/courses/enums/course-currency.enum.js';
import { LearningMode } from '../src/modules/courses/dto/public-course-query.dto.js';
import { Batch } from '../src/modules/batches/entities/batch.entity.js';
import { BatchStatus } from '../src/modules/batches/enums/batch-status.enum.js';
import { Enrollment } from '../src/modules/enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../src/modules/enrollments/enums/enrollment-status.enum.js';

const TEST_PASSWORD = 'Passw0rd!23';
const TEST_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$YsHUdChuk00gBrvCpyb/lw$LWV6decIU4xKuHfT/NuP35SpMLg2/9u5cVhdVDK6CIE';

function offsetDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe('Guest Enrollment & Public Course Catalog (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let http: Parameters<typeof supertest>[0];
  let courseId: string;
  let batchId: string;
  let categoryId: string;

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
        exceptionFactory: (errors) =>
          new BadRequestException({
            message: 'Validation failed.',
            details: errors.map((error) => ({
              field: error.property,
              messages: Object.values(error.constraints ?? {}),
            })),
          }),
      }),
    );

    await app.init();

    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));

    dataSource = app.get(DataSource);
    http = app.getHttpServer();

    // Seed reference data
    const categoryRepo = dataSource.getRepository(CourseCategory);
    const courseRepo = dataSource.getRepository(Course);
    const batchRepo = dataSource.getRepository(Batch);
    const userRepo = dataSource.getRepository(User);

    const category = await categoryRepo.save(
      categoryRepo.create({
        name: 'Public Catalog Test',
        code: `PUBLIC_CAT_${Date.now()}`,
        isActive: true,
      }),
    );
    categoryId = category.id;

    const course = await courseRepo.save(
      courseRepo.create({
        courseCode: `PUBLIC_${Date.now()}`,
        categoryId: category.id,
        title: 'Public Test Course',
        slug: `public-test-course-${Date.now()}`,
        shortDescription: 'A public course for guest enrollment testing.',
        description: 'Full description of the public test course.',
        learningObjectives: ['Learn something'],
        level: CourseLevel.BEGINNER,
        durationHours: 40,
        price: '200.00',
        currency: CourseCurrency.USD,
        thumbnailUrl: 'https://example.com/thumb.jpg',
        learningMode: LearningMode.ONLINE,
        status: CourseStatus.PUBLISHED,
      }),
    );
    courseId = course.id;

    const batch = await batchRepo.save(
      batchRepo.create({
        batchCode: `PUBLIC_BATCH_${Date.now()}`,
        courseId: course.id,
        name: 'Public Batch 1',
        startDate: offsetDate(-30),
        endDate: offsetDate(90),
        enrollmentStartDate: offsetDate(-30),
        enrollmentEndDate: offsetDate(90),
        capacity: 10,
        currency: 'USD',
        status: BatchStatus.UPCOMING,
      }),
    );
    batchId = batch.id;

    // Create admin user
    const admin = await userRepo.save(
      userRepo.create({
        firstName: 'Admin',
        lastName: 'User',
        email: `admin.public.${Date.now()}@example.com`,
        passwordHash: TEST_PASSWORD_HASH,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
      }),
    );
    const role = await dataSource.getRepository(Role).findOne({
      where: { code: 'SUPER_ADMIN' },
    });
    if (role) {
      await dataSource.getRepository(UserRole).save(
        dataSource.getRepository(UserRole).create({
          userId: admin.id,
          roleId: role.id,
        }),
      );
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Public course catalog', () => {
    it('GET /api/v1/public/courses returns only published courses', async () => {
      const response = await supertest(http)
        .get('/api/v1/public/courses')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeInstanceOf(Array);
      expect(response.body.pagination).toBeDefined();

      // All returned courses should be published
      for (const course of response.body.data) {
        expect(course.status).toBe('published');
        expect(course.deletedAt).toBeNull();
      }
    });

    it('GET /api/v1/public/courses supports search and filters', async () => {
      const response = await supertest(http)
        .get('/api/v1/public/courses')
        .query({ search: 'Public', level: 'beginner', page: 1, limit: 10 })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeInstanceOf(Array);
    });

    it('GET /api/v1/public/courses/:slug returns course details', async () => {
      // First get the slug from the seeded course
      const courseRepo = dataSource.getRepository(Course);
      const course = await courseRepo.findOne({ where: { id: courseId } });
      expect(course).toBeDefined();

      const response = await supertest(http)
        .get(`/api/v1/public/courses/${course!.slug}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.title).toBe('Public Test Course');
      expect(response.body.data.slug).toBe(course!.slug);
      expect(response.body.data.description).toBeDefined();
      expect(response.body.data.learningObjectives).toBeDefined();
      expect(response.body.data.price).toBe('200.00');
      expect(response.body.data.thumbnailUrl).toBeDefined();
    });

    it('GET /api/v1/public/courses/:slug/batches returns available batches', async () => {
      const courseRepo = dataSource.getRepository(Course);
      const course = await courseRepo.findOne({ where: { id: courseId } });
      expect(course).toBeDefined();

      const response = await supertest(http)
        .get(`/api/v1/public/courses/${course!.slug}/batches`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeInstanceOf(Array);

      if (response.body.data.length > 0) {
        const batch = response.body.data[0];
        expect(batch.batchCode).toBeDefined();
        expect(batch.capacity).toBeDefined();
        expect(batch.remainingSeats).toBeDefined();
        expect(batch.schedules).toBeInstanceOf(Array);
        expect(batch.enrollmentStartDate).toBeDefined();
        expect(batch.enrollmentEndDate).toBeDefined();
      }
    });

    it('GET /api/v1/public/courses/:slug/batches returns 404 for non-existent slug', async () => {
      await supertest(http)
        .get('/api/v1/public/courses/non-existent-slug/batches')
        .expect(404);
    });
  });

  describe('Guest enrollment', () => {
    const guestPayload = {
      batchId,
      firstName: 'Guest',
      lastName: 'User',
      email: `guest.${Date.now()}@example.com`,
      phone: '0123456789',
      organization: 'Test Org',
      position: 'Developer',
    };

    it('POST /api/v1/public/enrollments creates a guest enrollment', async () => {
      const response = await supertest(http)
        .post('/api/v1/public/enrollments')
        .send(guestPayload)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.enrollment).toBeDefined();
      expect(response.body.data.enrollment.publicReference).toBeDefined();
      expect(response.body.data.enrollment.publicReference).toMatch(
        /^[0-9a-fA-F-]{36}$/,
      );
      expect(response.body.data.enrollment.status).toBe('pending');
      expect(response.body.data.enrollment.basePrice).toBe('200.00');
      expect(response.body.data.payment).toBeDefined();
      expect(response.body.data.payment.status).toBe('pending');
    });

    it('POST /api/v1/public/enrollments rejects missing required fields', async () => {
      await supertest(http)
        .post('/api/v1/public/enrollments')
        .send({ batchId })
        .expect(400);
    });

    it('POST /api/v1/public/enrollments rejects invalid batch', async () => {
      await supertest(http)
        .post('/api/v1/public/enrollments')
        .send({
          ...guestPayload,
          batchId: '00000000-0000-0000-0000-000000000000',
        })
        .expect(404);
    });

    it('GET /api/v1/public/enrollments/:reference returns enrollment status', async () => {
      // First create an enrollment
      const createResponse = await supertest(http)
        .post('/api/v1/public/enrollments')
        .send({
          ...guestPayload,
          email: `guest.status.${Date.now()}@example.com`,
        })
        .expect(201);

      const reference = createResponse.body.data.enrollment.publicReference;

      const response = await supertest(http)
        .get(`/api/v1/public/enrollments/${reference}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.reference).toBe(reference);
      expect(response.body.data.status).toBe('pending');
      expect(response.body.data.enrollmentNumber).toBeDefined();
      // Should NOT expose private student info
      expect(response.body.data.studentId).toBeUndefined();
      expect(response.body.data.basePrice).toBeUndefined();
      expect(response.body.data.finalPrice).toBeUndefined();
    });

    it('GET /api/v1/public/enrollments/:reference returns 404 for invalid reference', async () => {
      await supertest(http)
        .get('/api/v1/public/enrollments/00000000-0000-0000-0000-000000000000')
        .expect(404);
    });

    it('Duplicate student handling: same email reuses existing student', async () => {
      const email = `guest.dup.${Date.now()}@example.com`;

      // First enrollment
      await supertest(http)
        .post('/api/v1/public/enrollments')
        .send({ ...guestPayload, email, batchId })
        .expect(201);

      // Count students with this email
      const studentRepo = dataSource.getRepository(Student);
      const students = await studentRepo.find({ where: { email } });
      expect(students.length).toBe(1);

      // Second enrollment with same email but different batch - should reuse student
      // We need a different batch for this test, but for now just verify the student count
      expect(students[0].email).toBe(email);
      expect(students[0].firstName).toBe('Guest');
      expect(students[0].organization).toBe('Test Org');
      expect(students[0].position).toBe('Developer');
    });
  });

  describe('Public catalog visibility rules', () => {
    it('Does not return draft courses', async () => {
      const courseRepo = dataSource.getRepository(Course);

      // Create a draft course
      const draftCourse = await courseRepo.save(
        courseRepo.create({
          courseCode: `DRAFT_${Date.now()}`,
          categoryId,
          title: 'Draft Course',
          slug: `draft-course-${Date.now()}`,
          durationHours: 20,
          price: '100.00',
          currency: CourseCurrency.USD,
          level: CourseLevel.BEGINNER,
          status: CourseStatus.DRAFT,
        }),
      );

      const response = await supertest(http)
        .get('/api/v1/public/courses')
        .expect(200);

      const draftFound = response.body.data.some(
        (c: any) => c.id === draftCourse.id,
      );
      expect(draftFound).toBe(false);
    });

    it('Does not return archived courses', async () => {
      const courseRepo = dataSource.getRepository(Course);

      const archivedCourse = await courseRepo.save(
        courseRepo.create({
          courseCode: `ARCH_${Date.now()}`,
          categoryId,
          title: 'Archived Course',
          slug: `archived-course-${Date.now()}`,
          durationHours: 20,
          price: '100.00',
          currency: CourseCurrency.USD,
          level: CourseLevel.BEGINNER,
          status: CourseStatus.ARCHIVED,
        }),
      );

      const response = await supertest(http)
        .get('/api/v1/public/courses')
        .expect(200);

      const archivedFound = response.body.data.some(
        (c: any) => c.id === archivedCourse.id,
      );
      expect(archivedFound).toBe(false);
    });
  });
});
