import type { EntityManager } from 'typeorm';

import { RolePermission } from '../../modules/permissions/entities/role-permission.entity.js';
import { DataScope } from '../../modules/permissions/enums/data-scope.enum.js';

const scopePolicies: Record<string, Record<string, DataScope>> = {
  SUPER_ADMIN: {
    '*': DataScope.ALL,
  },

  ADMIN: {
    '*': DataScope.ALL,
  },

  ACADEMIC_MANAGER: {
    'students.*': DataScope.ALL,
    'trainers.*': DataScope.ALL,
    'courses.*': DataScope.ALL,
    'course_categories.*': DataScope.ALL,
    'batches.*': DataScope.ALL,
    'schedules.*': DataScope.ALL,
    'attendance.*': DataScope.ALL,
    'enrollments.*': DataScope.ALL,
    'membership_plans.*': DataScope.ALL,
    'memberships.*': DataScope.ALL,
    'subscription_plans.*': DataScope.ALL,
    'subscriptions.*': DataScope.ALL,
    'lms.*': DataScope.ALL,
    'payments.*': DataScope.OWN,
    'invoices.*': DataScope.ALL,
    'certificates.*': DataScope.ALL,
    'quiz.*': DataScope.ALL,
  },

  TRAINER: {
    'students.*': DataScope.ASSIGNED,
    'trainers.*': DataScope.OWN,
    'courses.*': DataScope.ASSIGNED,
    'course_categories.*': DataScope.ALL,
    'batches.*': DataScope.ASSIGNED,
    'schedules.*': DataScope.ASSIGNED,
    'attendance.*': DataScope.ASSIGNED,
    'lms.*': DataScope.ASSIGNED,
    'quiz.*': DataScope.ASSIGNED,
  },

  ACCOUNTANT: {
    'students.read': DataScope.ALL,
    'trainers.read': DataScope.ALL,
    'courses.read': DataScope.ALL,
    'course_categories.read': DataScope.ALL,
    'membership_plans.*': DataScope.ALL,
    'memberships.*': DataScope.ALL,
    'subscription_plans.*': DataScope.ALL,
    'subscriptions.*': DataScope.ALL,
    'payments.*': DataScope.ALL,
    'invoices.*': DataScope.ALL,
    'receipts.*': DataScope.ALL,
    'reports.*': DataScope.ALL,
  },

  STUDENT: {
    'students.*': DataScope.OWN,
    'courses.*': DataScope.OWN,
    'course_categories.*': DataScope.ALL,
    'batches.*': DataScope.OWN,
    'attendance.*': DataScope.OWN,
    'enrollments.*': DataScope.OWN,
    'memberships.*': DataScope.OWN,
    'subscriptions.*': DataScope.OWN,
    'payments.*': DataScope.OWN,
    'invoices.*': DataScope.OWN,
    'receipts.*': DataScope.OWN,
    'learning.*': DataScope.OWN,
    'lms.module.read': DataScope.OWN,
    'lms.lesson.read': DataScope.OWN,
    'lms.material.read': DataScope.OWN,
    'lms.material.download': DataScope.OWN,
    'lms.video.playback': DataScope.OWN,
    'lms.access.read': DataScope.OWN,
    'lms.progress.start': DataScope.OWN,
    'lms.progress.read': DataScope.OWN,
    'lms.progress.complete': DataScope.OWN,
    'lms.progress.video.update': DataScope.OWN,
    'lms.progress.report': DataScope.OWN,
    'lms.report.read': DataScope.OWN,
    'certificates.*': DataScope.OWN,
    'quiz.*': DataScope.OWN,
  },
};

function getScope(
  permissionCode: string,
  policies: Record<string, DataScope>,
): DataScope | undefined {
  if (policies[permissionCode]) {
    return policies[permissionCode];
  }

  const moduleName = permissionCode.split('.')[0];

  return policies[`${moduleName}.*`] ?? policies['*'];
}

export async function seedRolePermissionScopes(
  manager: EntityManager,
): Promise<void> {
  const repository = manager.getRepository(RolePermission);

  const assignments = await repository.find({
    relations: {
      role: true,
      permission: true,
    },
  });

  for (const assignment of assignments) {
    const policies = scopePolicies[assignment.role.code];

    if (!policies) {
      continue;
    }

    const scope = getScope(
      assignment.permission.code,
      policies,
    );

    if (!scope) {
      continue;
    }

    assignment.dataScope = scope;
    await repository.save(assignment);
  }

  console.log('Role permission scopes seeded successfully');
}
