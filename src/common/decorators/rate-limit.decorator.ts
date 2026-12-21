import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rate_limit';

export interface RateLimitOptions {
  /** Maximum number of requests allowed within the window. */
  points: number;
  /** Window duration in seconds. */
  duration: number;
}

/**
 * Decorator to apply rate limiting to a route.
 *
 * @param options - Rate limit configuration: max points and duration in seconds.
 */
export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);
