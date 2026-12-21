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

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/;

function parseAcademyCalendarDate(
  date: string,
): { year: number; month: number; day: number } {
  const match = CALENDAR_DATE_PATTERN.exec(date.trim());

  if (!match) {
    throw new RangeError('Expected a date string beginning with YYYY-MM-DD.');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError('Invalid calendar date.');
  }

  return { year, month, day };
}

/**
 * Offset of the given time zone from UTC at a specific instant, in
 * milliseconds. Positive east of UTC (Asia/Phnom_Penh is +7h).
 */
function getTimeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);

  const part = (type: 'year' | 'month' | 'day' | 'hour' | 'minute' | 'second'): number =>
    Number(parts.find((item) => item.type === type)?.value ?? '0');

  const representedAsUtc = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  const instantSeconds = Math.floor(instant.getTime() / 1000) * 1000;

  return representedAsUtc - instantSeconds;
}

function localMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  const localMidnightAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let instant = localMidnightAsUtc;

  // Two passes converge even when the offset changes around midnight (DST).
  for (let pass = 0; pass < 2; pass += 1) {
    const offset = getTimeZoneOffsetMs(new Date(instant), timeZone);
    instant = localMidnightAsUtc - offset;
  }

  return new Date(instant);
}

/**
 * Converts a calendar date (its `YYYY-MM-DD` prefix) to the UTC instant of
 * 00:00:00 on that date in the academy time zone.
 */
export function getAcademyDateStartUtc(date: string): Date {
  const { year, month, day } = parseAcademyCalendarDate(date);

  return localMidnightToUtc(year, month, day, getAcademyTimezone());
}

/**
 * Converts a calendar date (its `YYYY-MM-DD` prefix) to the exclusive UTC end
 * boundary of that day in the academy time zone: 00:00:00 on the next
 * calendar date. Use `>= start` and `< endExclusive` in range filters.
 */
export function getAcademyDateEndExclusiveUtc(date: string): Date {
  const { year, month, day } = parseAcademyCalendarDate(date);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));

  return localMidnightToUtc(
    nextDay.getUTCFullYear(),
    nextDay.getUTCMonth() + 1,
    nextDay.getUTCDate(),
    getAcademyTimezone(),
  );
}