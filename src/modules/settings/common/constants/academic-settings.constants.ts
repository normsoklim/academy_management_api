export const ACADEMIC_SETTINGS = {
  DEFAULT_YEAR_ID: 'academic.default_year_id',
  DEFAULT_SEMESTER_ID: 'academic.default_semester_id',
  YEAR_START_MONTH: 'academic.year_start_month',
  SEMESTER_COUNT: 'academic.semester_count',
  ALLOW_ENROLLMENT: 'academic.allow_enrollment',
  CALENDAR_CONFIG: 'academic.calendar_config',
} as const;

export const ACADEMIC_SETTINGS_LIMITS = {
  MIN_YEAR_START_MONTH: 1,
  MAX_YEAR_START_MONTH: 12,
  MIN_SEMESTER_COUNT: 1,
  MAX_SEMESTER_COUNT: 4,
} as const;
