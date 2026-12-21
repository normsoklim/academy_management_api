import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string;

  constructor(configService: ConfigService) {
    const host = configService.get<string>('SMTP_HOST');
    this.from =
      configService.get<string>('SMTP_FROM') ?? 'noreply@aa-ams.local';

    if (!host) {
      this.transporter = null;
      return;
    }

    const port = Number(configService.get('SMTP_PORT', 587));

    this.transporter = nodemailer.createTransport({
      host,
      port,
      // 465 is implicit TLS; 587/25 use STARTTLS.
      secure: port === 465,
      auth: configService.get<string>('SMTP_USER')
        ? {
            user: configService.get<string>('SMTP_USER'),
            // Gmail app passwords are sometimes displayed with spaces.
            pass: configService
              .get<string>('SMTP_PASS')
              ?.replace(/\s/g, ''),
          }
        : undefined,
    });
  }

  async sendOtpEmail(
    email: string,
    otp: string,
    expiresMinutes: number,
  ): Promise<void> {
    await this.sendCodeEmail({
      email,
      otp,
      expiresMinutes,
      subject: 'Verify your A&A-AMS email address',
      heading: 'Verify your email',
      intro: 'Use this code to verify your A&A-AMS account:',
      devLabel: 'OTP',
      missingSmtpMessage:
        'SMTP_HOST is not configured; cannot send the verification email.',
    });
  }

  async sendPasswordResetEmail(
    email: string,
    otp: string,
    expiresMinutes: number,
  ): Promise<void> {
    await this.sendCodeEmail({
      email,
      otp,
      expiresMinutes,
      subject: 'Reset your A&A-AMS password',
      heading: 'Reset your password',
      intro: 'Use this code to reset the password for your A&A-AMS account:',
      devLabel: 'password reset OTP',
      missingSmtpMessage:
        'SMTP_HOST is not configured; cannot send the password reset email.',
    });
  }

  private async sendCodeEmail(params: {
    email: string;
    otp: string;
    expiresMinutes: number;
    subject: string;
    heading: string;
    intro: string;
    devLabel: string;
    missingSmtpMessage: string;
  }): Promise<void> {
    const { email, otp, expiresMinutes, subject, heading, intro, devLabel } =
      params;

    if (!this.transporter) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(params.missingSmtpMessage);
      }

      // Development convenience: print the code instead of sending email.
      this.logger.log(
        `[dev] ${devLabel} for ${email}: ${otp} (expires in ${expiresMinutes} minutes)`,
      );
      return;
    }

    await this.transporter.sendMail({
      from: this.from,
      to: email,
      subject,
      text: `Your code is ${otp}. It expires in ${expiresMinutes} minutes. Do not share this code with anyone.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
          <h2>${heading}</h2>
          <p>${intro}</p>
          <p style="font-size: 32px; letter-spacing: 4px; font-weight: bold;">${otp}</p>
          <p>The code expires in ${expiresMinutes} minutes. Do not share it with anyone.</p>
        </div>
      `,
    });
  }
}
