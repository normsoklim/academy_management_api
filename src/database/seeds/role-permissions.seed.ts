import type { EntityManager } from 'typeorm';

import { Permission } from '../../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../../modules/permissions/entities/role-permission.entity.js';
import { Role } from '../../modules/roles/entities/role.entity.js';

const rolePermissionMap: Record<string, string[]> = {
  SUPER_ADMIN: ['*'],

  ADMIN: [
    'dashboard.*',
    'users.*',
    'students.*',
    'trainers.*',
    'courses.*',
    'course_categories.*',
    'batches.*',
    'schedules.*',
    'attendance.*',
    'attendance.reports.read',
    'enrollments.*',
    'promotions.*',
    'membership_plans.*',
    'memberships.*',
    'subscription_plans.*',
    'subscriptions.*',
    'payments.*',
    'refunds.*',
    'payments.reports.read',
    'invoices.*',
    'receipts.*',
    'reports.*',
    'events.*',
    'notifications.*',
    'learning.*',
    'lms.*',
    'certificates.*',
    'settings.*',
    'audit_logs.read',
    'quiz.*',
    'quiz.question.*',
    'quiz.attempt.*',
    'quiz.result.*',
    'quiz.analytics.*',
  ],

  ACADEMIC_MANAGER: [
    'dashboard.read',
    'students.create',
    'students.read',
    'students.update',
    'trainers.create',
    'trainers.read',
    'trainers.update',
    'courses.*',
    'course_categories.*',
    'batches.*',
    'schedules.*',
    'attendance.*',
    'attendance.reports.read',
    'attendance.excuses.view',
    'attendance.excuses.review',
    'enrollments.*',
    'membership_plans.read',
    'memberships.read',
    'subscription_plans.*',
    'subscriptions.read',
    'subscriptions.create',
    'subscriptions.cancel',
    'payments.read',
    'invoices.create',
    'invoices.read',
    'events.*',
    'learning.*',
    'lms.*',
    'certificates.read',
    'certificates.create',
    'certificates.update',
    'certificates.delete',
    'certificates.eligibility.check',
    'certificates.history.read',
    'certificates.issue',
    'certificates.revoke',
    'certificates.download',
    'certificates.templates.read',
    'settings.read',
    'settings.update',
    'reports.read',
    'reports.export',
    'quiz.*',
    'quiz.question.*',
    'quiz.attempt.*',
    'quiz.result.*',
    'quiz.analytics.*',
  ],

  TRAINER: [
    'dashboard.read',
    'students.read',
    'trainers.read',
    'trainers.update',
    'courses.read',
    'course_categories.read',
    'batches.read',
    'schedules.read',
    'attendance.create',
    'attendance.read',
    'attendance.reports.read',
    'attendance.update',
    'attendance.submit',
    'attendance.correct',
    'learning.read',
    'learning.update',
    'lms.*',
    'certificates.read',
    'quiz.*',
    'quiz.question.*',
    'quiz.attempt.*',
    'quiz.result.*',
    'quiz.analytics.*',
  ],

  ACCOUNTANT: [
    'dashboard.read',
    'students.read',
    'trainers.read',
    'courses.read',
    'course_categories.read',
    'batches.read',
    'enrollments.read',
    'membership_plans.read',
    'memberships.read',
    'subscription_plans.read',
    'subscriptions.read',
    'subscriptions.retry_payment',
    'payments.create',
    'payments.read',
    'payments.update',
    'payments.refund',
    'payments.verify',
    'payments.reports.read',
    'promotions.usage.read',
    'promotions.reports.read',
    'refunds.create',
    'invoices.create',
    'invoices.read',
    'invoices.update',
    'invoices.void',
    'receipts.read',
    'reports.read',
    'reports.export',
  ],

  STUDENT: [
    'dashboard.read',
    'students.read',
    'courses.read',
    'course_categories.read',
    'batches.read',
    'schedules.read',
    'attendance.read',
    'attendance.reports.view_own',
    'enrollments.read',
    'memberships.purchase',
    'memberships.read',
    'memberships.cancel',
    'memberships.renew',
    'subscriptions.create',
    'subscriptions.read',
    'subscriptions.cancel',
    'payments.read',
    'invoices.read',
    'receipts.read',
    'learning.read',
    'lms.module.read',
    'lms.lesson.read',
    'lms.material.read',
    'lms.material.download',
    'lms.video.playback',
    'lms.access.read',
    'lms.progress.start',
    'lms.progress.read',
    'lms.progress.complete',
    'lms.progress.video.update',
    'lms.progress.report',
    'lms.report.read',
    'certificates.read',
    'events.read',
    'attendance.excuses.create',
    'attendance.excuses.view_own',
    'quiz.read',
    'quiz.attempt.start',
    'quiz.attempt.submit',
    'quiz.result.read',
  ],
};

export async function seedRolePermissions(
  manager: EntityManager,
): Promise<void> {
  const roleRepository = manager.getRepository(Role);
  const permissionRepository = manager.getRepository(Permission);
  const rolePermissionRepository =
    manager.getRepository(RolePermission);

  const roles = await roleRepository.find();

  const permissions = await permissionRepository.find();

  const permissionByCode = new Map(
    permissions.map((permission) => [permission.code, permission]),
  );

  const existingAssignments = await rolePermissionRepository.find();

  const existingKeys = new Set(
    existingAssignments.map(
      (item) => `${item.roleId}:${item.permissionId}`,
    ),
  );

  const assignments: RolePermission[] = [];

  for (const [roleCode, patterns] of Object.entries(
    rolePermissionMap,
  )) {
    const role = roles.find((item) => item.code === roleCode);

    if (!role) {
      throw new Error(`Role not found: ${roleCode}`);
    }

    const selectedCodes = new Set<string>();

    if (patterns.includes('*')) {
      permissions.forEach((permission) =>
        selectedCodes.add(permission.code),
      );
    } else {
      for (const pattern of patterns) {
        if (pattern.endsWith('.*')) {
          const moduleName = pattern.slice(0, -2);

          permissions
            .filter((permission) => permission.module === moduleName)
            .forEach((permission) =>
              selectedCodes.add(permission.code),
            );
        } else {
          selectedCodes.add(pattern);
        }
      }
    }

    for (const code of selectedCodes) {
      const permission = permissionByCode.get(code);

      if (!permission) {
        throw new Error(`Permission not found: ${code}`);
      }

      const key = `${role.id}:${permission.id}`;

      if (!existingKeys.has(key)) {
        assignments.push(
          rolePermissionRepository.create({
            roleId: role.id,
            permissionId: permission.id,
          }),
        );

        existingKeys.add(key);
      }
    }
  }

  if (assignments.length > 0) {
    await rolePermissionRepository.save(assignments);
  }

  console.log('Role permissions seeded successfully');
}
