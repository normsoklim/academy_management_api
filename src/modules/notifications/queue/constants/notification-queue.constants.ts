export const NOTIFICATION_QUEUES = {
  OUTBOX: 'notification-outbox',
  DELIVERY: 'notification-delivery',
} as const;

export const NOTIFICATION_JOB_NAMES = {
  PROCESS_OUTBOX: 'process-outbox',
  PROCESS_DELIVERY: 'process-delivery',
  PROCESS_SCHEDULED_NOTIFICATION: 'process-scheduled-notification',
  SEND_EMAIL: 'send-email',
  SEND_IN_APP: 'send-in-app',
} as const;

export type NotificationQueueName = (typeof NOTIFICATION_QUEUES)[keyof typeof NOTIFICATION_QUEUES];
export type NotificationJobName = (typeof NOTIFICATION_JOB_NAMES)[keyof typeof NOTIFICATION_JOB_NAMES];
