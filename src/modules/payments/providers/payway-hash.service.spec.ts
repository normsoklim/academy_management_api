import { PaywayHashService } from './payway-hash.service.js';

describe('PaywayHashService', () => {
  let service: PaywayHashService;

  beforeEach(() => {
    service = new PaywayHashService();
  });

  const baseFields = {
    req_time: '1703000000',
    merchant_id: 'ec482401',
    tran_id: 'PAY-2026-000001',
    amount: '150.00',
    currency: 'USD',
  };

  describe('generatePurchaseHash', () => {
    it('generates consistent HMAC SHA-512 hash for purchase', () => {
      const hash1 = service.generatePurchaseHash(baseFields, 'test-api-key-12345');
      const hash2 = service.generatePurchaseHash(baseFields, 'test-api-key-12345');

      expect(hash1).toBe(hash2);
      // Base64-encoded SHA-512 digest is 88 characters (86 + '==')
      expect(hash1).toHaveLength(88);
    });

    it('generates different hashes for different inputs', () => {
      const hash1 = service.generatePurchaseHash(baseFields, 'test-api-key-12345');
      const hash2 = service.generatePurchaseHash(
        { ...baseFields, tran_id: 'PAY-2026-000002' },
        'test-api-key-12345',
      );

      expect(hash1).not.toBe(hash2);
    });

    it('generates different hashes for different API keys', () => {
      const hash1 = service.generatePurchaseHash(baseFields, 'api-key-1');
      const hash2 = service.generatePurchaseHash(baseFields, 'api-key-2');

      expect(hash1).not.toBe(hash2);
    });

    it('includes optional fields in the hash', () => {
      const withoutOptional = service.generatePurchaseHash(
        baseFields,
        'test-api-key-12345',
      );
      const withOptional = service.generatePurchaseHash(
        {
          ...baseFields,
          firstname: 'Test',
          lastname: 'Student',
          payment_option: 'abapay_khqr',
        },
        'test-api-key-12345',
      );

      expect(withoutOptional).not.toBe(withOptional);
    });
  });

  describe('generateCheckHash', () => {
    it('generates consistent HMAC SHA-512 hash for check transaction', () => {
      const hash1 = service.generateCheckHash(
        '1703000000',
        'ec482401',
        'PAY-2026-000001',
        'test-api-key-12345',
      );
      const hash2 = service.generateCheckHash(
        '1703000000',
        'ec482401',
        'PAY-2026-000001',
        'test-api-key-12345',
      );

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(88);
    });

    it('generates different hashes for different transaction IDs', () => {
      const hash1 = service.generateCheckHash(
        '1703000000',
        'ec482401',
        'PAY-2026-000001',
        'test-api-key-12345',
      );
      const hash2 = service.generateCheckHash(
        '1703000000',
        'ec482401',
        'PAY-2026-000002',
        'test-api-key-12345',
      );

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('hash format', () => {
    it('returns a Base64-encoded digest for purchase', () => {
      const hash = service.generatePurchaseHash(baseFields, 'test-api-key-12345');

      expect(hash).toBeTruthy();
      expect(/^[A-Za-z0-9+/]+={0,2}$/.test(hash)).toBe(true);
    });

    it('returns a Base64-encoded digest for check transaction', () => {
      const hash = service.generateCheckHash(
        '1703000000',
        'ec482401',
        'PAY-2026-000001',
        'test-api-key-12345',
      );

      expect(hash).toBeTruthy();
      expect(/^[A-Za-z0-9+/]+={0,2}$/.test(hash)).toBe(true);
    });
  });
});
