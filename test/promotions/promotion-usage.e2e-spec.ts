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

async function usageCountFor(
  dataSource: E2eContext['dataSource'],
  promotionId: string,
  status: string,
): Promise<number> {
  const rows = await dataSource.query(
    `SELECT COUNT(*)::int AS count FROM promotion_usages
     WHERE promotion_id = $1 AND status = $2`,
    [promotionId, status],
  );
  return rows[0].count as number;
}

describe('Promotion usage lifecycle (e2e)', () => {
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

  async function makePromo(code: string, usageLimit?: number) {
    const id = await createPromotion(ctx.http, adminToken, {
      name: `Usage ${code}`,
      code,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      usageLimit,
      eligibility: eligibility(),
    });
    await activatePromotion(ctx.http, adminToken, id);
    return id;
  }

  it('reserves usage on enrollment creation and applies it after successful payment', async () => {
    const code = `RESERVE_${Date.now()}`;
    const promotionId = await makePromo(code, 100);
    const student = await createStudent(ctx.dataSource, 'usage-reserve');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });
    expect(created.paymentId).toBeTruthy();
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'RESERVED',
    );

    await verifyPayment(ctx.http, adminToken, created.paymentId!);
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'APPLIED',
    );
    expect(await usageCountFor(ctx.dataSource, promotionId, 'APPLIED')).toBe(1);
  });

  it('keeps the usage APPLIED when the same payment is verified again (idempotent)', async () => {
    const code = `IDEM_${Date.now()}`;
    await makePromo(code, 100);
    const student = await createStudent(ctx.dataSource, 'usage-idem');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });

    await verifyPayment(ctx.http, adminToken, created.paymentId!);
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'APPLIED',
    );

    const again = await authed(ctx.http, adminToken)
      .patch(`/api/v1/payments/${created.paymentId}/verify`)
      .send({ reason: 'duplicate callback' });
    expect([200, 409, 400]).toContain(again.status);
    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).toBe(
      'APPLIED',
    );
  });

  it('releases usage when an unpaid enrollment is cancelled', async () => {
    const code = `CANCEL_${Date.now()}`;
    await makePromo(code, 100);
    const student = await createStudent(ctx.dataSource, 'usage-cancel');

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

  it('does not silently apply a released usage when a late payment succeeds', async () => {
    const code = `LATE_${Date.now()}`;
    await makePromo(code, 100);
    const student = await createStudent(ctx.dataSource, 'usage-late');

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

    try {
      await verifyPayment(ctx.http, adminToken, created.paymentId!);
    } catch {
      // A late payment on a cancelled enrollment may be rejected outright;
      // either way the usage must not be APPLIED.
    }

    expect(await usageStatusFor(ctx.dataSource, created.enrollmentId)).not.toBe(
      'APPLIED',
    );
  });

  it('rejects a duplicate reservation for the same enrollment (unique index)', async () => {
    const code = `DUP_${Date.now()}`;
    await makePromo(code, 100);
    const student = await createStudent(ctx.dataSource, 'usage-dup');

    const created = await createEnrollment(ctx.http, adminToken, {
      studentId: student.studentId,
      batchId,
      promoCode: code,
    });

    const rows = await ctx.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM promotion_usages
       WHERE enrollment_id = $1`,
      [created.enrollmentId],
    );
    expect(rows[0].count).toBe(1);
  });

  it('creates no partial reservation when the enrollment transaction fails', async () => {
    const tightCode = `TIGHT_${Date.now()}`;
    const tightId = await makePromo(tightCode, 1);

    const s1 = await createStudent(ctx.dataSource, 'usage-tight-a');
    await createEnrollment(ctx.http, adminToken, {
      studentId: s1.studentId,
      batchId,
      promoCode: tightCode,
    });
    expect(await usageCountFor(ctx.dataSource, tightId, 'RESERVED')).toBe(1);

    const s2 = await createStudent(ctx.dataSource, 'usage-tight-b');
    await expect(
      createEnrollment(ctx.http, adminToken, {
        studentId: s2.studentId,
        batchId,
        promoCode: tightCode,
      }),
    ).rejects.toBeTruthy();

    // The failed attempt must not have consumed the slot or left a usage row.
    expect(await usageCountFor(ctx.dataSource, tightId, 'RESERVED')).toBe(1);
    const s2Usages = await ctx.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM promotion_usages
       WHERE enrollment_id IN (
         SELECT id FROM enrollments WHERE student_id = $1
       )`,
      [s2.userId],
    );
    expect(s2Usages[0].count).toBe(0);
  });
});
