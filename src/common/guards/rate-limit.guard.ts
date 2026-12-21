import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators/rate-limit.decorator.js';

/**
 * In-memory rate limiter. Tracks request counts per key (IP address) within
 * a sliding time window. Suitable for single-instance deployments; for
 * multi-instance deployments, replace with a Redis-backed store.
 */
class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);
  private readonly stores = new Map<string, { count: number; resetAt: number }>();

  private getKey(ip: string, route: string): string {
    return `${ip}:${route}`;
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, store] of this.stores.entries()) {
      if (now > store.resetAt) {
        this.stores.delete(key);
      }
    }
  }

  check(key: string, options: RateLimitOptions): { remaining: number; resetAt: number } {
    this.cleanup();

    const now = Date.now();
    const windowMs = options.duration * 1000;
    const store = this.stores.get(key);

    if (!store || now > store.resetAt) {
      this.stores.set(key, { count: 1, resetAt: now + windowMs });
      return { remaining: options.points - 1, resetAt: now + windowMs };
    }

    store.count += 1;
    return { remaining: Math.max(options.points - store.count, 0), resetAt: store.resetAt };
  }
}

const rateLimiter = new RateLimiter();

/**
 * Rate limit guard. Enforces request limits per IP address per route.
 *
 * Applied to public endpoints (guest enrollment, status lookup) to protect
 * against automated spam and repeated submissions.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip ?? request.connection?.remoteAddress ?? 'unknown';
    const route = request.route?.path ?? request.url;

    const key = rateLimiter['getKey'](ip, route);
    const { remaining, resetAt } = rateLimiter.check(key, options);

    if (remaining < 0) {
      const retryAfter = Math.ceil((resetAt - Date.now()) / 1000);
      throw new HttpException(
        {
          message: 'Too many requests. Please try again later.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Set rate limit headers on the response.
    const response = context.switchToHttp().getResponse();
    response.setHeader('X-RateLimit-Limit', options.points);
    response.setHeader('X-RateLimit-Remaining', remaining);
    response.setHeader('X-RateLimit-Reset', Math.ceil(resetAt / 1000));

    return true;
  }
}
