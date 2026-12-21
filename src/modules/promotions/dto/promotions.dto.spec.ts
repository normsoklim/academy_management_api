import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { DiscountType } from '../enums/discount-type.enum.js';
import { PromotionType } from '../enums/promotion-type.enum.js';
import { CreatePromotionDto } from './create-promotion.dto.js';
import { PreviewDiscountDto } from './preview-discount.dto.js';
import { UpdatePromotionDto } from './update-promotion.dto.js';

const COURSE_ID = '3f1c2a9e-7b4d-4c1a-9f2e-1a2b3c4d5e6f';
const BATCH_ID = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';

const validEarlyBird = {
  name: 'Early Bird 20%',
  type: PromotionType.EARLY_BIRD,
  discountType: DiscountType.PERCENTAGE,
  discountValue: 20,
  startAt: '2026-01-01T00:00:00.000Z',
  endAt: '2026-01-31T23:59:59.000Z',
};

async function validateCreate(payload: Record<string, unknown>) {
  const dto = plainToInstance(CreatePromotionDto, payload);
  return validate(dto, { whitelist: true, forbidNonWhitelisted: true });
}

function fieldsWithErrors(errors: Awaited<ReturnType<typeof validate>>) {
  return errors.map((error) => error.property);
}

describe('Promotion DTO validation', () => {
  it('accepts a valid 20% early-bird promotion', async () => {
    const errors = await validateCreate(validEarlyBird);

    expect(errors).toHaveLength(0);
  });

  it('accepts a valid fixed-amount promotion', async () => {
    const errors = await validateCreate({
      name: 'Fixed $10 off',
      type: PromotionType.FIXED_AMOUNT,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 10,
      currency: 'usd',
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects an empty promotion name', async () => {
    const errors = await validateCreate({ ...validEarlyBird, name: '' });

    expect(fieldsWithErrors(errors)).toContain('name');
  });

  it('rejects a percentage discount above 100', async () => {
    const errors = await validateCreate({
      ...validEarlyBird,
      discountValue: 150,
    });

    expect(fieldsWithErrors(errors)).toContain('discountValue');
  });

  it('rejects an end date before the start date', async () => {
    const errors = await validateCreate({
      ...validEarlyBird,
      startAt: '2026-02-01T00:00:00.000Z',
      endAt: '2026-01-01T00:00:00.000Z',
    });

    expect(fieldsWithErrors(errors)).toContain('endAt');
  });

  it('rejects an invalid course UUID', async () => {
    const errors = await validateCreate({
      ...validEarlyBird,
      eligibility: { courseIds: ['not-a-uuid'] },
    });

    expect(fieldsWithErrors(errors)).toContain('eligibility');
  });

  it('rejects duplicate course IDs', async () => {
    const errors = await validateCreate({
      ...validEarlyBird,
      eligibility: { courseIds: [COURSE_ID, COURSE_ID] },
    });

    expect(fieldsWithErrors(errors)).toContain('eligibility');
  });

  it('rejects a group tier with a minimum below 2', async () => {
    const errors = await validateCreate({
      name: 'Group discount',
      type: PromotionType.GROUP,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
      groupTiers: [
        {
          minParticipants: 0,
          discountType: DiscountType.PERCENTAGE,
          discountValue: 5,
        },
      ],
    });

    expect(fieldsWithErrors(errors)).toContain('groupTiers');
  });

  it('requires at least one group tier for GROUP promotions', async () => {
    const errors = await validateCreate({
      name: 'Group discount',
      type: PromotionType.GROUP,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(fieldsWithErrors(errors)).toContain('groupTiers');
  });

  it('accepts a GROUP promotion without a top-level discountType', async () => {
    const errors = await validateCreate({
      name: 'Group discount',
      type: PromotionType.GROUP,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
      groupTiers: [
        {
          minParticipants: 3,
          maxParticipants: 5,
          discountType: DiscountType.PERCENTAGE,
          discountValue: 5,
        },
        {
          minParticipants: 6,
          discountType: DiscountType.PERCENTAGE,
          discountValue: 10,
        },
      ],
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects a group tier whose maximum is below its minimum', async () => {
    const errors = await validateCreate({
      name: 'Group discount',
      type: PromotionType.GROUP,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
      groupTiers: [
        {
          minParticipants: 6,
          maxParticipants: 5,
          discountType: DiscountType.PERCENTAGE,
          discountValue: 10,
        },
      ],
    });

    expect(fieldsWithErrors(errors)).toContain('groupTiers');
  });

  it('accepts a BOGO promotion without a discountValue', async () => {
    const errors = await validateCreate({
      name: 'Buy one seat, get one free',
      type: PromotionType.BOGO,
      discountType: DiscountType.BOGO,
      buyQuantity: 1,
      freeQuantity: 1,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts a BOGO promotion without an explicit discountType', async () => {
    const errors = await validateCreate({
      name: 'Buy one seat, get one free',
      type: PromotionType.BOGO,
      buyQuantity: 1,
      freeQuantity: 1,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('requires buyQuantity and freeQuantity for BOGO promotions', async () => {
    const errors = await validateCreate({
      name: 'Buy one seat, get one free',
      type: PromotionType.BOGO,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(fieldsWithErrors(errors)).toEqual(
      expect.arrayContaining(['buyQuantity', 'freeQuantity']),
    );
  });

  it('rejects a BOGO quantity below 1', async () => {
    const errors = await validateCreate({
      name: 'Buy one seat, get one free',
      type: PromotionType.BOGO,
      buyQuantity: 0,
      freeQuantity: 1,
      startAt: '2026-01-01T00:00:00.000Z',
      endAt: '2026-01-31T23:59:59.000Z',
    });

    expect(fieldsWithErrors(errors)).toContain('buyQuantity');
  });

  it('rejects a discountType that does not match the promotion type', async () => {
    const errors = await validateCreate({
      ...validEarlyBird,
      type: PromotionType.PERCENTAGE,
      discountType: DiscountType.FIXED_AMOUNT,
    });

    expect(fieldsWithErrors(errors)).toContain('discountType');
  });

  it('normalizes promo codes to uppercase and trims whitespace', async () => {
    const dto = plainToInstance(CreatePromotionDto, {
      ...validEarlyBird,
      code: '  early20  ',
    });

    expect(dto.code).toBe('EARLY20');
  });

  it('rejects unknown price fields on the discount preview request', async () => {
    const dto = plainToInstance(PreviewDiscountDto, {
      batchId: BATCH_ID,
      discountAmount: 10,
      finalPrice: 90,
      originalAmount: 100,
      userId: '00000000-0000-4000-8000-000000000099',
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(fieldsWithErrors(errors)).toEqual(
      expect.arrayContaining([
        'discountAmount',
        'finalPrice',
        'originalAmount',
        'userId',
      ]),
    );
  });

  it('accepts a valid discount preview request', async () => {
    const dto = plainToInstance(PreviewDiscountDto, {
      batchId: BATCH_ID,
      promoCode: ' early20 ',
      groupParticipantCount: 3,
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(0);
    expect(dto.promoCode).toBe('EARLY20');
    expect(dto.groupParticipantCount).toBe(3);
  });

  it('rejects a group participant count below 2', async () => {
    const dto = plainToInstance(PreviewDiscountDto, {
      batchId: BATCH_ID,
      groupParticipantCount: 1,
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(fieldsWithErrors(errors)).toContain('groupParticipantCount');
  });

  it('allows partial updates through UpdatePromotionDto', async () => {
    const dto = plainToInstance(UpdatePromotionDto, { name: 'Updated name' });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toHaveLength(0);
  });

  it('still validates a percentage value supplied in a partial update', async () => {
    const dto = plainToInstance(UpdatePromotionDto, {
      discountType: DiscountType.PERCENTAGE,
      discountValue: 150,
    });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(fieldsWithErrors(errors)).toContain('discountValue');
  });
});
