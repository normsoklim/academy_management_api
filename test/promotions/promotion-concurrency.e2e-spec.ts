import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  activatePromotion,
  authed,
  createE2eContext,
  createPromotion,
  createStudent,
  login,
  seedBaseData,
  type E2eContext,
} from './helpers.js';

/**
 * Concurrency proof for PostgreSQL row locking.
 *
 * A promotion with a usage limit of 1 and zero consumed slots is raced by two
 * concurrent enrollment requests. Exactly one must win the reservation; the
 * other must be rejected. The final usage count must be 1 of 1.
 *
 * This test requires a real PostgreSQL database (SQLite or mocked repositories
 * cannot prove pessimistic row-locking behavior).
 */
describe('Promotion usage concurrency (e2e, real PostgreSQL)', () => {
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

  function usageCountSync(promotionId: string): Promise<number> {
    return ctx.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM promotion_usages
       WHERE promotion_id = $1 AND status IN ('RESERVED','APPLIED')`,
      [promotionId],
    ).then((rows: { count: number }[]) => rows[0].count as number);
  }

  it('lets exactly one of two concurrent enrollments reserve the last slot', async () => {
    const code = `CONCUR_${Date.now()}`;
    const promotionId = await createPromotion(ctx.http, adminToken, {
      name: 'Concurrency',
      code,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      usageLimit: 1,
      eligibility: eligibility(),
    });
    await activatePromotion(ctx.http, adminToken, promotionId);

    const s1 = await createStudent(ctx.dataSource, 'concurrency-a');
    const s2 = await createStudent(ctx.dataSource, 'concurrency-b');

    const enroll = (studentId: string) =>
      authed(ctx.http, adminToken)
        .post('/api/v1/enrollments')
        .send({ studentId, batchId, promoCode: code });

    const results = await Promise.allSettled([enroll(s1.studentId), enroll(s2.studentId)]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // The loser must be rejected because the promotion is exhausted.
    const rejection = rejected[0] as PromiseRejectedResult;
    expect(rejection.reason).toBeDefined();

    // Exactly one reservation consumes the available slot.
    expect(await usageCountSync(promotionId)).toBe(1);
  });
});
