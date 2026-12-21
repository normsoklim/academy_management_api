import { InternalServerErrorException } from '@nestjs/common';

import { CertificateQrService } from './certificate-qr.service.js';

describe('CertificateQrService', () => {
  let service: CertificateQrService;

  beforeEach(() => {
    service = new CertificateQrService();
  });

  it('should build a verification URL', () => {
    process.env.PUBLIC_APP_URL = 'https://localhost:4000';

    const url = service.buildVerificationUrl('abc123');

    expect(url).toBe('https://localhost:4000/verify/certificates/abc123');
  });

  it('should build a verification URL without trailing slash', () => {
    process.env.PUBLIC_APP_URL = 'https://localhost:4000/';

    const url = service.buildVerificationUrl('abc123');

    expect(url).toBe('https://localhost:4000/verify/certificates/abc123');
  });

  it('should throw InternalServerErrorException when PUBLIC_APP_URL is not set', () => {
    delete process.env.PUBLIC_APP_URL;

    expect(() => service.buildVerificationUrl('abc123')).toThrow(
      InternalServerErrorException,
    );
  });

  it('should generate a QR code data URL', async () => {
    process.env.PUBLIC_APP_URL = 'https://localhost:4000';

    const qrDataUrl = await service.generateQrCode('abc123');

    expect(qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(qrDataUrl.length).toBeGreaterThan(100);
  });

  it('should throw InternalServerErrorException when generating QR without PUBLIC_APP_URL', async () => {
    delete process.env.PUBLIC_APP_URL;

    await expect(service.generateQrCode('abc123')).rejects.toThrow(
      InternalServerErrorException,
    );
  });
});
