import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

import { EmailProvider } from './email-provider.interface.js';

@Injectable()
export class SmtpEmailService implements EmailProvider {
  private readonly logger = new Logger(SmtpEmailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string;
  private readonly isProduction: boolean;

  constructor(configService: ConfigService) {
    const host = configService.get<string>('SMTP_HOST');
    this.from =
      configService.get<string>('SMTP_FROM') ?? 'noreply@aa-ams.local';
    this.isProduction = configService.get<string>('NODE_ENV') === 'production';

    if (!host) {
      this.transporter = null;
      return;
    }

    const port = Number(configService.get('SMTP_PORT', 587));

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: configService.get<string>('SMTP_USER')
        ? {
            user: configService.get<string>('SMTP_USER'),
            pass: configService
              .get<string>('SMTP_PASS')
              ?.replace(/\s/g, ''),
          }
        : undefined,
    });
  }

  async sendEmail(payload: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<{ messageId?: string; accepted: boolean }> {
    if (!this.transporter) {
      if (this.isProduction) {
        this.logger.error(
          'SMTP_HOST is not configured; cannot send email in production.',
        );
        throw new Error('Email provider is not configured.');
      }

      // Development convenience: log the email instead of sending.
      this.logger.log(
        `[dev] email to ${payload.to} | subject: ${payload.subject}`,
      );
      return { accepted: false };
    }

    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });

      return {
        messageId: info.messageId ?? null,
        accepted: true,
      };
    } catch (error) {
      // Never leak provider credentials or internal error details.
      this.logger.error(
        `Failed to send email to ${payload.subject}: ${String((error as Error)?.message)}`,
      );
      return { accepted: false };
    }
  }
}
