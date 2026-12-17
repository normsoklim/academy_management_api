import { BadRequestException } from '@nestjs/common';

import { BillingInterval } from './enums/billing-interval.enum.js';
import { calculateNextBillingDate } from './subscription-billing.service.js';

function utc(value: string): Date {
  return new Date(`${value}T10:00:00.000Z`);
}

describe('calculateNextBillingDate', () => {
  it('adds weekly intervals by exact days', () => {
    expect(
      calculateNextBillingDate(
        utc('2026-01-15'),
        BillingInterval.WEEKLY,
        2,
      ).toISOString(),
    ).toBe('2026-01-29T10:00:00.000Z');
  });

  it('clamps Jan 31 to the last day of February in a non-leap year', () => {
    expect(
      calculateNextBillingDate(
        utc('2026-01-31'),
        BillingInterval.MONTHLY,
        1,
      ).toISOString(),
    ).toBe('2026-02-28T10:00:00.000Z');
  });

  it('clamps Jan 31 to Feb 29 in a leap year', () => {
    expect(
      calculateNextBillingDate(
        utc('2024-01-31'),
        BillingInterval.MONTHLY,
        1,
      ).toISOString(),
    ).toBe('2024-02-29T10:00:00.000Z');
  });

  it('clamps Feb 29 to Feb 28 on a yearly renewal', () => {
    expect(
      calculateNextBillingDate(
        utc('2024-02-29'),
        BillingInterval.YEARLY,
        1,
      ).toISOString(),
    ).toBe('2025-02-28T10:00:00.000Z');
  });

  it('clamps quarterly intervals across short months', () => {
    expect(
      calculateNextBillingDate(
        utc('2025-11-30'),
        BillingInterval.QUARTERLY,
        1,
      ).toISOString(),
    ).toBe('2026-02-28T10:00:00.000Z');
  });

  it('uses the target month day when multi-month intervals land on a long month', () => {
    expect(
      calculateNextBillingDate(
        utc('2026-01-31'),
        BillingInterval.MONTHLY,
        2,
      ).toISOString(),
    ).toBe('2026-03-31T10:00:00.000Z');
  });

  it('rejects invalid dates and interval counts', () => {
    expect(() =>
      calculateNextBillingDate(
        new Date('invalid'),
        BillingInterval.MONTHLY,
        1,
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      calculateNextBillingDate(
        utc('2026-01-31'),
        BillingInterval.MONTHLY,
        0,
      ),
    ).toThrow(BadRequestException);
  });
});
