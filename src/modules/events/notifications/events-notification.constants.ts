export const EVENT_NOTIFICATION_TEMPLATES = {
  EVENT_PUBLISHED: 'EVENT_PUBLISHED',
  EVENT_CANCELLED: 'EVENT_CANCELLED',
  EVENT_COMPLETED: 'EVENT_COMPLETED',
  EVENT_REGISTRATION_SUBMITTED: 'EVENT_REGISTRATION_SUBMITTED',
  EVENT_REGISTRATION_APPROVED: 'EVENT_REGISTRATION_APPROVED',
  EVENT_REGISTRATION_REJECTED: 'EVENT_REGISTRATION_REJECTED',
  EVENT_REGISTRATION_CANCELLED: 'EVENT_REGISTRATION_CANCELLED',
  EVENT_REGISTRATION_WAITLISTED: 'EVENT_REGISTRATION_WAITLISTED',
  EVENT_WAITLIST_PROMOTED: 'EVENT_WAITLIST_PROMOTED',
  EVENT_INVITATION_RECEIVED: 'EVENT_INVITATION_RECEIVED',
  EVENT_INVITATION_ACCEPTED: 'EVENT_INVITATION_ACCEPTED',
  EVENT_INVITATION_DECLINED: 'EVENT_INVITATION_DECLINED',
  EVENT_INVITATION_REVOKED: 'EVENT_INVITATION_REVOKED',
  EVENT_ANNOUNCEMENT_PUBLISHED: 'EVENT_ANNOUNCEMENT_PUBLISHED',
  EVENT_SCHEDULE_UPDATED: 'EVENT_SCHEDULE_UPDATED',
} as const;

export const EVENT_NOTIFICATION_TYPES = {
  EVENT_PUBLISHED: 'event_published',
  EVENT_CANCELLED: 'event_cancelled',
  EVENT_COMPLETED: 'event_completed',
  EVENT_REGISTRATION_SUBMITTED: 'event_registration_submitted',
  EVENT_REGISTRATION_APPROVED: 'event_registration_approved',
  EVENT_REGISTRATION_REJECTED: 'event_registration_rejected',
  EVENT_REGISTRATION_CANCELLED: 'event_registration_cancelled',
  EVENT_REGISTRATION_WAITLISTED: 'event_registration_waitlisted',
  EVENT_WAITLIST_PROMOTED: 'event_waitlist_promoted',
  EVENT_INVITATION_RECEIVED: 'event_invitation_received',
  EVENT_INVITATION_ACCEPTED: 'event_invitation_accepted',
  EVENT_INVITATION_DECLINED: 'event_invitation_declined',
  EVENT_INVITATION_REVOKED: 'event_invitation_revoked',
  EVENT_ANNOUNCEMENT_PUBLISHED: 'event_announcement_published',
  EVENT_SCHEDULE_UPDATED: 'event_schedule_updated',
} as const;

export const IDEMPOTENCY_KEYS = {
  EVENT_REGISTRATION_APPROVED: (registrationId: string) =>
    `event-registration-approved:${registrationId}`,
  EVENT_REGISTRATION_REJECTED: (registrationId: string) =>
    `event-registration-rejected:${registrationId}`,
  EVENT_REGISTRATION_CANCELLED: (registrationId: string) =>
    `event-registration-cancelled:${registrationId}`,
  EVENT_REGISTRATION_WAITLISTED: (registrationId: string) =>
    `event-registration-waitlisted:${registrationId}`,
  EVENT_WAITLIST_PROMOTED: (registrationId: string) =>
    `event-waitlist-promoted:${registrationId}`,
  EVENT_INVITATION_ACCEPTED: (invitationId: string) =>
    `event-invitation-accepted:${invitationId}`,
  EVENT_INVITATION_DECLINED: (invitationId: string) =>
    `event-invitation-declined:${invitationId}`,
  EVENT_ANNOUNCEMENT_PUBLISHED: (announcementId: string, version: number) =>
    `event-announcement-published:${announcementId}:v${version}`,
  EVENT_SCHEDULE_UPDATED: (scheduleId: string, version: number) =>
    `event-schedule-updated:${scheduleId}:v${version}`,
} as const;
