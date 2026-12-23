export interface NotificationOverview {
  totalNotifications: number;
  emailNotifications: number;
  inAppNotifications: number;
  sent: number;
  delivered: number;
  failed: number;
  pending: number;
  processing: number;
  read: number;
  unread: number;
  deliverySuccessRate: number;
  averageAttempts: number;
}

export interface NotificationChannelStatistics {
  channel: string;
  total: number;
  sent: number;
  delivered: number;
  failed: number;
  pending: number;
  processing: number;
}

export interface NotificationTrendPoint {
  period: string;
  totalNotifications: number;
}

export interface NotificationTrend {
  groupBy: string;
  data: NotificationTrendPoint[];
}

export interface NotificationCategoryDistribution {
  category: string;
  total: number;
}

export interface NotificationDeliveryStatusDistribution {
  status: string;
  total: number;
}

export interface NotificationEngagement {
  totalInApp: number;
  readCount: number;
  unreadCount: number;
  readRate: number;
}

export interface NotificationFailureStatistics {
  totalFailed: number;
  byChannel: Record<string, number>;
  byErrorCode: Record<string, number>;
}

export interface NotificationAttemptStatistics {
  totalAttempts: number;
  successAttempts: number;
  failedAttempts: number;
  averageAttemptsPerDelivery: number;
}

export interface NotificationScheduleStatistics {
  totalScheduled: number;
  pendingScheduled: number;
  processingScheduled: number;
  completedScheduled: number;
  failedScheduled: number;
  cancelledScheduled: number;
}

export interface NotificationAutomationRuleStatistics {
  totalRules: number;
  activeRules: number;
  inactiveRules: number;
}
