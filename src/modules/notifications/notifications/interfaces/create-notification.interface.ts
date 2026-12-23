import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '../../common/enums/notification.enums.js';

export interface CreateNotificationInput {
  userId: string;

  category: NotificationCategory;

  eventKey: string;

  title: string;

  message: string;

  data?: Record<string, unknown>;

  actionUrl?: string;

  priority?: NotificationPriority;

  channels: NotificationChannel[];

  /**
   * Unique business event identifier.
   * Example: payment-success:payment-uuid:user-uuid
   */
  idempotencyKey: string;
}

export interface CreateNotificationResult {
  notificationId: string;

  deliveryIds: string[];

  outboxId: string;

  alreadyExists: boolean;
}
