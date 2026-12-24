import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

export interface SettingsCacheService {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  delPattern(pattern: string): Promise<void>;
}

const CACHE_PREFIX = 'settings:';
const DEFAULT_TTL_SECONDS = 300; // 5 minutes

@Injectable()
export class RedisSettingsCacheService
  implements SettingsCacheService, OnModuleInit
{
  private readonly logger = new Logger(RedisSettingsCacheService.name);
  private readonly client: Redis;
  private readonly enabled: boolean;
  private readonly fallback = new Map<string, { value: unknown; expiry: number }>();

  constructor(private readonly configService: ConfigService) {
    const redis = this.configService.get('redis');

    this.enabled = !!redis;

    if (this.enabled) {
      this.client = new Redis({
        host: redis.host,
        port: redis.port,
        username: redis.username,
        password: redis.password,
        tls: redis.tls ? {} : undefined,
        maxRetriesPerRequest: null,
        lazyConnect: true,
      });

      this.client.on('error', (error: unknown) => {
        this.logger.warn(
          `Redis cache error: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    } else {
      this.client = null as unknown as Redis;
    }
  }

  onModuleInit(): void {
    if (this.enabled) {
      void this.client.connect().catch((error: unknown) => {
        this.logger.warn(
          `Redis cache connection failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }
  }

  private key(name: string): string {
    return `${CACHE_PREFIX}${name}`;
  }

  private isExpired(entry: { value: unknown; expiry: number }): boolean {
    return Date.now() > entry.expiry;
  }

  async get<T>(key: string): Promise<T | null> {
    const cacheKey = this.key(key);

    if (this.enabled) {
      try {
        const raw = await this.client.get(cacheKey);

        if (raw === null) {
          return null;
        }

        return JSON.parse(raw) as T;
      } catch (error) {
        this.logger.warn(
          `Redis cache get failed for key "${key}": ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      }
    }

    const entry = this.fallback.get(cacheKey);

    if (!entry || this.isExpired(entry)) {
      this.fallback.delete(cacheKey);
      return null;
    }

    return entry.value as T;
  }

  async set(
    key: string,
    value: unknown,
    ttlSeconds: number = DEFAULT_TTL_SECONDS,
  ): Promise<void> {
    const cacheKey = this.key(key);
    const serialized = JSON.stringify(value);

    if (this.enabled) {
      try {
        await this.client.set(cacheKey, serialized, 'EX', ttlSeconds);
      } catch (error) {
        this.logger.warn(
          `Redis cache set failed for key "${key}": ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return;
    }

    this.fallback.set(cacheKey, {
      value,
      expiry: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    const cacheKey = this.key(key);

    if (this.enabled) {
      try {
        await this.client.del(cacheKey);
      } catch (error) {
        this.logger.warn(
          `Redis cache del failed for key "${key}": ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return;
    }

    this.fallback.delete(cacheKey);
  }

  async delPattern(pattern: string): Promise<void> {
    const cacheKey = this.key(pattern);

    if (this.enabled) {
      try {
        const keys = await this.client.keys(`${cacheKey}*`);

        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } catch (error) {
        this.logger.warn(
          `Redis cache delPattern failed for pattern "${pattern}": ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return;
    }

    const prefix = cacheKey;

    for (const key of this.fallback.keys()) {
      if (key.startsWith(prefix)) {
        this.fallback.delete(key);
      }
    }
  }
}
