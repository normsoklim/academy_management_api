import { BadRequestException } from '@nestjs/common';

import type {
  PaymentProvider,
  PaymentProviderWebhookEvent,
} from './payment-provider.interface.js';

/**
 * Provider for manual payment flows (cash, bank transfer, other).
 *
 * Manual payments are confirmed by an authorized accountant through the
 * authenticated API (PATCH /payments/:id/verify), not through a provider
 * webhook. This provider exists so the webhook pipeline has a single entry
 * point and so manual flows can be recorded with the same audit trail.
 *
 * It never verifies a webhook signature (there is no provider to trust) and
 * rejects webhook events, because manual confirmations must go through the
 * authenticated, permission-checked verification endpoint.
 */
export class ManualPaymentProvider implements PaymentProvider {
  readonly name = 'manual';

  verifyWebhookSignature(
    _rawBody: Buffer,
    _signature: string | undefined,
    _secret: string,
  ): boolean {
    // Manual flows are confirmed via the authenticated API, not webhooks.
    return false;
  }

  parseWebhookEvent(_payload: unknown): PaymentProviderWebhookEvent {
    throw new BadRequestException(
      'Manual payments are confirmed through the authenticated verification endpoint, not webhooks.',
    );
  }
}