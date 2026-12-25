export const FEATURE_SETTING_KEYS = [
  'feature.certificate_management_enabled',
  'feature.lms_enabled',
  'feature.events_management_enabled',
  'feature.attendance_management_enabled',
  'feature.reports_enabled',
  'feature.payment_enabled',
  'feature.notifications_enabled',
] as const;

export type FeatureSettingKey = (typeof FEATURE_SETTING_KEYS)[number];
