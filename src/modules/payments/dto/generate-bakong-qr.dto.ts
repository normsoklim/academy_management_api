import { IsUUID } from 'class-validator';

/**
 * Request body for generating a KHQR code for an existing pending Bakong
 * payment.
 *
 * The payment must already exist (created via POST /api/v1/payments with
 * method=khqr and provider=bakong) and still be PENDING/PROCESSING. The
 * service derives the amount, currency and transaction reference from the
 * stored payment so the QR always matches the authoritative record.
 */
export class GenerateBakongQrDto {
  @IsUUID()
  paymentId: string;
}