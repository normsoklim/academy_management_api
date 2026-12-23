export enum NotificationCategory {
  AUTHENTICATION = 'AUTHENTICATION',
  ACCOUNT = 'ACCOUNT',
  STUDENT = 'STUDENT',
  ENROLLMENT = 'ENROLLMENT',
  PAYMENT = 'PAYMENT',
  MEMBERSHIP = 'MEMBERSHIP',
  CERTIFICATE = 'CERTIFICATE',
  LMS = 'LMS',
  EVENTS = 'EVENTS',
  SYSTEM = 'SYSTEM',
}

export enum NotificationChannel {
  EMAIL = 'EMAIL',
  IN_APP = 'IN_APP',
}

export enum NotificationPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum NotificationDeliveryStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum NotificationAttemptStatus {
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum NotificationOutboxStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
}
