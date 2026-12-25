export const SYSTEM_PREFERENCES = {
  TIMEZONE: 'system.timezone',
  LANGUAGE: 'system.language',
  DATE_FORMAT: 'system.date_format',
  TIME_FORMAT: 'system.time_format',
  CURRENCY: 'system.currency',
  NUMBER_FORMAT: 'system.number_format',
  DEFAULT_PAGE_SIZE: 'system.default_page_size',
} as const;

export const SYSTEM_PREFERENCE_DEFAULTS = {
  TIMEZONE: 'Asia/Phnom_Penh',
  LANGUAGE: 'en',
  DATE_FORMAT: 'DD/MM/YYYY',
  TIME_FORMAT: '24H',
  CURRENCY: 'USD',
  NUMBER_FORMAT: 'en-US',
  DEFAULT_PAGE_SIZE: 20,
} as const;
