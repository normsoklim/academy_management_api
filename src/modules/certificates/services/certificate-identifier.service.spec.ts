import { DataSource } from 'typeorm';

import { CertificateIdentifierService } from './certificate-identifier.service.js';

describe('CertificateIdentifierService', () => {
  let service: CertificateIdentifierService;

  const dataSource = {
    query: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();

    service = new CertificateIdentifierService(
      dataSource as unknown as DataSource,
    );
  });

  it('should generate a certificate number in CERT-YYYY-00001 format', async () => {
    dataSource.query.mockResolvedValue([{ last_number: '1' }]);

    const result = await service.generateCertificateNumber();

    expect(result).toMatch(/^CERT-\d{4}-00001$/);
  });

  it('should increment the counter for subsequent numbers', async () => {
    dataSource.query.mockResolvedValue([{ last_number: '2' }]);

    const result = await service.generateCertificateNumber();

    expect(result).toMatch(/^CERT-\d{4}-00002$/);
  });

  it('should use ON CONFLICT for atomic counter increment', async () => {
    dataSource.query.mockResolvedValue([{ last_number: '1' }]);

    await service.generateCertificateNumber();

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT'),
      expect.any(Array),
    );
  });

  it('should generate a secure 64-character hex verification code', () => {
    const first = service.generateVerificationCode();
    const second = service.generateVerificationCode();

    expect(first).toHaveLength(64);
    expect(second).toHaveLength(64);
    expect(first).not.toBe(second);
    expect(/^[0-9a-f]{64}$/.test(first)).toBe(true);
    expect(/^[0-9a-f]{64}$/.test(second)).toBe(true);
  });

  it('should throw InternalServerErrorException when counter returns invalid value', async () => {
    dataSource.query.mockResolvedValue([{ last_number: 'invalid' }]);

    await expect(
      service.generateCertificateNumber(),
    ).rejects.toThrow('Unable to generate certificate number.');
  });
});
