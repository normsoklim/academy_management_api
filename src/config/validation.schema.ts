import Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().default(4000),

  API_PREFIX: Joi.string().default('api/v1'),

  FRONTEND_URL: Joi.string().uri().required(),

  DATABASE_HOST: Joi.string().required(),

  DATABASE_PORT: Joi.number().default(5432),

  DATABASE_NAME: Joi.string().required(),

  DATABASE_USERNAME: Joi.string().required(),

  DATABASE_PASSWORD: Joi.string().allow('').required(),

  DATABASE_SSL: Joi.string()
    .valid('true', 'false')
    .default('false'),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),

  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),

  JWT_REFRESH_SECRET: Joi.string().min(32).required(),

  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  SMTP_HOST: Joi.string().optional(),

  SMTP_PORT: Joi.number().default(587),

  SMTP_USER: Joi.string().email().optional(),

  SMTP_PASS: Joi.string().optional(),

  SMTP_FROM: Joi.string().email().optional(),

  // Redis / BullMQ for asynchronous notification delivery.
  REDIS_URL: Joi.string().uri().required(),

  OTP_LENGTH: Joi.number().integer().min(4).max(10).default(6),

  OTP_EXPIRES_IN_MINUTES: Joi.number().integer().min(1).default(10),

  OTP_MAX_ATTEMPTS: Joi.number().integer().min(1).default(5),

  OTP_RESEND_COOLDOWN_SECONDS: Joi.number().integer().min(0).default(60),

  GOOGLE_CLIENT_ID: Joi.string().required(),

  GOOGLE_CLIENT_SECRET: Joi.string().required(),

  GOOGLE_CALLBACK_URL: Joi.string().uri().required(),

  // Microsoft OAuth (Microsoft identity platform / Entra ID). The tenant id
  // restricts sign-in to accounts in that organization (e.g. Microsoft Teams).
  MICROSOFT_CLIENT_ID: Joi.string().required(),

  MICROSOFT_CLIENT_SECRET: Joi.string().required(),

  MICROSOFT_CALLBACK_URL: Joi.string().uri().required(),

  MICROSOFT_TENANT_ID: Joi.string().default('common'),

  // Shared secret used to verify HMAC-SHA256 signatures on payment provider
  // webhooks (Bakong/KHQR, bank gateways). Optional in development; the
  // webhook endpoint fails closed (401) when it is unset.
  // Per-provider secrets take precedence: ABA_PAYWAY_RSA_PUBLIC_KEY for
  // aba_payway (RSA-SHA256) and BAKONG_WEBHOOK_SECRET for bakong (HMAC-SHA256).
  PAYMENT_WEBHOOK_SECRET: Joi.string().optional(),

  // ABA PayWay checkout with HMAC SHA-512 signing.
  // The gateway creates a PENDING payment and asks PayWay for a checkout URL;
  // the payment only becomes SUCCEEDED when PayWay's signed callback confirms it.
  ABA_PAYWAY_ENV: Joi.string().valid('sandbox', 'production').default('sandbox'),
  ABA_PAYWAY_MERCHANT_ID: Joi.string().optional(),
  ABA_PAYWAY_API_KEY: Joi.string().optional(),
  ABA_PAYWAY_BASE_URL: Joi.string().uri().optional(),
  ABA_PAYWAY_PURCHASE_URL: Joi.string().optional(),
  ABA_PAYWAY_CHECK_URL: Joi.string().optional(),
  ABA_PAYWAY_CALLBACK_URL: Joi.string().uri().optional(),
  ABA_PAYWAY_SUCCESS_URL: Joi.string().uri().optional(),
  ABA_PAYWAY_CANCEL_URL: Joi.string().uri().optional(),

  // Legacy RSA keys (kept for backward compatibility, not used in new implementation)
  ABA_PAYWAY_RSA_PUBLIC_KEY: Joi.string().optional(),
  ABA_PAYWAY_RSA_PRIVATE_KEY: Joi.string().optional(),

  // Bakong (direct KHQR) integration.
  // Optional in development; the webhook endpoint fails closed (401) when unset.
  BAKONG_WEBHOOK_SECRET: Joi.string().optional(),
  BAKONG_API_BASE_URL: Joi.string().uri().optional(),
  BAKONG_BASE_URL: Joi.string().uri().optional(),
  BAKONG_ACCESS_TOKEN: Joi.string().optional(),
  BAKONG_MERCHANT_ID: Joi.string().optional(),
  BAKONG_API_KEY: Joi.string().optional(),
  BAKONG_API_SECRET: Joi.string().optional(),
  BAKONG_CALLBACK_URL: Joi.string().uri().optional(),
  BAKONG_SUCCESS_URL: Joi.string().uri().optional(),
  BAKONG_CANCEL_URL: Joi.string().uri().optional(),

  // Bakong automatic payment verification (polling via check_transaction_by_md5).
  BAKONG_POLL_INTERVAL_MS: Joi.number().integer().positive().default(3000),
  BAKONG_PAYMENT_TIMEOUT_MINUTES: Joi.number().integer().positive().default(10),

  // Learning Material Storage (Cloudflare R2 / S3-compatible).
  STORAGE_PROVIDER: Joi.string().optional(),
  R2_ACCOUNT_ID: Joi.string().optional(),
  R2_ACCESS_KEY_ID: Joi.string().optional(),
  R2_SECRET_ACCESS_KEY: Joi.string().optional(),
  R2_BUCKET_NAME: Joi.string().optional(),
  R2_ENDPOINT: Joi.string().uri().optional(),
  R2_REGION: Joi.string().default('auto'),

  // Upload limits.
  LMS_MAX_FILE_SIZE_MB: Joi.number().default(25),
  LMS_ALLOWED_FILE_TYPES: Joi.string().optional(),

  // Video upload limits.
  LMS_MAX_VIDEO_SIZE_MB: Joi.number().default(500),
  LMS_ALLOWED_VIDEO_TYPES: Joi.string().optional(),
});