import { PaymentProviderRegistry } from './payment-provider.registry.js';
import { AbaPaywayProvider } from './aba-payway.provider.js';
import { BakongPaymentProvider } from './bakong-payment.provider.js';
import { ManualPaymentProvider } from './manual-payment.provider.js';

function buildProvider(name: string) {
  return {
    name,
    verifyWebhookSignature: vi.fn().mockReturnValue(true),
    parseWebhookEvent: vi.fn(),
  } as unknown as AbaPaywayProvider;
}

describe('PaymentProviderRegistry', () => {
  let registry: PaymentProviderRegistry;

  beforeEach(() => {
    const aba = buildProvider('aba_payway');
    const bakong = buildProvider('bakong');
    const manual = buildProvider('manual');
    registry = new PaymentProviderRegistry(
      aba as unknown as AbaPaywayProvider,
      bakong as unknown as BakongPaymentProvider,
      manual as unknown as ManualPaymentProvider,
    );
  });

  it('registers all three providers by name', () => {
    expect(registry.get('aba_payway')).toBeDefined();
    expect(registry.get('bakong')).toBeDefined();
    expect(registry.get('manual')).toBeDefined();
  });

  it('resolves providers case-insensitively', () => {
    expect(registry.get('ABA_PAYWAY')).toBeDefined();
    expect(registry.get('Bakong')).toBeDefined();
    expect(registry.get('MANUAL')).toBeDefined();
  });

  it('returns undefined for an unknown provider', () => {
    expect(registry.get('stripe')).toBeUndefined();
    expect(registry.get('')).toBeUndefined();
  });
});