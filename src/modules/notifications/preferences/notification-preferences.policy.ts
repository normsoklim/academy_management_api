import {
  NotificationCategory,
  NotificationChannel,
} from '../common/enums/notification.enums.js';

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<
  NotificationCategory,
  Record<NotificationChannel, boolean>
> = {
  [NotificationCategory.AUTHENTICATION]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.ACCOUNT]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.STUDENT]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.ENROLLMENT]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.PAYMENT]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.MEMBERSHIP]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.CERTIFICATE]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.LMS]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.EVENTS]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },

  [NotificationCategory.SYSTEM]: {
    [NotificationChannel.EMAIL]: true,
    [NotificationChannel.IN_APP]: true,
  },
};

export const MANDATORY_NOTIFICATION_EVENTS = [
  'PASSWORD_RESET',
  'EMAIL_VERIFICATION',
  'LOGIN_SECURITY_ALERT',
  'ACCOUNT_SECURITY_ALERT',
] as const;

export function isMandatoryNotification(
  eventKey: string,
): eventKey is (typeof MANDATORY_NOTIFICATION_EVENTS)[number] {
  return MANDATORY_NOTIFICATION_EVENTS.includes(
    eventKey as (typeof MANDATORY_NOTIFICATION_EVENTS)[number],
  );
}
