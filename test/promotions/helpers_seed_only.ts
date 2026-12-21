import supertest from 'supertest';
import { DataSource } from 'typeorm';

import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import { App } from 'supertest/types.js';

import { AppModule } from '../../src/app.module.js';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor.js';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter.js';

import { User, UserStatus } from '../../src/modules/users/entities/user.entity.js';
import { UserRole } from '../../src/modules/roles/entities/user-role.entity.js';
import { Role } from '../../src/modules/roles/entities/role.entity.js';
import { Student } from '../../src/modules/students/entities/student.entity.js';
import { StudentStatus } from '../../src/modules/students/enums/student-status.enum.js';
import { StudentGender } from '../../src/modules/students/enums/student-gender.enum.js';
import { CourseCategory } from '../../src/modules/courses/entities/course-category.entity.js';
import { Course } from '../../src/modules/courses/entities/course.entity.js';
import { CourseLevel } from '../../src/modules/courses/enums/course-level.enum.js';
import { CourseStatus } from '../../src/modules/courses/enums/course-status.enum.js';
import { CourseCurrency } from '../../src/modules/courses/enums/course-currency.enum.js';
import { Batch } from '../../src/modules/batches/entities/batch.entity.js';
import { BatchStatus } from '../../src/modules/batches/enums/batch-status.enum.js';
import { MembershipBenefit } from '../../src/modules/memberships/entities/membership-benefit.entity.js';
import { MembershipPlan } from '../../src/modules/memberships/entities/membership-plan.entity.js';
import { MembershipPlanBenefit } from '../../src/modules/memberships/entities/membership-plan-benefit.entity.js';
import { StudentMembership } from '../../src/modules/memberships/entities/student-membership.entity.js';
import { MembershipStatus } from '../../src/modules/memberships/enums/membership-status.enum.js';
import { MembershipDuration } from '../../src/modules/memberships/enums/membership-duration.enum.js';
import {
  COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE,
} from '../../src/modules/promotions/services/discount-calculation.service.js';

// NOTE: argon2 is deliberately NOT imported here. Importing the native argon2
// module directly from a test file breaks Vitest's module runner (collection
// error). Instead we embed a precomputed argon2id hash of TEST_PASSWORD and let
// the running application verify it with its own argon2 instance.
export const TEST_PASSWORD = 'Passw0rd!23';
const TEST_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$YsHUdChuk00gBrvCpyb/lw$LWV6decIU4xKuHfT/NuP35SpMLg2/9u5cVhdVDK6CIE';

export interface BaseData {
  categoryId: string;
  courseId: string;
  batchId: string;
  admin: { userId: string; email: string; password: string };
}

export interface E2eContext {
  http: Parameters<typeof supertest>[0];
  dataSource: DataSource;
  close: () => Promise<void>;
}

function offsetDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Boots the full application with the same global configuration as `main.ts`
 * (API prefix, validation pipe, response interceptor, exception filter and raw
 * body) so the e2e suite exercises the real HTTP surface.
 */
export async function createE2eContext(): Promise<E2eContext> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication({ rawBody: true });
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

  const dataSource = app.get(DataSource);
  const http = app.getHttpServer();

  return {
    http,
    dataSource,
    close: async () => {
      await app.close();
    },
  };
}

/**
 * Seeds the reference data every promotion test needs: a category, a course
 * priced at 200.00 USD, an upcoming batch with an open enrollment window, and
 * a SUPER_ADMIN account (which holds every permission via the `*` pattern).
 *
 * All unique codes are suffixed with a per-call tag so the same database can
 * be reused across test runs without unique-constraint collisions.
 */
export async function seedBaseData(dataSource: DataSource): Promise<BaseData> {
  const tag = String(Date.now());
  const categoryRepo = dataSource.getRepository(CourseCategory);
  const courseRepo = dataSource.getRepository(Course);
  const batchRepo = dataSource.getRepository(Batch);
  const userRepo = dataSource.getRepository(User);

  const category = await categoryRepo.save(
    categoryRepo.create({
      name: `Programming ${tag}`,
      code: `E2E_PROG_${tag}`,
      isActive: true,
    }),
  );

  const course = await courseRepo.save(
    courseRepo.create({
      courseCode: `E2E_COURSE_${tag}`,
      categoryId: category.id,
      title: `E2E Web Development ${tag}`,
      slug: `e2e-web-development-${tag}`,
      durationHours: 40,
      price: '200.00',
      currency: CourseCurrency.USD,
      level: CourseLevel.BEGINNER,
      status: CourseStatus.PUBLISHED,
    }),
  );

  const batch = await batchRepo.save(
    batchRepo.create({
      batchCode: `E2E_BATCH_${tag}`,
      courseId: course.id,
      name: `E2E Batch 1 ${tag}`,
      startDate: offsetDate(-30),
      endDate: offsetDate(90),
      enrollmentStartDate: offsetDate(-30),
      enrollmentEndDate: offsetDate(90),
      capacity: 50,
      currency: 'USD',
      status: BatchStatus.UPCOMING,
    }),
  );

  const adminPassword = TEST_PASSWORD;
  const admin = await userRepo.save(
    userRepo.create({
      firstName: 'E2E',
      lastName: 'Admin',
      email: `e2e.admin.${tag}@example.com`,
      passwordHash: TEST_PASSWORD_HASH,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
    }),
  );
  await grantRole(dataSource, admin.id, 'SUPER_ADMIN');

  return {
    categoryId: category.id,
    courseId: course.id,
    batchId: batch.id,
    admin: {
      userId: admin.id,
      email: admin.email,
      password: adminPassword,
    },
  };
}

export interface TestStudent {
  userId: string;
  studentId: string;
  email: string;
  password: string;
}

let studentCounter = 0;

/**
 * Creates a verified, active user linked to a Student profile so the student
 * can be enrolled. Each call gets a unique email/code to avoid collisions when
 * several tests share the database.
 */
export async function createStudent(
  dataSource: DataSource,
  label: string,
): Promise<TestStudent> {
  studentCounter += 1;
  const suffix = `${label}_${Date.now()}_${studentCounter}`;
  const email = `e2e.student.${suffix}@example.com`;
  const password = TEST_PASSWORD;

  const userRepo = dataSource.getRepository(User);
  const studentRepo = dataSource.getRepository(Student);

  const user = await userRepo.save(
    userRepo.create({
      firstName: 'E2E',
      lastName: 'Student',
      email,
      passwordHash: TEST_PASSWORD_HASH,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
    }),
  );

  const student = await studentRepo.save(
    studentRepo.create({
      studentCode: `E2E_STU_${suffix}`.slice(0, 30),
      userId: user.id,
      firstName: 'E2E',
      lastName: 'Student',
      gender: StudentGender.OTHER,
      status: StudentStatus.ACTIVE,
      email,
    }),
  );

  await grantRole(dataSource, user.id, 'STUDENT');

  return { userId: user.id, studentId: student.id, email, password };
}

/**
 * Creates an active membership for the student whose plan includes the
 * course-enrollment discount benefit, so the 10% membership benefit is
 * eligible. The membership is valid for a wide window around "now".
 */
export async function createQualifyingMembership(
  dataSource: DataSource,
  studentId: string,
): Promise<void> {
  const benefitRepo = dataSource.getRepository(MembershipBenefit);
  const planRepo = dataSource.getRepository(MembershipPlan);
  const planBenefitRepo = dataSource.getRepository(MembershipPlanBenefit);
  const membershipRepo = dataSource.getRepository(StudentMembership);

  let benefit = await benefitRepo.findOne({
    where: { code: COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE },
  });
  if (!benefit) {
    benefit = await benefitRepo.save(
      benefitRepo.create({
        code: COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE,
        name: 'Course enrollment discount',
        isActive: true,
      }),
    );
  }

  let plan = await planRepo.findOne({ where: { code: 'E2E_MEMBERSHIP' } });
  if (!plan) {
    plan = await planRepo.save(
      planRepo.create({
        code: 'E2E_MEMBERSHIP',
        name: 'E2E Membership',
        durationType: MembershipDuration.YEARLY,
        price: '0.00',
        currency: 'USD',
        isActive: true,
        isPublic: true,
      }),
    );
    await planBenefitRepo.save(
      planBenefitRepo.create({ planId: plan.id, benefitId: benefit.id }),
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  await membershipRepo.save(
    membershipRepo.create({
      membershipNumber: `E2E_MEM_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      studentId,
      planId: plan.id,
      status: MembershipStatus.ACTIVE,
      planName: plan.name,
      durationType: MembershipDuration.YEARLY,
      durationDays: 365,
      price: '0.00',
      currency: 'USD',
      startDate: today,
      endDate: end,
      activatedAt: new Date(),
    }),
  );
}

export async function grantRole(
  dataSource: DataSource,
  userId: string,
  roleCode: string,
): Promise<void> {
  const role = await dataSource.getRepository(Role).findOne({
    where: { code: roleCode },
  });

  if (!role) {
    throw new Error(`Role not found: ${roleCode}. Did you run the seeds?`);
  }

  await dataSource.getRepository(UserRole).save(
    dataSource.getRepository(UserRole).create({
      userId,
      roleId: role.id,
    }),
  );
}

export function isoInFuture(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function isoInPast(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export interface PromotionInput {
  name: string;
  code?: string;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'EARLY_BIRD' | 'GROUP' | 'BOGO';
  discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'BOGO' | 'NONE';
  discountValue?: number;
  currency?: string;
  priority?: number;
  usageLimit?: number;
  usageLimitPerUser?: number;
  startAt?: string;
  endAt?: string;
  eligibility?: { courseIds?: string[]; categoryIds?: string[]; batchIds?: string[] };
}

export async function createPromotion(
  http: Parameters<typeof supertest>[0],
  token: string,
  input: PromotionInput,
): Promise<string> {
  const body = {
    currency: 'USD',
    startAt: isoInPast(1),
    endAt: isoInFuture(365),
    ...input,
    eligibility: input.eligibility,
  };

  const response = await authed(http, token)
    .post('/api/v1/promotions')
    .send(body)
    .expect(201);

  const created = (response.body as { data: { id: string } }).data;
  return created.id;
}

export async function activatePromotion(
  http: Parameters<typeof supertest>[0],
  token: string,
  promotionId: string,
): Promise<void> {
  await authed(http, token)
    .post(`/api/v1/promotions/${promotionId}/activate`)
    .expect(200);
}

export interface CreatedEnrollment {
  enrollmentId: string;
  paymentId: string;
  enrollment: unknown;
  payment: unknown;
}

/**
 * Creates an enrollment (which reserves promotion usage and creates a pending
 * manual payment) and returns the enrollment + payment ids.
 */
export async function createEnrollment(
  http: Parameters<typeof supertest>[0],
  token: string,
  input: { studentId: string; batchId: string; promoCode?: string; groupParticipantCount?: number },
): Promise<CreatedEnrollment> {
  const response = await authed(http, token)
    .post('/api/v1/enrollments')
    .send(input)
    .expect(201);

  const data = (response.body as { data: { enrollment: any; payment: any } }).data;
  return {
    enrollmentId: data.enrollment.id,
    paymentId: data.payment?.id ?? null,
    enrollment: data.enrollment,
    payment: data.payment,
  };
}

/**
 * Verifies a pending payment as an administrator, which confirms the enrollment
 * and applies the reserved promotion usage.
 */
export async function verifyPayment(
  http: Parameters<typeof supertest>[0],
  token: string,
  paymentId: string,
): Promise<void> {
  await authed(http, token)
    .patch(`/api/v1/payments/${paymentId}/verify`)
    .send({ reason: 'e2e test verification' })
    .expect(200);
}

export async function cancelEnrollment(
  http: Parameters<typeof supertest>[0],
  token: string,
  enrollmentId: string,
): Promise<void> {
  await authed(http, token)
    .patch(`/api/v1/enrollments/${enrollmentId}/status`)
    .send({ status: 'cancelled', reason: 'e2e test cancellation' })
    .expect(200);
}

export async function login(
  http: Parameters<typeof supertest>[0],
  email: string,
  password: string,
): Promise<string> {
  const response = await supertest(http)
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);

  const body = response.body as {
    accessToken?: string;
    tokens?: { accessToken?: string };
  };
  const token = body.accessToken ?? body.tokens?.accessToken;

  if (!token) {
    throw new Error(
      `Login did not return an access token for ${email}. Body: ${JSON.stringify(body)}`,
    );
  }

  return token;
}

export function authed(
  http: Parameters<typeof supertest>[0],
  token: string,
) {
  return supertest(http).set('Authorization', `Bearer ${token}`);
}
