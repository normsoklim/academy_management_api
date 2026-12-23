/**
 * Backward-compatible re-export shim.
 *
 * The notification domain was redesigned in Module 9.11 to use a single
 * `NotificationCategory` enum (uppercase values) and `NotificationChannel`/
 * `NotificationPriority` enums. Existing modules (events, etc.) still import
 * the legacy enum names, so this shim re-exports the current enums under the
 * legacy names. The enum *members* kept their identifiers (SYSTEM, LMS,
 * IN_APP, EMAIL, PENDING, SENT, FAILED, LOW, NORMAL, HIGH); only the stored
 * string values moved from lowercase to uppercase, which is intentional for
 * the new VARCHAR-backed schema.
 */
export {
  NotificationCategory as NotificationType,
  NotificationChannel,
  NotificationPriority,
  NotificationDeliveryStatus as NotificationStatus,
  NotificationOutboxStatus,
} from '../common/enums/notification.enums.js';
