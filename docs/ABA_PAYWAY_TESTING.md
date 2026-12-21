# ABA PayWay Integration Testing Guide

## Prerequisites

1. **ABA PayWay Sandbox Account**
   - Merchant ID: `ec482401`
   - API Key: Obtain from ABA PayWay developer portal
   - Sandbox URL: `https://checkout-sandbox.payway.com.kh`

2. **Environment Configuration**
   Add the following to your `.env` file:

   ```env
   ABA_PAYWAY_ENV=sandbox
   ABA_PAYWAY_MERCHANT_ID=ec482401
   ABA_PAYWAY_API_KEY=your_actual_api_key_here
   ABA_PAYWAY_BASE_URL=https://checkout-sandbox.payway.com.kh
   ABA_PAYWAY_PURCHASE_URL=/api/payment-gateway/v1/payments/purchase
   ABA_PAYWAY_CHECK_URL=/api/payment-gateway/v1/payments/check-transaction-2
   ABA_PAYWAY_SUCCESS_URL=http://localhost:3000/payment/success
   ABA_PAYWAY_CANCEL_URL=http://localhost:3000/payment/cancel
   ABA_PAYWAY_CALLBACK_URL=http://localhost:4000/api/v1/payments/payway/callback
   ```

3. **Database Setup**
   - Ensure PostgreSQL is running
   - Run migrations: `npm run migration:run`

## Unit Tests

Run the unit tests for the new services:

```bash
# Test HMAC SHA-512 signing service
npm test -- payway-hash.service.spec.ts

# Test verification service
npm test -- payway-verification.service.spec.ts

# Run all payment tests
npm test -- payments
```

## Manual Integration Testing

### Step 1: Create Test Data

First, create a test student and enrollment:

```bash
# Using curl or Postman
POST http://localhost:4000/api/v1/students
Authorization: Bearer <your_jwt_token>
Content-Type: application/json

{
  "firstName": "Test",
  "lastName": "Student",
  "email": "test@example.com",
  "phone": "012345678"
}
```

Create an enrollment for the student:

```bash
POST http://localhost:4000/api/v1/enrollments
Authorization: Bearer <your_jwt_token>
Content-Type: application/json

{
  "studentId": "<student_uuid>",
  "batchId": "<batch_uuid>"
}
```

Create an invoice for the enrollment:

```bash
POST http://localhost:4000/api/v1/invoices
Authorization: Bearer <your_jwt_token>
Content-Type: application/json

{
  "enrollmentId": "<enrollment_uuid>",
  "items": [
    {
      "description": "Course Fee",
      "amount": "150.00",
      "currency": "USD"
    }
  ]
}
```

### Step 2: Initiate PayWay Checkout

```bash
POST http://localhost:4000/api/v1/payments/payway/initiate
Authorization: Bearer <your_jwt_token>
Content-Type: application/json

{
  "invoiceId": "<invoice_uuid>",
  "amount": "150.00",
  "method": "khqr",
  "paymentOption": "abapay_khqr",
  "firstname": "Test",
  "lastname": "Student",
  "email": "test@example.com",
  "phone": "012345678",
  "returnUrl": "http://localhost:3000/payment/success",
  "cancelUrl": "http://localhost:3000/payment/cancel"
}
```

**Expected Response:**

```json
{
  "paymentId": "<payment_uuid>",
  "paymentNumber": "PAY-2026-000001",
  "status": "pending",
  "transactionReference": "<payway_transaction_id>",
  "checkoutUrl": "https://checkout-sandbox.payway.com.kh/...",
  "alreadyInitiated": false
}
```

### Step 3: Complete Payment in Sandbox

1. Open the `checkoutUrl` in your browser
2. Select a payment method (ABA PAY, KHQR, or Card)
3. Complete the test payment using sandbox credentials
4. You will be redirected to your `returnUrl`

### Step 4: Verify Payment Status

```bash
GET http://localhost:4000/api/v1/payments/<payment_id>/status
Authorization: Bearer <your_jwt_token>
```

**Expected Response (after callback):**

```json
{
  "paymentId": "<payment_uuid>",
  "paymentNumber": "PAY-2026-000001",
  "status": "succeeded",
  "amount": "150.00",
  "currency": "USD",
  "method": "khqr",
  "provider": "aba_payway",
  "transactionReference": "<payway_transaction_id>",
  "verifiedAt": "2026-12-18T01:23:45.000Z"
}
```

### Step 5: Manual Transaction Verification

```bash
POST http://localhost:4000/api/v1/payments/<payment_id>/verify
Authorization: Bearer <your_jwt_token>
```

**Expected Response:**

```json
{
  "paymentId": "<payment_uuid>",
  "paymentNumber": "PAY-2026-000001",
  "verification": {
    "status": "success",
    "tran_id": "<payway_transaction_id>",
    "amount": "150.00",
    "currency": "USD",
    "description": "<bank_reference>"
  }
}
```

## Testing Callback Endpoint

Since ABA PayWay sandbox may not send real callbacks during testing, you can simulate a callback:

```bash
POST http://localhost:4000/api/v1/payments/payway/callback
Content-Type: application/json

{
  "tran_id": "<payway_transaction_id>",
  "payway_id": "<payway_transaction_id>",
  "amount": "150.00",
  "currency": "USD",
  "status": "success",
  "description": "BANK-REF-12345",
  "paid_at": "2026-12-18T01:23:45.000Z",
  "req_time": "1703000000",
  "hash": "<computed_hmac_sha512_hash>"
}
```

**Note:** The hash must be computed using HMAC SHA-512 over `req_time + merchant_id + tran_id` with your API key.

## Testing KHQR Option

To test KHQR specifically, use `paymentOption: "abapay_khqr"` in the initiate request:

```json
{
  "invoiceId": "<invoice_uuid>",
  "amount": "150.00",
  "method": "khqr",
  "paymentOption": "abapay_khqr",
  "firstname": "Test",
  "lastname": "Student",
  "email": "test@example.com",
  "phone": "012345678"
}
```

The response will include QR code data instead of a hosted checkout URL.

## Testing ABA Mobile Deeplink

Use `paymentOption: "abapay_khqr_deeplink"`:

```json
{
  "invoiceId": "<invoice_uuid>",
  "amount": "150.00",
  "method": "khqr",
  "paymentOption": "abapay_khqr_deeplink",
  "firstname": "Test",
  "lastname": "Student",
  "email": "test@example.com",
  "phone": "012345678"
}
```

## Common Issues and Solutions

### 1. Configuration Error

**Error:** `PayWay configuration is incomplete.`

**Solution:** Ensure all environment variables are set in `.env` file.

### 2. Signature Verification Failed

**Error:** `Invalid webhook signature.`

**Solution:** 
- Verify `ABA_PAYWAY_API_KEY` is correct
- Check that the hash is computed correctly: `req_time + merchant_id + tran_id`
- Ensure HMAC SHA-512 is used (not RSA-SHA256)

### 3. Payment Not Found

**Error:** `unknown_transaction_reference`

**Solution:** 
- Verify the `tran_id` from PayWay matches the `transactionReference` in your database
- Check that the payment was created successfully before the callback

### 4. Transaction Verification Timeout

**Error:** `PayWay check transaction failed with status 408`

**Solution:**
- Check network connectivity to PayWay sandbox
- Verify the sandbox URL is correct
- Try again after a few seconds

## Security Checklist

Before going to production:

- [ ] Replace sandbox credentials with production credentials
- [ ] Update `ABA_PAYWAY_BASE_URL` to production URL
- [ ] Set `ABA_PAYWAY_ENV=production`
- [ ] Ensure `ABA_PAYWAY_API_KEY` is kept secret (use environment variables, never commit to git)
- [ ] Configure proper callback URL (HTTPS required for production)
- [ ] Test with real payment amounts (small amounts first)
- [ ] Verify idempotency protection works (retry same payment)
- [ ] Test failure scenarios (cancelled payments, failed transactions)
- [ ] Verify receipt generation works correctly
- [ ] Check enrollment balance updates after successful payment

## Monitoring

Monitor these metrics in production:

- Payment initiation success rate
- Callback processing success rate
- Transaction verification success rate
- Average time from initiation to payment completion
- Failed payment reasons (insufficient funds, cancelled, etc.)

## Logs

Check logs for:

```bash
# View payment-related logs
npm run start:dev | grep -i payment

# View PayWay-specific logs
npm run start:dev | grep -i payway
```

Key log messages to watch for:
- `PayWay checkout initiated`
- `Transaction <tran_id> verified with status: <status>`
- `Payment <paymentNumber> confirmed`
- `PayWay checkout initiation failed`
