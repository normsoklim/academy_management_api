/**
 * Academy-local date helpers.
 *
 * Business rules that depend on "today" (status transitions, enrollment windows)
 * must use the academy time zone instead of the server's UTC clock. The
 * configured zone defaults to Asia/Phnom_Penh and can be overridden with the
 * `ACADEMY_TIMEZONE` environment variable.
 */

const DEFAULT_TIMEZONE = 'Asia/Phnom_Penh';

export function getAcademyTimezone(): string {
  return process.env.ACADEMY_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
}

/**
 * Returns today as `YYYY-MM-DD` in the academy time zone. Lexicographic
 * comparison of these strings is a valid date comparison.
 */
export function getAcademyToday(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: getAcademyTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const get = (type: 'year' | 'month' | 'day'): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** True when `start` is strictly before `end` (both `YYYY-MM-DD`). */
export function isDateRangeValid(start: string, end: string): boolean {
  return start < end;
}

/** True when `start` is before or equal to `end` (both `YYYY-MM-DD`). */
export function isDateRangeInclusiveValid(
  start: string,
  end: string,
): boolean {
  return start <= end;
}