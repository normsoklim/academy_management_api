import { Injectable } from '@nestjs/common';

import type { PaymentProvider } from './payment-provider.interface.js';
import { AbaPaywayProvider } from './aba-payway.provider.js';
import { BakongPaymentProvider } from './bakong-payment.provider.js';
import { ManualPaymentProvider } from './manual-payment.provider.js';

/**
 * Resolves a provider by its stable name. Adding a new provider means
 * registering it here and wiring it into PaymentsModule.
 */
@Injectable()
export class PaymentProviderRegistry {
  private readonly providers = new Map<string, PaymentProvider>();

  constructor(
    abaPayway: AbaPaywayProvider,
    bakong: BakongPaymentProvider,
    manual: ManualPaymentProvider,
  ) {
    this.providers.set(abaPayway.name, abaPayway);
    this.providers.set(bakong.name, bakong);
    this.providers.set(manual.name, manual);
  }

  get(name: string): PaymentProvider | undefined {
    return this.providers.get(name.toLowerCase());
  }
}