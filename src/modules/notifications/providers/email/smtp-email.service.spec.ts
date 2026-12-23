import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { SmtpEmailService } from './smtp-email.service.js';

describe('SmtpEmailService', () => {
  describe('without SMTP_HOST (development)', () => {
    it('logs and returns accepted false instead of throwing', async () => {
      const configService = new ConfigService({ NODE_ENV: 'development' });
      const service = new SmtpEmailService(configService);

      const result = await service.sendEmail({
        to: 'alice@example.com',
        subject: 'Hello',
        html: '<p>Hello</p>',
      });

      expect(result.accepted).toBe(false);
      expect(result.messageId).toBeUndefined();
    });

    it('throws in production when SMTP_HOST is missing', async () => {
      const configService = new ConfigService({ NODE_ENV: 'production' });
      const service = new SmtpEmailService(configService);

      await expect(
        service.sendEmail({
          to: 'alice@example.com',
          subject: 'Hello',
          html: '<p>Hello</p>',
        }),
      ).rejects.toThrow('Email provider is not configured.');
    });
  });
});
