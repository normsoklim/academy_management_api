import { IsEnum, IsUUID } from 'class-validator';

/**
 * Event types the test UI can simulate for a Bakong payment.
 *
 * These map to the normalized provider event types used by the webhook
 * pipeline (`payment.succeeded` / `payment.failed` / `payment.cancelled`).
 */
export enum BakongSimulatedEventType {
  SUCCESS = 'success',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

/**
 * Request body for the test-only Bakong webhook simulation endpoint.
 *
 * The endpoint signs a webhook payload with `BAKONG_WEBHOOK_SECRET` and feeds
 * it through the real webhook pipeline (signature verification -> event
 * parsing -> payment confirmation/failure), so the UI exercises the same code
 * path as a genuine Bakong callback.
 */
export class SimulateBakongWebhookDto {
  @IsUUID()
  paymentId: string;

  @IsEnum(BakongSimulatedEventType)
  eventType: BakongSimulatedEventType;
}
