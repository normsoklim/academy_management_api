export const SECURITY_SETTINGS = {
  PASSWORD_MIN_LENGTH: 'security.password_min_length',
  PASSWORD_REQUIRE_UPPERCASE: 'security.password_require_uppercase',
  PASSWORD_REQUIRE_LOWERCASE: 'security.password_require_lowercase',
  PASSWORD_REQUIRE_NUMBER: 'security.password_require_number',
  PASSWORD_REQUIRE_SPECIAL: 'security.password_require_special',
  PASSWORD_EXPIRY_DAYS: 'security.password_expiry_days',
  MAX_LOGIN_ATTEMPTS: 'security.max_login_attempts',
  LOCKOUT_DURATION_MINUTES: 'security.lockout_duration_minutes',
  SESSION_TIMEOUT_MINUTES: 'security.session_timeout_minutes',
  REFRESH_TOKEN_EXPIRY_DAYS: 'security.refresh_token_expiry_days',
  MFA_REQUIRED: 'security.mfa_required',
} as const;
