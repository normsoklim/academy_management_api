import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Redis } from 'ioredis';

import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators/rate-limit.decorator.js';

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * In-memory rate limiter used as a fallback when Redis is not configured or
 * unavailable. Tracks request counts per key within a fixed time window.
 */
class InMemoryRateLimiter {
  private readonly logger = new Logger(InMemoryRateLimiter.name);
  private readonly stores = new Map<string, { count: number; resetAt: number }>();

  private cleanup(): void {
    const now = Date.now();
    for (const [key, store] of this.stores.entries()) {
      if (now > store.resetAt) {
        this.stores.delete(key);
      }
    }
  }

  check(key: string, options: RateLimitOptions): RateLimitResult {
    this.cleanup();

    const now = Date.now();
    const windowMs = options.duration * 1000;
    const store = this.stores.get(key);

    if (!store || now > store.resetAt) {
      this.stores.set(key, { count: 1, resetAt: now + windowMs });
      return {
        allowed: options.points >= 1,
        remaining: Math.max(options.points - 1, 0),
        resetAt: now + windowMs,
      };
    }

    store.count += 1;
    return {
      allowed: store.count <= options.points,
      remaining: Math.max(options.points - store.count, 0),
      resetAt: store.resetAt,
    };
  }
}

const rateLimiter = new InMemoryRateLimiter();

interface SharedRedisClient {
  client: Redis;
  connecting: Promise<unknown> | null;
}

let sharedRedis: SharedRedisClient | null | undefined;
let sharedRedisConfigurationKey: string | null = null;

function getSharedRedis(configService?: ConfigService): SharedRedisClient | null {
  if (!configService) {
    return null;
  }

  const redis = configService.get<{
    url?: string;
  }>('redis');

  if (!redis?.url) {
    return null;
  }

  const configurationKey = redis.url;

  if (sharedRedis && sharedRedisConfigurationKey === configurationKey) {
    return sharedRedis;
  }

  const client = new Redis(redis.url, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: true,
  });

  client.on('error', (error: unknown) => {
    Logger.warn(
      `Rate limit Redis error: ${
        error instanceof Error ? error.message : String(error)
      }`,
      RateLimitGuard.name,
    );
  });

  sharedRedis = { client, connecting: null };
  sharedRedisConfigurationKey = configurationKey;
  return sharedRedis;
}

async function consumeRedis(
  shared: SharedRedisClient,
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  if (shared.client.status === 'wait') {
    shared.connecting ??= shared.client.connect().finally(() => {
      shared.connecting = null;
    });
    await shared.connecting;
  }

  const windowKey = `rate-limit:${key}`;
  const results = await shared.client
    .multi()
    .incr(windowKey)
    .ttl(windowKey)
    .exec();

  const count = Number(results?.[0]?.[1] ?? 1);
  let ttlSeconds = Number(results?.[1]?.[1] ?? -1);

  if (!Number.isFinite(ttlSeconds) || ttlSeconds < 0) {
    await shared.client.expire(windowKey, options.duration);
    ttlSeconds = options.duration;
  }

  return {
    allowed: count <= options.points,
    remaining: Math.max(options.points - count, 0),
    resetAt: Date.now() + Math.max(ttlSeconds, 0) * 1000,
  };
}

/**
 * Rate limit guard. Enforces request limits per client (authenticated user id
 * when available, otherwise IP address) per route.
 *
 * Uses a shared Redis counter when Redis is configured so limits apply across
 * all application instances, falling back to an in-memory store for local
 * development and tests.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<
      Request & { user?: { id?: string } }
    >();
    const clientId =
      request.user?.id ??
      request.ip ??
      request.connection?.remoteAddress ??
      'unknown';
    const route = request.route?.path ?? request.url;
    const method = request.method ?? 'GET';
    const baseKey = `${method}:${route}:${clientId}`;
    const storageKey = `${clientId}:${method}:${route}`;

    let result: RateLimitResult;

    const shared = getSharedRedis(this.configService);

    if (shared) {
      try {
        result = await consumeRedis(shared, baseKey, options);
      } catch {
        result = rateLimiter.check(storageKey, options);
      }
    } else {
      result = rateLimiter.check(storageKey, options);
    }

    const response = context.switchToHttp().getResponse();
    response.setHeader('X-RateLimit-Limit', options.points);
    response.setHeader('X-RateLimit-Remaining', result.remaining);
    response.setHeader(
      'X-RateLimit-Reset',
      Math.ceil(result.resetAt / 1000),
    );

    if (!result.allowed) {
      const retryAfter = Math.max(
        1,
        Math.ceil((result.resetAt - Date.now()) / 1000),
      );
      response.setHeader('Retry-After', retryAfter);
      throw new HttpException(
        {
          message: 'Too many requests. Please try again later.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
