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

  schedules: ['create', 'read', 'update', 'delete', 'reorder'],

  attendance: ['create', 'read', 'update', 'delete', 'submit', 'correct'],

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

  events: ['create', 'read', 'update', 'delete', 'publish', 'cancel', 'complete'],

  event_categories: [
    'create',
    'read',
    'update',
    'activate',
    'deactivate',
    'delete',
  ],

  notifications: ['create', 'read', 'update'],

  'notifications.monitoring': ['view', 'attempts.view', 'retry'],

  'notifications.templates': [
    'create',
    'read',
    'update',
    'activate',
    'preview',
  ],

  'notifications.preferences': ['manage'],

  'notifications.analytics': [
    'view',
    'trends.view',
    'channels.view',
    'categories.view',
    'delivery.view',
    'engagement.view',
    'failures.view',
    'attempts.view',
    'schedules.view',
    'automation.view',
  ],

  quiz: ['create', 'read', 'update', 'delete', 'publish', 'close', 'grade'],

  learning: ['create', 'read', 'update', 'delete'],

  lms: [
    'module.create',
    'module.read',
    'module.update',
    'module.reorder',
    'module.publish',
    'module.archive',
    'lesson.create',
    'lesson.read',
    'lesson.update',
    'lesson.reorder',
    'lesson.publish',
    'lesson.archive',
    'material.create',
    'material.read',
    'material.update',
    'material.delete',
    'material.download',
    'video.create',
    'video.read',
    'video.update',
    'video.play',
    'video.playback',
    'video.archive',
    'video.delete',
    'access.grant',
    'access.read',
    'access.suspend',
    'access.restore',
    'access.revoke',
    'access.extend',
    'progress.start',
    'progress.read',
    'progress.complete',
    'progress.video.update',
    'progress.report',
    'report.read',
    'report.export',
    'notification.read',
    'notification.manage',
  ],

  certificates: ['read', 'issue', 'revoke', 'download'],

  'certificates.requests': ['create', 'read', 'approve', 'reject'],

  settings: ['create', 'read', 'update', 'delete', 'history.read'],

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

/**
 * Permissions that do not follow the `module.action` seed layout, either
 * because their code has an extra segment or because they are grouped under
 * a parent module (for example promotion reporting permissions).
 */
const explicitPermissions: Array<{
  code: string;
  name: string;
  module: string;
  description: string;
}> = [
  {
    code: 'promotions.usage.read',
    name: 'View Promotion Usage',
    module: 'promotions',
    description: 'View promotion redemption history and remaining capacity',
  },
  {
    code: 'promotions.reports.read',
    name: 'View Promotion Reports',
    module: 'promotions',
    description: 'View promotion usage reports and performance statistics',
  },
  {
    code: 'promotions.usage.export',
    name: 'Export Promotion Usage',
    module: 'promotions',
    description: 'Export promotion usage history as CSV',
  },
  {
    code: 'certificates.templates.read',
    name: 'View Certificate Templates',
    module: 'certificates.templates',
    description: 'View certificate templates',
  },
  {
    code: 'certificates.templates.manage',
    name: 'Manage Certificate Templates',
    module: 'certificates.templates',
    description: 'Create and update certificate templates',
  },
  {
    code: 'certificates.reports.read',
    name: 'View Certificate Reports',
    module: 'certificates.reports',
    description: 'View certificate reports and statistics',
  },
  {
    code: 'certificates.read.own',
    name: 'View Own Certificates',
    module: 'certificates',
    description: 'View and download own certificates as a student',
  },
  {
    code: 'certificates.download.own',
    name: 'Download Own Certificates',
    module: 'certificates',
    description: 'Download own certificate PDFs as a student',
  },
  {
    code: 'certificates.create',
    name: 'Create Certificate Templates',
    module: 'certificates',
    description: 'Create certificate templates',
  },
  {
    code: 'certificates.update',
    name: 'Update Certificate Templates',
    module: 'certificates',
    description: 'Update active certificate templates',
  },
  {
    code: 'certificates.delete',
    name: 'Archive Certificate Templates',
    module: 'certificates',
    description: 'Archive or deactivate certificate templates',
  },
  {
    code: 'certificates.eligibility.check',
    name: 'Check Certificate Eligibility',
    module: 'certificates',
    description: 'Check student certificate eligibility',
  },
  {
    code: 'certificates.verify',
    name: 'Internal Certificate Verification',
    module: 'certificates',
    description: 'Perform internal authenticated certificate verification',
  },
  {
    code: 'certificates.history.read',
    name: 'View Certificate History',
    module: 'certificates',
    description: 'View certificate status change history',
  },
  {
    code: 'events.categories.create',
    name: 'Create Event Categories',
    module: 'events.categories',
    description: 'Create new event categories',
  },
  {
    code: 'events.categories.read',
    name: 'Read Event Categories',
    module: 'events.categories',
    description: 'View event categories',
  },
  {
    code: 'events.categories.update',
    name: 'Update Event Categories',
    module: 'events.categories',
    description: 'Update event category information',
  },
  {
    code: 'events.categories.activate',
    name: 'Activate Event Categories',
    module: 'events.categories',
    description: 'Activate event categories',
  },
  {
    code: 'events.categories.deactivate',
    name: 'Deactivate Event Categories',
    module: 'events.categories',
    description: 'Deactivate event categories',
  },
  {
    code: 'events.categories.delete',
    name: 'Delete Event Categories',
    module: 'events.categories',
    description: 'Soft-delete event categories',
  },
  {
    code: 'events.registrations.create',
    name: 'Create Event Registrations',
    module: 'events.registrations',
    description: 'Register for an event',
  },
  {
    code: 'events.registrations.cancel',
    name: 'Cancel Event Registrations',
    module: 'events.registrations',
    description: 'Cancel event registrations',
  },
  {
    code: 'events.registrations.manage',
    name: 'Manage Event Registrations',
    module: 'events.registrations',
    description: 'Manage all event registrations',
  },
  {
    code: 'events.registrations.approve',
    name: 'Approve Event Registrations',
    module: 'events.registrations',
    description: 'Approve event registrations',
  },
  {
    code: 'events.registrations.reject',
    name: 'Reject Event Registrations',
    module: 'events.registrations',
    description: 'Reject event registrations',
  },
  {
    code: 'events.invitations.delete',
    name: 'Delete Event Invitations',
    module: 'events.invitations',
    description: 'Soft-delete event invitations',
  },
  {
    code: 'events.invitations.create',
    name: 'Create Event Invitations',
    module: 'events.invitations',
    description: 'Create event invitations',
  },
  {
    code: 'events.invitations.update',
    name: 'Update Event Invitations',
    module: 'events.invitations',
    description: 'Update event invitations',
  },
  {
    code: 'events.invitations.bulk_create',
    name: 'Bulk Create Event Invitations',
    module: 'events.invitations',
    description: 'Send bulk invitations to event',
  },
  {
    code: 'events.invitations.respond',
    name: 'Respond to Event Invitations',
    module: 'events.invitations',
    description: 'Accept or decline event invitations',
  },
  {
    code: 'events.announcements.read',
    name: 'Read Event Announcements',
    module: 'events.announcements',
    description: 'View event announcements',
  },
  {
    code: 'events.announcements.create',
    name: 'Create Event Announcements',
    module: 'events.announcements',
    description: 'Create event announcements',
  },
  {
    code: 'events.announcements.update',
    name: 'Update Event Announcements',
    module: 'events.announcements',
    description: 'Update event announcements',
  },
  {
    code: 'events.announcements.publish',
    name: 'Publish Event Announcements',
    module: 'events.announcements',
    description: 'Publish event announcements',
  },
  {
    code: 'events.announcements.archive',
    name: 'Archive Event Announcements',
    module: 'events.announcements',
    description: 'Archive event announcements',
  },
  {
    code: 'events.announcements.delete',
    name: 'Delete Event Announcements',
    module: 'events.announcements',
    description: 'Soft-delete event announcements',
  },
  {
    code: 'events.reports.read',
    name: 'Read Event Reports',
    module: 'events.reports',
    description: 'View event reports and analytics',
  },
  {
    code: 'events.reports.export',
    name: 'Export Event Reports',
    module: 'events.reports',
    description: 'Export event reports as CSV or Excel',
  },
  {
    code: 'events.notifications.read',
    name: 'Read Event Notifications',
    module: 'events.notifications',
    description: 'View event notification records',
  },
  {
    code: 'events.notifications.manage',
    name: 'Manage Event Notifications',
    module: 'events.notifications',
    description: 'Manage event notification configuration',
  },
  {
    code: 'reports.dashboard.read',
    name: 'Read Dashboard Reports',
    module: 'reports',
    description: 'View management dashboard KPI overview',
  },
  {
    code: 'reports.students.read',
    name: 'Read Student Reports',
    module: 'reports',
    description: 'View student analytics and statistics',
  },
  {
    code: 'reports.enrollments.read',
    name: 'Read Enrollment Reports',
    module: 'reports',
    description: 'View enrollment analytics and statistics',
  },
  {
    code: 'reports.revenue.read',
    name: 'Read Revenue Reports',
    module: 'reports',
    description: 'View revenue and financial analytics',
  },
  {
    code: 'reports.courses.read',
    name: 'Read Course Reports',
    module: 'reports',
    description: 'View course performance analytics',
  },
  {
    code: 'reports.memberships.read',
    name: 'Read Membership Reports',
    module: 'reports',
    description: 'View membership analytics and statistics',
  },
  {
    code: 'reports.certificates.read',
    name: 'Read Certificate Reports',
    module: 'reports',
    description: 'View certificate analytics and statistics',
  },
  {
    code: 'reports.lms.read',
    name: 'Read LMS Reports',
    module: 'reports',
    description: 'View learning management system analytics',
  },
  {
    code: 'reports.events.read',
    name: 'Read Event Reports',
    module: 'reports',
    description: 'View event analytics and statistics',
  },
  {
    code: 'reports.staff-trainers.read',
    name: 'Read Staff and Trainer Reports',
    module: 'reports',
    description: 'View staff and trainer analytics and statistics',
  },
  {
    code: 'reports.business-performance.read',
    name: 'Read Business Performance Reports',
    module: 'reports',
    description: 'View combined business performance overview',
  },
  {
    code: 'reports.exports.read',
    name: 'Read Report Exports',
    module: 'reports',
    description: 'Export report data to CSV, Excel, or PDF',
  },
  {
    code: 'attendance.excuse.request',
    name: 'Request Attendance Excuse',
    module: 'attendance.excuses',
    description: 'Request an excuse for an absence as a student',
  },
  {
    code: 'attendance.excuse.approve',
    name: 'Approve Attendance Excuse',
    module: 'attendance.excuses',
    description: 'Approve or reject student absence absence excuse requests',
  },
  {
    code: 'attendance.excuses.create',
    name: 'Create Attendance Excuse',
    module: 'attendance.excuses',
    description: 'Submit an absence excuse request as a student',
  },
  {
    code: 'attendance.excuses.view_own',
    name: 'View Own Attendance Excuses',
    module: 'attendance.excuses',
    description: 'View the authenticated student\'s own excuse requests',
  },
  {
    code: 'attendance.excuses.view',
    name: 'View Attendance Excuses',
    module: 'attendance.excuses',
    description: 'View all absence excuse requests (staff)',
  },
  {
    code: 'attendance.excuses.review',
    name: 'Review Attendance Excuses',
    module: 'attendance.excuses',
    description: 'Approve or reject student absence excuse requests (staff)',
  },
  {
    code: 'attendance.reports.read',
    name: 'Read Attendance Reports',
    module: 'attendance.reports',
    description: 'View attendance reports and statistics',
  },
  {
    code: 'quiz.result.grade',
    name: 'Grade Quiz Results',
    module: 'quiz.result',
    description: 'Grade or regrade quiz answers and attempts',
  },
  {
    code: 'quiz.result.publish',
    name: 'Publish Quiz Results',
    module: 'quiz.result',
    description: 'Publish graded quiz results so students can view them',
  },
  {
    code: 'quiz.result.read',
    name: 'Read Quiz Results',
    module: 'quiz.result',
    description: 'View published quiz results and answer reviews',
  },
  {
    code: 'quiz.attempt.start',
    name: 'Start Quiz Attempts',
    module: 'quiz.attempt',
    description: 'Check quiz availability and start quiz attempts',
  },
  {
    code: 'quiz.attempt.submit',
    name: 'Save and Submit Quiz Attempts',
    module: 'quiz.attempt',
    description: 'Save answers and submit quiz attempts',
  },
  {
    code: 'quiz.attempt.read',
    name: 'Read Quiz Attempts',
    module: 'quiz.attempt',
    description: 'View quiz attempt listings for a quiz',
  },
  {
    code: 'quiz.question.create',
    name: 'Add Quiz Questions',
    module: 'quiz.question',
    description: 'Add questions to a draft quiz',
  },
  {
    code: 'quiz.question.read',
    name: 'Read Quiz Questions',
    module: 'quiz.question',
    description: 'View quiz questions and grading configuration',
  },
  {
    code: 'quiz.question.update',
    name: 'Update Quiz Questions',
    module: 'quiz.question',
    description: 'Update quiz question mappings and settings',
  },
  {
    code: 'quiz.question.delete',
    name: 'Remove Quiz Questions',
    module: 'quiz.question',
    description: 'Remove questions from a draft quiz',
  },
  {
    code: 'quiz.analytics.read',
    name: 'Read Quiz Analytics',
    module: 'quiz.analytics',
    description: 'View quiz analytics overviews and attempt analytics',
  },
  {
    code: 'quiz.analytics.student.read',
    name: 'Read Quiz Student Analytics',
    module: 'quiz.analytics',
    description: 'View per-student quiz performance analytics',
  },
  {
    code: 'quiz.analytics.question.read',
    name: 'Read Quiz Question Analytics',
    module: 'quiz.analytics',
    description: 'View per-question quiz analytics',
  },
  {
    code: 'quiz.analytics.course.read',
    name: 'Read Course Quiz Analytics',
    module: 'quiz.analytics',
    description: 'View quiz analytics aggregated for a course',
  },
  {
    code: 'quiz.analytics.export',
    name: 'Export Quiz Analytics',
    module: 'quiz.analytics',
    description: 'Export quiz analytics reports as CSV or XLSX',
  },
  {
    code: 'attendance.reports.view_own',
    name: 'View Own Attendance Reports',
    module: 'attendance.reports',
    description: 'View the authenticated student\'s own attendance reports',
  },
];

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

  for (const permission of explicitPermissions) {
    const existing = await repository.findOne({
      where: { code: permission.code },
    });

    if (!existing) {
      await repository.save(repository.create(permission));
    }
  }

  console.log('Permissions seeded successfully');
}
