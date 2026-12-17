/**
 * Contract that every payment provider (Bakong, bank gateway, etc.) must
 * implement so the webhook pipeline can verify signatures and normalize
 * provider events without knowing provider-specific details.
 */

export type PaymentProviderEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.cancelled';

export interface PaymentProviderWebhookEvent {
  /** Stable provider identifier, e.g. "bakong". */
  provider: string;

  /** Provider's unique event identifier, used for idempotency. */
  providerEventId: string;

  /** Normalized outcome of the provider event. */
  eventType: PaymentProviderEventType;

  /** Provider transaction reference that matches a Payment.transactionReference. */
  transactionReference: string;

  /** Amount in decimal string form (e.g. "50.00"). */
  amount: string;

  /** ISO 4217 currency code (e.g. "USD", "KHR"). */
  currency: string;

  /** Provider timestamp of the event, if available. */
  occurredAt?: string | null;

  /** Opaque provider payload retained for auditing/debugging. */
  raw: Record<string, unknown>;
}

export interface PaymentProvider {
  /** Stable provider identifier. */
  readonly name: string;

  /**
   * Verifies the provider's webhook signature over the raw request body.
   * Returns false when the signature is missing or invalid.
   */
  verifyWebhookSignature(
    rawBody: Buffer,
    signature: string | undefined,
    secret: string,
  ): boolean;

  /**
   * Normalizes a provider webhook payload into a provider-agnostic event.
   * Throws when the payload cannot be parsed or is malformed.
   */
  parseWebhookEvent(payload: unknown): PaymentProviderWebhookEvent;
}