import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  activatePromotion,
  authed,
  createE2eContext,
  createPromotion,
  createQualifyingMembership,
  createStudent,
  grantRole,
  isoInFuture,
  isoInPast,
  login,
  seedBaseData,
  type E2eContext,
} from './helpers.js';

describe('Discount calculation (e2e)', () => {
  let ctx: E2eContext;
  let adminToken: string;
  let batchId: string;
  let courseId: string;
  let memberStudent: { userId: string; email: string; password: string; studentId: string };
  let memberToken: string;

  beforeAll(async () => {
    ctx = await createE2eContext();
    const base = await seedBaseData(ctx.dataSource);
    batchId = base.batchId;
    courseId = base.courseId;
    adminToken = await login(ctx.http, base.admin.email, base.admin.password);

    // A student with an active membership that includes the course-enrollment
    // benefit, plus the permission needed to call the preview endpoint.
    memberStudent = await createStudent(ctx.dataSource, 'discount-member');
    await grantRole(ctx.dataSource, memberStudent.userId, 'ACADEMIC_MANAGER');
    await createQualifyingMembership(ctx.dataSource, memberStudent.studentId);
    memberToken = await login(ctx.http, memberStudent.email, memberStudent.password);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const eligibility = () => ({ courseIds: [courseId], batchIds: [batchId] });

  async function previewAs(
    token: string,
    promoCode?: string,
    groupParticipantCount?: number,
  ) {
    const body: Record<string, unknown> = { batchId };
    if (promoCode) body.promoCode = promoCode;
    if (groupParticipantCount) body.groupParticipantCount = groupParticipantCount;

    const response = await authed(ctx.http, token)
      .post('/api/v1/promotions/preview')
      .send(body)
      .expect(200);

    return (response.body as { data: any }).data;
  }

  async function makePromotion(
    input: Parameters<typeof createPromotion>[2],
  ): Promise<string> {
    const id = await createPromotion(ctx.http, adminToken, input);
    await activatePromotion(ctx.http, adminToken, id);
    return id;
  }

  describe('selection rules', () => {
    it('returns the original price when there is no promotion or membership', async () => {
      const data = await previewAs(adminToken);
      expect(data.originalAmount).toBe('200.00');
      expect(data.discountAmount).toBe('0.00');
      expect(data.finalAmount).toBe('200.00');
      expect(data.promotionId).toBeNull();
    });

    it('applies the 10% membership discount when no promotion is eligible', async () => {
      const data = await previewAs(memberToken);
      expect(data.originalAmount).toBe('200.00');
      expect(data.discountAmount).toBe('20.00');
      expect(data.finalAmount).toBe('180.00');
      expect(data.discountSource).toBe('MEMBERSHIP');
      expect(data.promotionId).toBeNull();
    });

    it('selects a 15% promotion over the 10% membership discount', async () => {
      const code = `FIFTEEN_${Date.now()}`;
      await makePromotion({
        name: 'Fifteen',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 15,
        eligibility: eligibility(),
      });
      const data = await previewAs(memberToken, code);
      expect(data.discountAmount).toBe('30.00');
      expect(data.finalAmount).toBe('170.00');
      expect(data.discountSource).toBe('PROMOTION');
      expect(data.promotionCode).toBe(code);
    });

    it('selects membership when the promotion is only 5%', async () => {
      const code = `FIVE_${Date.now()}`;
      await makePromotion({
        name: 'Five',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 5,
        eligibility: eligibility(),
      });
      const data = await previewAs(memberToken, code);
      expect(data.discountAmount).toBe('20.00');
      expect(data.finalAmount).toBe('180.00');
      expect(data.discountSource).toBe('MEMBERSHIP');
    });

    it('selects a 50% promotion over a 20% group tier', async () => {
      const code = `FIFTY_${Date.now()}`;
      await makePromotion({
        name: 'Fifty',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, code, 4);
      expect(data.discountAmount).toBe('100.00');
      expect(data.finalAmount).toBe('100.00');
      expect(data.discountSource).toBe('PROMOTION');
    });

    it('breaks ties by higher priority', async () => {
      await makePromotion({
        name: 'High Priority',
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        priority: 100,
        eligibility: eligibility(),
      });
      await makePromotion({
        name: 'Low Priority',
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        priority: 1,
        eligibility: eligibility(),
      });

      // Both are automatic (no code); the higher priority must win.
      const data = await previewAs(adminToken);
      expect(data.discountAmount).toBe('40.00');
      expect(data.finalAmount).toBe('160.00');
    });

    it('rejects an expired promotion', async () => {
      const code = `EXPIRED_${Date.now()}`;
      await makePromotion({
        name: 'Expired',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        startAt: isoInPast(60),
        endAt: isoInPast(30),
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, code);
      expect(data.finalAmount).toBe('200.00');
      expect(data.promotionId).toBeNull();
    });

    it('rejects a promotion that has not started yet', async () => {
      const code = `SCHEDULED_${Date.now()}`;
      await makePromotion({
        name: 'Scheduled',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        startAt: isoInFuture(10),
        endAt: isoInFuture(60),
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, code);
      expect(data.finalAmount).toBe('200.00');
      expect(data.promotionId).toBeNull();
    });

    it('rejects an invalid promo code', async () => {
      const code = `VALID_${Date.now()}`;
      await makePromotion({
        name: 'Valid Coded',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, 'NOT_A_REAL_CODE');
      expect(data.finalAmount).toBe('200.00');
      expect(data.promotionId).toBeNull();
    });

    it('still evaluates an automatic promotion when a code is entered', async () => {
      await makePromotion({
        name: 'Automatic Big',
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        eligibility: eligibility(),
      });
      const codedCode = `WEAK_${Date.now()}`;
      await makePromotion({
        name: 'Weak Coded',
        code: codedCode,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 10,
        eligibility: eligibility(),
      });
      // Entering the weak coded code must still consider the automatic 50%.
      const data = await previewAs(adminToken, codedCode);
      expect(data.discountAmount).toBe('100.00');
      expect(data.finalAmount).toBe('100.00');
    });

    it('caps the final price at zero when the discount exceeds the price', async () => {
      const code = `OVER_${Date.now()}`;
      await makePromotion({
        name: 'Over Discount',
        code,
        type: 'FIXED_AMOUNT',
        discountType: 'FIXED_AMOUNT',
        discountValue: 250,
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, code);
      expect(data.finalAmount).toBe('0.00');
      expect(data.discountAmount).toBe('200.00');
    });

    it('does not apply a BOGO promotion whose rules are not finalized', async () => {
      const code = `BOGO_${Date.now()}`;
      await makePromotion({
        name: 'BOGO Disabled',
        code,
        type: 'BOGO',
        discountType: 'BOGO',
        eligibility: eligibility(),
      });
      const data = await previewAs(adminToken, code);
      // BOGO is disabled until free-seat rules are finalized.
      expect(data.finalAmount).toBe('200.00');
      expect(data.discountAmount).toBe('0.00');
    });
  });
});
