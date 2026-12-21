import type { EntityManager } from 'typeorm';

import { Permission } from '../../modules/permissions/entities/permission.entity.js';

const modules: Record<string, string[]> = {
  dashboard: ['read'],

  users: ['create', 'read', 'update', 'delete'],

  roles: ['create', 'read', 'update', 'delete', 'assign'],

  permissions: ['read', 'assign'],

  students: ['create', 'read', 'update', 'delete'],

  trainers: ['create', 'read', 'update', 'delete'],

  courses: [
    'create',
    'read',
    'update',
    'delete',
    'publish',
    'archive',
  ],

  course_categories: ['create', 'read', 'update'],

  batches: [
    'create',
    'read',
    'update',
    'delete',
    'change_status',
    'assign_trainers',
    'manage_schedules',
  ],

  schedules: ['create', 'read', 'update', 'delete'],

  attendance: ['create', 'read', 'update', 'delete'],

  enrollments: ['create', 'read', 'update', 'delete', 'change_status'],

  promotions: ['create', 'read', 'update', 'activate', 'disable'],

  membership_plans: ['create', 'read', 'update'],

  memberships: ['purchase', 'read', 'cancel', 'renew'],

  subscription_plans: ['create', 'read', 'update'],

  subscriptions: [
    'create',
    'read',
    'cancel',
    'retry_payment',
    'manage',
  ],

  payments: ['create', 'read', 'update', 'verify', 'refund'],

  'payments.reports': ['read'],

  refunds: ['create', 'approve', 'process'],

  invoices: ['create', 'read', 'update', 'delete', 'void'],

  receipts: ['read'],

  reports: ['read', 'export'],

  events: ['create', 'read', 'update', 'delete'],

  notifications: ['create', 'read'],

  learning: ['create', 'read', 'update', 'delete'],

  certificates: ['create', 'read', 'revoke'],

  settings: ['read', 'update'],

  audit_logs: ['read'],
};

const permissionOverrides: Record<
  string,
  { name: string; description: string }
> = {
  'audit_logs.read': {
    name: 'Read Audit Logs',
    description: 'View system audit history',
  },
};

function formatPermissionName(code: string): string {
  return code
    .split('.')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export async function seedPermissions(
  manager: EntityManager,
): Promise<void> {
  const repository = manager.getRepository(Permission);

  for (const [moduleName, actions] of Object.entries(modules)) {
    for (const action of actions) {
      const code = `${moduleName}.${action}`;

      const existing = await repository.findOne({
        where: { code },
      });

      if (!existing) {
        const override = permissionOverrides[code];

        await repository.save(
          repository.create({
            name: override?.name ?? formatPermissionName(code),
            code,
            module: moduleName,
            description:
              override?.description ??
              `Allows ${action} access to ${moduleName}`,
          }),
        );
      }
    }
  }

  console.log('Permissions seeded successfully');
}
