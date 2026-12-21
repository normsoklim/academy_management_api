import { Injectable, InternalServerErrorException } from '@nestjs/common';
import * as QRCode from 'qrcode';

/**
 * Generates QR code data URLs for certificate verification.
 * Only the random verification code is encoded in the QR URL -
 * no student personal information is included.
 */
@Injectable()
export class CertificateQrService {
  /**
   * Generates a QR code data URL containing the public verification URL
   * for the given verification code.
   *
   * @param verificationCode - The certificate's unique verification code
   * @returns Base64 data URL of the QR code image
   */
  async generateQrCode(verificationCode: string): Promise<string> {
    const publicAppUrl = process.env.PUBLIC_APP_URL;

    if (!publicAppUrl) {
      throw new InternalServerErrorException(
        'PUBLIC_APP_URL is not configured.',
      );
    }

    const verificationUrl =
      `${publicAppUrl.replace(/\/$/, '')}` +
      `/verify/certificates/${encodeURIComponent(verificationCode)}`;

    return QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      width: 300,
      margin: 2,
    });
  }

  /**
   * Builds the public verification URL for a certificate.
   */
  buildVerificationUrl(verificationCode: string): string {
    const publicAppUrl = process.env.PUBLIC_APP_URL;

    if (!publicAppUrl) {
      throw new InternalServerErrorException(
        'PUBLIC_APP_URL is not configured.',
      );
    }

    return `${publicAppUrl.replace(/\/$/, '')}/verify/certificates/${encodeURIComponent(verificationCode)}`;
  }
}
