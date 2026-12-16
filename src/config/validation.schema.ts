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

  SMTP_HOST: Joi.string().optional(),

  SMTP_PORT: Joi.number().default(587),

  SMTP_USER: Joi.string().email().optional(),

  SMTP_PASS: Joi.string().optional(),

  SMTP_FROM: Joi.string().email().optional(),

  OTP_LENGTH: Joi.number().integer().min(4).max(10).default(6),

  OTP_EXPIRES_IN_MINUTES: Joi.number().integer().min(1).default(10),

  OTP_MAX_ATTEMPTS: Joi.number().integer().min(1).default(5),

  OTP_RESEND_COOLDOWN_SECONDS: Joi.number().integer().min(0).default(60),

  GOOGLE_CLIENT_ID: Joi.string().required(),

  GOOGLE_CLIENT_SECRET: Joi.string().required(),

  GOOGLE_CALLBACK_URL: Joi.string().uri().required(),
});