import {
  getAcademyDateEndExclusiveUtc,
  getAcademyDateStartUtc,
} from './academy-date.util.js';

describe('academy-date.util report date boundaries', () => {
  const originalTimezone = process.env.ACADEMY_TIMEZONE;

  beforeEach(() => {
    delete process.env.ACADEMY_TIMEZONE;
  });

  afterAll(() => {
    if (originalTimezone === undefined) {
      delete process.env.ACADEMY_TIMEZONE;
    } else {
      process.env.ACADEMY_TIMEZONE = originalTimezone;
    }
  });

  it('converts a calendar date to local midnight in the academy timezone', () => {
    expect(getAcademyDateStartUtc('2026-12-01').toISOString()).toBe(
      '2026-11-30T17:00:00.000Z',
    );
  });

  it('returns an exclusive end boundary at the next academy midnight', () => {
    expect(getAcademyDateEndExclusiveUtc('2026-12-31').toISOString()).toBe(
      '2026-12-31T17:00:00.000Z',
    );
  });

  it('accepts ISO datetime strings by using their calendar date', () => {
    expect(
      getAcademyDateStartUtc('2026-12-01T23:30:00.000Z').toISOString(),
    ).toBe('2026-11-30T17:00:00.000Z');
  });

  it('honors the configured ACADEMY_TIMEZONE', () => {
    process.env.ACADEMY_TIMEZONE = 'UTC';

    expect(getAcademyDateStartUtc('2026-12-01').toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
    expect(getAcademyDateEndExclusiveUtc('2026-12-31').toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('handles month and year rollover for the exclusive end boundary', () => {
    process.env.ACADEMY_TIMEZONE = 'UTC';

    expect(getAcademyDateEndExclusiveUtc('2026-12-31').toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
    expect(getAcademyDateEndExclusiveUtc('2026-02-28').toISOString()).toBe(
      '2026-03-01T00:00:00.000Z',
    );
  });

  it('rejects invalid calendar dates', () => {
    expect(() => getAcademyDateStartUtc('2026-02-30')).toThrow(RangeError);
    expect(() => getAcademyDateEndExclusiveUtc('not-a-date')).toThrow(
      RangeError,
    );
  });
});
