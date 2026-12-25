import type { EntityManager } from 'typeorm';

import { CourseCategory } from '../../modules/courses/entities/course-category.entity.js';
import { Course } from '../../modules/courses/entities/course.entity.js';
import { CourseLevel } from '../../modules/courses/enums/course-level.enum.js';
import { CourseStatus } from '../../modules/courses/enums/course-status.enum.js';
import { CourseCurrency } from '../../modules/courses/enums/course-currency.enum.js';
import { Batch } from '../../modules/batches/entities/batch.entity.js';
import { BatchStatus } from '../../modules/batches/enums/batch-status.enum.js';
import { Student } from '../../modules/students/entities/student.entity.js';
import { Enrollment } from '../../modules/enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../modules/enrollments/enums/enrollment-status.enum.js';
import { EnrollmentSource } from '../../modules/enrollments/enums/enrollment-source.enum.js';
import { Invoice } from '../../modules/invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../../modules/invoices/enums/invoice-status.enum.js';
import { Permission } from '../../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../../modules/permissions/entities/role-permission.entity.js';
import { DataScope } from '../../modules/permissions/enums/data-scope.enum.js';
import { Role } from '../../modules/roles/entities/role.entity.js';
import { seedCourseBatchEnrollmentInvoice } from './course-batch-enrollment-invoice.seed.js';
import { seedPermissions } from './permissions.seed.js';
import { seedRolePermissionScopes } from './role-permission-scopes.seed.js';
import { seedRolePermissions } from './role-permissions.seed.js';
import { seedRoles } from './roles.seed.js';

type Row = { id: string };

function createRepository<T extends Row>(rows: T[], idPrefix: string) {
  return {
    find: vi.fn(async () => rows),
    findOne: vi.fn(
      async ({ where }: { where: Record<string, unknown> }) =>
        rows.find((row) =>
          Object.entries(where).every(
            ([key, value]) =>
              (row as Record<string, unknown>)[key] === value,
          ),
        ) ?? null,
    ),
    create: vi.fn(
      (input: Omit<T, 'id'>) =>
        ({
          id: `${idPrefix}-${rows.length + 1}`,
          ...input,
        }) as T,
    ),
    save: vi.fn(async (entity: T | T[]) => {
      const items = Array.isArray(entity) ? entity : [entity];
      rows.push(...items);
      return entity;
    }),
  };
}

function createManager(
  repositories: Map<unknown, unknown>,
): EntityManager {
  return {
    getRepository: vi.fn((target: unknown) => {
      const repository = repositories.get(target);

      if (!repository) {
        throw new Error('Repository not mocked');
      }

      return repository;
    }),
  } as unknown as EntityManager;
}

describe('database seeds', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates the six system roles once', async () => {
    const rows: Role[] = [];
    const repository = createRepository(rows, 'role');
    const manager = createManager(new Map([[Role, repository]]));

    await seedRoles(manager);
    await seedRoles(manager);

    expect(repository.save).toHaveBeenCalledTimes(6);
    expect(rows.map((role) => role.code).sort()).toEqual([
      'ACADEMIC_MANAGER',
      'ACCOUNTANT',
      'ADMIN',
      'STUDENT',
      'SUPER_ADMIN',
      'TRAINER',
    ]);
    expect(rows.every((role) => role.isSystem)).toBe(true);
    expect(rows.every((role) => role.isActive)).toBe(true);
  });

  it('creates each permission once with a readable name', async () => {
    const rows: Permission[] = [];
    const repository = createRepository(rows, 'permission');
    const manager = createManager(new Map([[Permission, repository]]));

    await seedPermissions(manager);
    await seedPermissions(manager);

    expect(repository.save).toHaveBeenCalledTimes(241);
    expect(rows).toHaveLength(241);
    expect(new Set(rows.map((permission) => permission.code)).size).toBe(
      241,
    );

    const createStudent = rows.find(
      (permission) => permission.code === 'students.create',
    );

    expect(createStudent).toMatchObject({
      name: 'Students Create',
      module: 'students',
      description: 'Allows create access to students',
    });

    const readAuditLogs = rows.find(
      (permission) => permission.code === 'audit_logs.read',
    );

    expect(readAuditLogs).toMatchObject({
      name: 'Read Audit Logs',
      module: 'audit_logs',
      description: 'View system audit history',
    });

    expect(
      rows.find(
        (permission) => permission.code === 'promotions.usage.read',
      ),
    ).toMatchObject({
      name: 'View Promotion Usage',
      module: 'promotions',
    });

    expect(
      rows.find(
        (permission) => permission.code === 'promotions.reports.read',
      ),
    ).toMatchObject({
      name: 'View Promotion Reports',
      module: 'promotions',
    });

    expect(
      rows.find(
        (permission) => permission.code === 'promotions.usage.export',
      ),
    ).toMatchObject({
      name: 'Export Promotion Usage',
      module: 'promotions',
    });
  });

  it('assigns permissions by role policy without duplicates', async () => {
    const roleRows = [
      { id: 'role-super-admin', code: 'SUPER_ADMIN' },
      { id: 'role-admin', code: 'ADMIN' },
      { id: 'role-academic-manager', code: 'ACADEMIC_MANAGER' },
      { id: 'role-trainer', code: 'TRAINER' },
      { id: 'role-accountant', code: 'ACCOUNTANT' },
      { id: 'role-student', code: 'STUDENT' },
    ] as Role[];
    const permissionRows: Permission[] = [];
    const rolePermissionRows: RolePermission[] = [];

    const roleRepository = createRepository(roleRows, 'role');
    const permissionRepository = createRepository(
      permissionRows,
      'permission',
    );
    const rolePermissionRepository = createRepository(
      rolePermissionRows,
      'assignment',
    );

    const manager = createManager(
      new Map<unknown, unknown>([
        [Role, roleRepository],
        [Permission, permissionRepository],
        [RolePermission, rolePermissionRepository],
      ]),
    );

    await seedPermissions(manager);
    await seedRolePermissions(manager);
    await seedRolePermissions(manager);

    expect(rolePermissionRepository.save).toHaveBeenCalledTimes(1);
    expect(rolePermissionRows).toHaveLength(647);

    const codesFor = (roleCode: string): string[] => {
      const role = roleRows.find((item) => item.code === roleCode);
      const permissionCodes = rolePermissionRows
        .filter((assignment) => assignment.roleId === role?.id)
        .map(
          (assignment) =>
            permissionRows.find(
              (permission) =>
                permission.id === assignment.permissionId,
            )?.code,
        )
        .filter((code): code is string => code !== undefined);

      return permissionCodes.sort((a, b) => a.localeCompare(b));
    };

    expect(codesFor('SUPER_ADMIN')).toHaveLength(241);
    expect(codesFor('SUPER_ADMIN')).toContain('audit_logs.read');
    expect(codesFor('SUPER_ADMIN')).toContain('enrollments.change_status');
    expect(codesFor('SUPER_ADMIN')).toContain('invoices.void');
    expect(codesFor('SUPER_ADMIN')).toContain('receipts.read');
    expect(codesFor('SUPER_ADMIN')).toContain('memberships.purchase');
    expect(codesFor('SUPER_ADMIN')).toContain('subscriptions.retry_payment');
    expect(codesFor('SUPER_ADMIN')).toContain('subscription_plans.update');
    expect(codesFor('SUPER_ADMIN')).toContain('promotions.usage.read');
    expect(codesFor('SUPER_ADMIN')).toContain('promotions.reports.read');
    expect(codesFor('SUPER_ADMIN')).toContain('promotions.usage.export');
    expect(codesFor('SUPER_ADMIN')).toContain('promotions.create');
    expect(codesFor('SUPER_ADMIN')).toContain('promotions.activate');
    expect(codesFor('ADMIN')).toHaveLength(169);
    expect(codesFor('ADMIN')).toContain('subscription_plans.create');
    expect(codesFor('ADMIN')).toContain('subscriptions.manage');
    expect(codesFor('ADMIN')).toContain('audit_logs.read');
    expect(codesFor('ADMIN')).toContain('courses.publish');
    expect(codesFor('ADMIN')).toContain('course_categories.update');
    expect(codesFor('ADMIN')).toContain('batches.change_status');
    expect(codesFor('ADMIN')).toContain('batches.assign_trainers');
    expect(codesFor('ADMIN')).toContain('batches.manage_schedules');
    expect(codesFor('ADMIN')).toContain('enrollments.change_status');
    expect(codesFor('ADMIN')).toContain('invoices.void');
    expect(codesFor('ADMIN')).toContain('receipts.read');
    expect(codesFor('ADMIN')).toContain('membership_plans.create');
    expect(codesFor('ADMIN')).toContain('memberships.renew');
    expect(codesFor('ADMIN')).toContain('promotions.create');
    expect(codesFor('ADMIN')).toContain('promotions.read');
    expect(codesFor('ADMIN')).toContain('promotions.usage.read');
    expect(codesFor('ADMIN')).toContain('promotions.reports.read');
    expect(codesFor('ADMIN')).toContain('promotions.usage.export');
    expect(codesFor('ADMIN')).toContain('promotions.update');
    expect(codesFor('ADMIN')).toContain('promotions.activate');
    expect(codesFor('ADMIN')).toContain('promotions.disable');
    expect(codesFor('ADMIN')).not.toContain('roles.read');
    expect(codesFor('ADMIN')).not.toContain('permissions.read');
    expect(codesFor('ACADEMIC_MANAGER')).toHaveLength(117);
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain('audit_logs.read');
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain('students.delete');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('trainers.create');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('trainers.update');
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain('trainers.delete');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('courses.publish');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('courses.archive');
    expect(codesFor('ACADEMIC_MANAGER')).toContain(
      'course_categories.create',
    );
    expect(codesFor('ACADEMIC_MANAGER')).toContain('batches.change_status');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('batches.assign_trainers');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('batches.manage_schedules');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('enrollments.change_status');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('invoices.create');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('invoices.read');
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain('invoices.void');
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain('receipts.read');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('subscription_plans.create');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('subscriptions.read');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('subscriptions.create');
    expect(codesFor('ACADEMIC_MANAGER')).toContain('subscriptions.cancel');
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain(
      'subscriptions.retry_payment',
    );
    expect(codesFor('ACADEMIC_MANAGER')).not.toContain(
      'subscriptions.manage',
    );
    expect(codesFor('TRAINER')).toHaveLength(56);
    expect(codesFor('TRAINER')).toContain('trainers.read');
    expect(codesFor('TRAINER')).toContain('trainers.update');
    expect(codesFor('TRAINER')).not.toContain('trainers.delete');
    expect(codesFor('TRAINER')).not.toContain('audit_logs.read');
    expect(codesFor('TRAINER')).not.toContain('enrollments.change_status');
    expect(codesFor('TRAINER')).toContain('courses.read');
    expect(codesFor('TRAINER')).not.toContain('courses.create');
    expect(codesFor('TRAINER')).toContain('course_categories.read');
    expect(codesFor('TRAINER')).not.toContain('course_categories.create');
    expect(codesFor('TRAINER')).toContain('batches.read');
    expect(codesFor('TRAINER')).not.toContain('batches.create');
    expect(codesFor('TRAINER')).not.toContain('invoices.read');
    expect(codesFor('TRAINER')).not.toContain('receipts.read');
    expect(codesFor('TRAINER')).not.toContain('subscriptions.read');
    expect(codesFor('TRAINER')).not.toContain('subscription_plans.read');
    expect(codesFor('TRAINER')).not.toContain('promotions.usage.read');
    expect(codesFor('TRAINER')).not.toContain('promotions.reports.read');
    expect(codesFor('TRAINER')).not.toContain('promotions.usage.export');
    expect(codesFor('ACCOUNTANT')).toHaveLength(28);
    expect(codesFor('ACCOUNTANT')).toContain('promotions.usage.read');
    expect(codesFor('ACCOUNTANT')).toContain('promotions.reports.read');
    expect(codesFor('ACCOUNTANT')).not.toContain('promotions.usage.export');
    expect(codesFor('ACCOUNTANT')).toContain('trainers.read');
    expect(codesFor('ACCOUNTANT')).toContain('courses.read');
    expect(codesFor('ACCOUNTANT')).toContain('course_categories.read');
    expect(codesFor('ACCOUNTANT')).toContain('batches.read');
    expect(codesFor('ACCOUNTANT')).not.toContain('audit_logs.read');
    expect(codesFor('ACCOUNTANT')).not.toContain('enrollments.change_status');
    expect(codesFor('ACCOUNTANT')).toContain('invoices.void');
    expect(codesFor('ACCOUNTANT')).toContain('receipts.read');
    expect(codesFor('ACCOUNTANT')).toContain('subscription_plans.read');
    expect(codesFor('ACCOUNTANT')).not.toContain(
      'subscription_plans.create',
    );
    expect(codesFor('ACCOUNTANT')).toContain('subscriptions.read');
    expect(codesFor('ACCOUNTANT')).toContain('subscriptions.retry_payment');
    expect(codesFor('ACCOUNTANT')).not.toContain('subscriptions.create');
    expect(codesFor('ACCOUNTANT')).not.toContain('subscriptions.cancel');
    expect(codesFor('STUDENT')).toHaveLength(36);
    expect(codesFor('STUDENT')).toContain('memberships.purchase');
    expect(codesFor('STUDENT')).toContain('memberships.cancel');
    expect(codesFor('STUDENT')).toContain('memberships.renew');
    expect(codesFor('STUDENT')).not.toContain('membership_plans.read');
    expect(codesFor('STUDENT')).toContain('subscriptions.create');
    expect(codesFor('STUDENT')).toContain('subscriptions.read');
    expect(codesFor('STUDENT')).toContain('subscriptions.cancel');
    expect(codesFor('STUDENT')).not.toContain('subscriptions.retry_payment');
    expect(codesFor('STUDENT')).not.toContain('subscriptions.manage');
    expect(codesFor('STUDENT')).not.toContain('subscription_plans.read');
    expect(codesFor('STUDENT')).toContain('students.read');
    expect(codesFor('STUDENT')).toContain('courses.read');
    expect(codesFor('STUDENT')).toContain('course_categories.read');
    expect(codesFor('STUDENT')).toContain('batches.read');
    expect(codesFor('STUDENT')).not.toContain('audit_logs.read');
    expect(codesFor('STUDENT')).not.toContain('enrollments.change_status');
    expect(codesFor('STUDENT')).toContain('receipts.read');
    expect(codesFor('STUDENT')).not.toContain('invoices.void');
    expect(codesFor('STUDENT')).not.toContain('promotions.usage.read');
    expect(codesFor('STUDENT')).not.toContain('promotions.reports.read');
    expect(codesFor('STUDENT')).not.toContain('promotions.usage.export');
  });

  it('assigns the configured data scope to existing role permissions', async () => {
    const assignments = [
      {
        id: 'assignment-1',
        role: { code: 'SUPER_ADMIN' },
        permission: { code: 'users.read' },
        dataScope: DataScope.OWN,
      },
      {
        id: 'assignment-2',
        role: { code: 'ACADEMIC_MANAGER' },
        permission: { code: 'payments.read' },
        dataScope: DataScope.OWN,
      },
      {
        id: 'assignment-3',
        role: { code: 'TRAINER' },
        permission: { code: 'students.read' },
        dataScope: DataScope.OWN,
      },
      {
        id: 'assignment-4',
        role: { code: 'TRAINER' },
        permission: { code: 'payments.read' },
        dataScope: DataScope.OWN,
      },
      {
        id: 'assignment-5',
        role: { code: 'ACCOUNTANT' },
        permission: { code: 'students.read' },
        dataScope: DataScope.OWN,
      },
      {
        id: 'assignment-6',
        role: { code: 'STUDENT' },
        permission: { code: 'payments.read' },
        dataScope: DataScope.ALL,
      },
    ] as unknown as RolePermission[];

    const rolePermissionRepository = {
      find: vi.fn(async () => assignments),
      save: vi.fn(async (assignment: RolePermission) => assignment),
      create: vi.fn(),
    };
    const manager = {
      getRepository: vi.fn(() => rolePermissionRepository),
    } as unknown as EntityManager;

    await seedRolePermissionScopes(manager);

    expect(rolePermissionRepository.find).toHaveBeenCalledWith({
      relations: {
        role: true,
        permission: true,
      },
    });
    expect(assignments[0].dataScope).toBe(DataScope.ALL);
    expect(assignments[1].dataScope).toBe(DataScope.OWN);
    expect(assignments[2].dataScope).toBe(DataScope.ASSIGNED);
    expect(assignments[3].dataScope).toBe(DataScope.OWN);
    expect(assignments[4].dataScope).toBe(DataScope.ALL);
    expect(assignments[5].dataScope).toBe(DataScope.OWN);
  });

  it('does not create role permission assignments when seeding scopes', async () => {
    const rolePermissionRepository = createRepository(
      [] as RolePermission[],
      'assignment',
    );
    const manager = createManager(
      new Map<unknown, unknown>([
        [RolePermission, rolePermissionRepository],
      ]),
    );

    await seedRolePermissionScopes(manager);

    expect(rolePermissionRepository.create).not.toHaveBeenCalled();
    expect(rolePermissionRepository.save).not.toHaveBeenCalled();
  });

  it('creates the course → batch → enrollment → invoice chain at 1.00 USD', async () => {
    const categoryRows: CourseCategory[] = [];
    const courseRows: Course[] = [];
    const batchRows: Batch[] = [];
    const studentRows: Student[] = [];
    const enrollmentRows: Enrollment[] = [];
    const invoiceRows: Invoice[] = [];

    const manager = createManager(
      new Map<unknown, unknown>([
        [CourseCategory, createRepository(categoryRows, 'category')],
        [Course, createRepository(courseRows, 'course')],
        [Batch, createRepository(batchRows, 'batch')],
        [Student, createRepository(studentRows, 'student')],
        [Enrollment, createRepository(enrollmentRows, 'enrollment')],
        [Invoice, createRepository(invoiceRows, 'invoice')],
      ]),
    );

    await seedCourseBatchEnrollmentInvoice(manager);
    await seedCourseBatchEnrollmentInvoice(manager); // idempotent: no duplicates

    expect(categoryRows).toHaveLength(1);
    expect(courseRows).toHaveLength(1);
    expect(batchRows).toHaveLength(1);
    expect(studentRows).toHaveLength(1);
    expect(enrollmentRows).toHaveLength(1);
    expect(invoiceRows).toHaveLength(1);

    const course = courseRows[0];
    expect(course.price).toBe('1.00');
    expect(course.currency).toBe(CourseCurrency.USD);
    expect(course.status).toBe(CourseStatus.PUBLISHED);

    const batch = batchRows[0];
    expect(batch.courseId).toBe(course.id);
    expect(batch.price).toBe('1.00');
    expect(batch.currency).toBe('USD');

    const student = studentRows[0];
    expect(student.studentCode).toBe('USD_1_STUDENT_01');

    const enrollment = enrollmentRows[0];
    expect(enrollment.studentId).toBe(student.id);
    expect(enrollment.batchId).toBe(batch.id);
    expect(enrollment.basePrice).toBe('1.00');
    expect(enrollment.finalPrice).toBe('1.00');
    expect(enrollment.currency).toBe('USD');
    expect(enrollment.status).toBe(EnrollmentStatus.CONFIRMED);

    const invoice = invoiceRows[0];
    expect(invoice.enrollmentId).toBe(enrollment.id);
    expect(invoice.studentId).toBe(student.id);
    expect(invoice.subtotal).toBe('1.00');
    expect(invoice.totalAmount).toBe('1.00');
    expect(invoice.currency).toBe('USD');
    expect(invoice.status).toBe(InvoiceStatus.ISSUED);
    expect(invoice.billingPurpose).toBe('enrollment_fee');
  });
});
