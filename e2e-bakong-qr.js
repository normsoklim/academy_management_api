// End-to-end test for the Bakong KHQR QR generation + webhook simulation flow.
// Exercises: login -> list enrollments -> create Bakong payment -> generate QR
// -> simulate success/failed/cancelled -> verify status transitions.
import { BakongKHQR } from 'bakong-khqr';

const BASE = 'http://localhost:4000/api/v1';

let passed = 0;
let failed = 0;

function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log('  PASS: ' + name);
  } else {
    failed++;
    console.log('  FAIL: ' + name + (extra ? ' -> ' + extra : ''));
  }
}

async function req(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {
    json = null;
  }
  return { status: res.status, json };
}

function unwrap(res) {
  return res.json && res.json.hasOwnProperty('data') ? res.json.data : res.json;
}

async function main() {
  console.log('\n=== Bakong KHQR e2e ===');

  // 1. Login
  const login = await req('POST', '/auth/login', null, {
    email: 'admin@aa-ams.test',
    password: 'AdminPass123!',
  });
  const token = unwrap(login) && unwrap(login).accessToken;
  check('login returns accessToken', !!token, login.status);
  if (!token) {
    console.log('Cannot continue without token.');
    process.exit(1);
  }

  // 2. Pick three enrollments that still have available balance >= 10.00 so the
  //    balance check passes and the test is idempotent across runs.
  const toList = (res) => {
    const d = unwrap(res);
    if (Array.isArray(d)) return d;
    if (d && Array.isArray(d.items)) return d.items;
    if (d && d.data && Array.isArray(d.data)) return d.data;
    if (d && d.data && Array.isArray(d.data.items)) return d.data.items;
    return [];
  };
  const enrollments = toList(await req('GET', '/enrollments?limit=20', token));
  check('found enrollments', enrollments.length > 0, 'count=' + enrollments.length);
  const AMT = '10.00';
  const balanced = [];
  for (const e of enrollments) {
    if (balanced.length >= 3) break;
    const b = await req('GET', '/payments/balance/' + e.id, token);
    const bd = unwrap(b);
    const avail = bd && bd.availableForNewPayment != null ? parseFloat(bd.availableForNewPayment) : 0;
    if (b.status === 200 && avail >= parseFloat(AMT)) {
      balanced.push(e.id);
      console.log('  balanced enrollment', e.id, 'available=' + bd.availableForNewPayment, 'final=' + bd.finalPrice);
    }
  }
  check('found 3 enrollments with balance', balanced.length === 3, 'got=' + balanced.length);
  if (balanced.length < 3) {
    console.log('Need 3 enrollments with available balance >= ' + AMT + '; aborting.');
    process.exit(1);
  }
  const enrollmentId = balanced[0];
  const enrollmentId2 = balanced[1];
  const enrollmentId3 = balanced[2];
  console.log('  enrollmentIds:', enrollmentId, enrollmentId2, enrollmentId3);

  const AMT1 = AMT;
  const AMT2 = AMT;
  const AMT3 = AMT;

  // 3. Create a Bakong payment
  const create = await req('POST', '/payments', token, {
    enrollmentId,
    amount: AMT1,
    method: 'khqr',
    provider: 'bakong',
  });
  const payment = unwrap(create);
  check('create Bakong payment (201/200)', create.status === 200 || create.status === 201, create.status);
  check('payment provider=bakong', payment && payment.provider === 'bakong', payment && payment.provider);
  check('payment method=khqr', payment && payment.method === 'khqr', payment && payment.method);
  check('payment status=pending', payment && payment.status === 'pending', payment && payment.status);
  const paymentId = payment && payment.id;
  if (!paymentId) {
    console.log('No payment id; aborting.');
    process.exit(1);
  }
  console.log('  paymentId:', paymentId, 'number:', payment && payment.paymentNumber);

  // 4. Generate QR
  const qr = await req('POST', '/payments/bakong/qr', token, { paymentId });
  const qrData = unwrap(qr);
  check('generate QR (200/201)', qr.status === 200 || qr.status === 201, qr.status);
  check('QR has qrImage (data URL)', !!(qrData && qrData.qrImage && qrData.qrImage.startsWith('data:image/png')), qrData && (qrData.qrImage || '').slice(0, 30));
  check('QR has qrString', !!(qrData && qrData.qrString && qrData.qrString.length > 0));
  check('qrString is EMVCo KHQR (starts 000201)', !!(qrData && qrData.qrString && qrData.qrString.startsWith('000201')), qrData && (qrData.qrString || '').slice(0, 12));
  check('qrString ends with CRC16 tag 6304', !!(qrData && /6304[A-Fa-f0-9]{4}$/.test(qrData.qrString || '')), qrData && (qrData.qrString || '').slice(-8));
  check('qrString passes BakongKHQR.verify', !!(qrData && qrData.qrString && BakongKHQR.verify(qrData.qrString).isValid));
  check('QR has md5 (32 hex)', !!(qrData && /^[a-f0-9]{32}$/i.test(qrData.md5 || '')), qrData && qrData.md5);
  check('QR has transactionId', !!(qrData && qrData.transactionId));
  check('QR has expiresAt', !!(qrData && qrData.expiresAt));
  check('QR amount matches', qrData && qrData.amount === AMT1, qrData && qrData.amount);
  console.log('  qrString:', qrData && qrData.qrString);
  console.log('  md5:', qrData && qrData.md5);
  console.log('  expiresAt:', qrData && qrData.expiresAt);

  // 5. Simulate success
  const simOk = await req('POST', '/payments/bakong/simulate-webhook', token, {
    paymentId,
    eventType: 'success',
  });
  const simOkData = unwrap(simOk);
  check('simulate success (200/201)', simOk.status === 200 || simOk.status === 201, simOk.status);
  check('payment now succeeded', simOkData && simOkData.status === 'succeeded', simOkData && simOkData.status);

  // 6. Verify via GET
  const getOk = await req('GET', '/payments/' + paymentId, token);
  const getOkData = unwrap(getOk);
  check('GET payment status=succeeded', getOkData && getOkData.status === 'succeeded', getOkData && getOkData.status);

  // 7. Create a second payment, simulate failed
  const create2 = await req('POST', '/payments', token, {
    enrollmentId: enrollmentId2,
    amount: AMT2,
    method: 'khqr',
    provider: 'bakong',
  });
  const p2 = unwrap(create2);
  check('create second payment', !!p2 && p2.id, create2.status);
  // Generate a QR first so the payment has a transaction reference (real flow).
  const qr2 = await req('POST', '/payments/bakong/qr', token, { paymentId: p2.id });
  check('generate QR for payment2', qr2.status === 200 || qr2.status === 201, qr2.status);
  const simFail = await req('POST', '/payments/bakong/simulate-webhook', token, {
    paymentId: p2.id,
    eventType: 'failed',
  });
  const simFailData = unwrap(simFail);
  check('simulate failed (200/201)', simFail.status === 200 || simFail.status === 201, simFail.status);
  check('payment2 now failed', simFailData && simFailData.status === 'failed', simFailData && simFailData.status);

  // 8. Create a third payment, simulate cancelled
  const create3 = await req('POST', '/payments', token, {
    enrollmentId: enrollmentId3,
    amount: AMT3,
    method: 'khqr',
    provider: 'bakong',
  });
  const p3 = unwrap(create3);
  check('create third payment', !!p3 && p3.id, create3.status);
  const qr3 = await req('POST', '/payments/bakong/qr', token, { paymentId: p3.id });
  check('generate QR for payment3', qr3.status === 200 || qr3.status === 201, qr3.status);
  const simCancel = await req('POST', '/payments/bakong/simulate-webhook', token, {
    paymentId: p3.id,
    eventType: 'cancelled',
  });
  const simCancelData = unwrap(simCancel);
  check('simulate cancelled (200/201)', simCancel.status === 200 || simCancel.status === 201, simCancel.status);
  check('payment3 now cancelled', simCancelData && simCancelData.status === 'cancelled', simCancelData && simCancelData.status);

  // 9. Idempotency: re-simulate success on a succeeded payment should not double-confirm
  const simAgain = await req('POST', '/payments/bakong/simulate-webhook', token, {
    paymentId,
    eventType: 'success',
  });
  check('re-simulate success still 200/201', simAgain.status === 200 || simAgain.status === 201, simAgain.status);

  console.log('\n=== Result: ' + passed + ' passed, ' + failed + ' failed ===');
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('ERROR:', e);
  process.exit(1);
});