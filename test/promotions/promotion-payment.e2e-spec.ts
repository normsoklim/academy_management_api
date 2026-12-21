import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  activatePromotion,
  authed,
  createE2eContext,
  createEnrollment,
  createPromotion,
  createStudent,
  cancelEnrollment,
  login,
  seedBaseData,
  verifyPayment,
  type E2eContext,
} from './helpers.js';

async function usageStatusFor(
  dataSource: E2eContext['dataSource'],
  enrollmentId: string,
): Promise<string | null> {
  const rows = await dataSource.query(
    `SELECT status FROM promotion_usages WHERE enrollment_id = $1`,
    [enrollmentId],
  );
  return rows.length ? (rows[0].status as string) : null;
}

async function enrollmentStatusFor(
  dataSource: E2eContext['dataSource'],
  enrollmentId: string,
): Promise<string | null> {
  const rows = await dataSource.query(
    `SELECT status FROM enrollments WHERE id = $1`,
    [enrollmentId],
  );
  return rows.length ? (rows[0].status as string) : null;
}

describe('Promotion payment integration (e2e)', () => {
  let ctx: E2eContext;
  let adminToken: string;
  let batchId: string;
  let courseId: string;

  beforeAll(async () => {
    ctx = await createE2eContext();
    const base = await seedBaseData(ctx.dataSource);
    batchId = base.batchId;
    courseId = base.courseId;
    adminToken = await login(ctx.http, base.admin.email, base.admin.password);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const eligibility = () => ({ courseIds: [courseId], batchIds: [batchId] });

  async function makePromo(code: string) {
    const id = await createPromotion(ctx.http, adminToken, {
      name: `Pay ${code}`,
      code,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 25,
      eligibility: eligibility(),
    });
    await activatePromotion(ctx.http, adminToken, id);
    return id;
  }

  it('applies the reserved usage and confirms the enrollment on successful payment', async () => {
    const code = `PAY_OK_${Date.now()}`;
    await makePromo(code);
    const student = await createStudent(ctx.dataSource, 'pay-ok');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RESERVED',
    );
    expect(await enrollmentStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'pending',
    );

    await verifyPayment(ctx.http, adminToken, created.paymentId!);

    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'APPLIED',
    );
    expect(await enrollmentStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'confirmed',
    );
  });

  it('keeps the reservation when a payment attempt fails so the student can retry', async () => {
    const code = `PAY_FAIL_${Date.now()}`;
    await makePromo(code);
    const student = await createStudent(ctx.dataSource, 'pay-fail');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RESERVED',
    );

    // A failed payment attempt must not release the reservation.
    await authed(ctx.http, adminToken)
      .patch(`/api/v1/payments/${created.paymentId}/reject`)
      .send({ reason: 'card declined' })
      .expect(200);

    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RESERVED',
    );
    // The enrollment remains pending and payable.
    expect(await enrollmentStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'pending',
    );
  });

  it('releases the reservation only when the unpaid enrollment is cancelled', async () => {
    const code = `PAY_CANCEL_${Date.now()}`;
    await makePromo(code);
    const student = await createStudent(ctx.dataSource, 'pay-cancel');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RESERVED',
    );

    await cancelEnrollment(ctx.http, adminToken, created.enrollmentId);
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RELEASED',
    );
  });

  it('flags a late payment after release for reconciliation instead of applying', async () => {
    const code = `PAY_LATE_${Date.now()}`;
    await makePromo(code);
    const student = await createStudent(ctx.dataSource, 'pay-late');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });
    await cancelEnrollment(ctx.http, adminToken, created.enrollmentId);
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RELEASED',
    );

    // Late success after release: must not silently become APPLIED.
    try {
      await verifyPayment(ctx.http, adminToken, created.paymentId!);
    } catch {
      // rejected outright is also acceptable
    }
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).not.toBe(
      'APPLIED',
    );
  });
});
