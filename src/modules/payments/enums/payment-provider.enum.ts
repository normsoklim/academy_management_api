/**
 * The payment provider (company/processor) that handled a payment.
 *
 * This is deliberately separate from PaymentMethod (the channel the customer
 * used): the same channel can be served by different providers. For example,
 * KHQR can be processed by ABA PayWay or by a direct Bakong integration, and
 * both should be distinguishable in reporting and reconciliation.
 *
 *   method=khqr  + provider=aba_payway  -> KHQR through ABA PayWay
 *   method=khqr  + provider=bakong      -> direct Bakong KHQR
 *   method=cash  + provider=manual      -> cash recorded by staff
 */
export enum PaymentProvider {
  ABA_PAYWAY = 'aba_payway',
  BAKONG = 'bakong',
  MANUAL = 'manual',
}