vi.mock('nodemailer', () => ({
  createTransport: vi.fn(),
}));

import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import * as nodemailer from 'nodemailer';

import { MailService } from './mail.service.js';

const CONFIG = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_FROM: 'noreply@example.com',
  SMTP_USER: 'user@example.com',
  SMTP_PASS: 'pass word',
};

const createTransportMock = vi.mocked(nodemailer.createTransport);

function buildConfigService(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = { ...CONFIG, ...overrides };
  return {
    get: vi.fn((key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
    ),
  } as unknown as ConfigService;
}

describe('MailService', () => {
  beforeEach(() => {
    createTransportMock.mockClear();
    createTransportMock.mockReturnValue({
      sendMail: vi.fn().mockResolvedValue(undefined),
    } as unknown as nodemailer.Transporter);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.NODE_ENV;
  });

  describe('sendOtpEmail', () => {
    it('sends an OTP email with the expected subject and body', async () => {
      const configService = buildConfigService();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          MailService,
          { provide: ConfigService, useValue: configService },
        ],
      }).compile();

      const service = module.get(MailService);

      await service.sendOtpEmail('user@example.com', '123456', 10);

      expect(createTransportMock).toHaveBeenCalledTimes(1);
      const sendMail = createTransportMock.mock.results[0].value.sendMail;
      expect(sendMail).toHaveBeenCalledWith({
        from: 'noreply@example.com',
        to: 'user@example.com',
        subject: 'Verify your A&A-AMS email address',
        text:
          'Your code is 123456. It expires in 10 minutes. Do not share this code with anyone.',
        html: expect.stringContaining('123456'),
      });
    });

    it('prints the code in development when SMTP is not configured', async () => {
      const configService = buildConfigService({ SMTP_HOST: undefined });
      process.env.NODE_ENV = 'development';
      const service = new MailService(configService);
      const logSpy = vi.spyOn(service['logger'], 'log');

      await service.sendOtpEmail('user@example.com', '123456', 10);

      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('[dev] OTP for user@example.com: 123456'),
      );
      expect(createTransportMock).toHaveBeenCalledTimes(0);
    });

    it('throws in production when SMTP is not configured', async () => {
      const configService = buildConfigService({ SMTP_HOST: undefined });
      process.env.NODE_ENV = 'production';

      const service = new MailService(configService);

      await expect(
        service.sendOtpEmail('user@example.com', '123456', 10),
      ).rejects.toThrow('SMTP_HOST is not configured');
    });
  });

  describe('sendPasswordResetEmail', () => {
    it('sends a password reset email', async () => {
      const configService = buildConfigService();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          MailService,
          { provide: ConfigService, useValue: configService },
        ],
      }).compile();

      const service = module.get(MailService);

      await service.sendPasswordResetEmail('user@example.com', 'abcdef', 15);

      const sendMail = createTransportMock.mock.results[0].value.sendMail;
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'user@example.com',
          subject: 'Reset your A&A-AMS password',
        }),
      );
    });
  });
});
