export const EVENT_PERMISSIONS = {
  // Event categories
  CATEGORIES_READ: 'events.categories.read',
  CATEGORIES_CREATE: 'events.categories.create',
  CATEGORIES_UPDATE: 'events.categories.update',
  CATEGORIES_ACTIVATE: 'events.categories.activate',
  CATEGORIES_DEACTIVATE: 'events.categories.deactivate',
  CATEGORIES_DELETE: 'events.categories.delete',

  // Events
  EVENTS_READ: 'events.read',
  EVENTS_CREATE: 'events.create',
  EVENTS_UPDATE: 'events.update',
  EVENTS_PUBLISH: 'events.publish',
  EVENTS_CANCEL: 'events.cancel',
  EVENTS_COMPLETE: 'events.complete',
  EVENTS_DELETE: 'events.delete',

  // Event schedules
  SCHEDULES_READ: 'events.schedules.read',
  SCHEDULES_CREATE: 'events.schedules.create',
  SCHEDULES_UPDATE: 'events.schedules.update',
  SCHEDULES_DELETE: 'events.schedules.delete',
  SCHEDULES_REORDER: 'events.schedules.reorder',

  // Registrations
  REGISTRATIONS_READ: 'events.registrations.read',
  REGISTRATIONS_APPROVE: 'events.registrations.approve',
  REGISTRATIONS_REJECT: 'events.registrations.reject',
  REGISTRATIONS_CANCEL: 'events.registrations.cancel',
  REGISTRATIONS_MANAGE: 'events.registrations.manage',

  // Invitations
  INVITATIONS_READ: 'events.invitations.read',
  INVITATIONS_CREATE: 'events.invitations.create',
  INVITATIONS_UPDATE: 'events.invitations.update',
  INVITATIONS_REVOKE: 'events.invitations.revoke',
  INVITATIONS_RESPOND: 'events.invitations.respond',
  INVITATIONS_BULK_CREATE: 'events.invitations.bulk_create',

  // Announcements
  ANNOUNCEMENTS_READ: 'events.announcements.read',
  ANNOUNCEMENTS_CREATE: 'events.announcements.create',
  ANNOUNCEMENTS_UPDATE: 'events.announcements.update',
  ANNOUNCEMENTS_PUBLISH: 'events.announcements.publish',
  ANNOUNCEMENTS_ARCHIVE: 'events.announcements.archive',
  ANNOUNCEMENTS_DELETE: 'events.announcements.delete',

  // Reports
  REPORTS_READ: 'events.reports.read',
  REPORTS_EXPORT: 'events.reports.export',

  // Notifications
  NOTIFICATIONS_READ: 'events.notifications.read',
  NOTIFICATIONS_MANAGE: 'events.notifications.manage',
} as const;

export type EventPermission = (typeof EVENT_PERMISSIONS)[keyof typeof EVENT_PERMISSIONS];

export const EVENT_MODULE_GROUPS = {
  CATEGORIES: 'events.categories',
  EVENTS: 'events',
  SCHEDULES: 'events.schedules',
  REGISTRATIONS: 'events.registrations',
  INVITATIONS: 'events.invitations',
  ANNOUNCEMENTS: 'events.announcements',
  REPORTS: 'events.reports',
  NOTIFICATIONS: 'events.notifications',
} as const;
