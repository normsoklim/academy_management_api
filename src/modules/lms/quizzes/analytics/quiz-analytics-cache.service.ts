import { Inject, Injectable, Logger } from '@nestjs/common';

import type { SettingsCacheService } from '../../../settings/cache/settings-cache.service.js';

const ANALYTICS_CACHE_PREFIX = 'quiz-analytics';
const DEFAULT_TTL_SECONDS = 60;
const POLICY_VERSION = 'v1';

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));

  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`)
    .join(',')}}`;
}

/**
 * Cache facade for quiz analytics. Keys include the caller id and the report
 * filters so cached data is never shared across permission scopes and cannot
 * leak between different date/cohort selections.
 */
@Injectable()
export class QuizAnalyticsCacheService {
  private readonly logger = new Logger(QuizAnalyticsCacheService.name);

  constructor(
    @Inject('SETTINGS_CACHE_SERVICE')
    private readonly cache: SettingsCacheService,
  ) {}

  buildQuizKey(
    quizId: string,
    report: string,
    actorUserId: string,
    scope: string,
    filters: Record<string, unknown>,
  ): string {
    return [
      ANALYTICS_CACHE_PREFIX,
      'quiz',
      quizId,
      report,
      scope,
      actorUserId,
      POLICY_VERSION,
      stableSerialize(filters),
    ].join(':');
  }

  buildCourseKey(
    courseId: string,
    actorUserId: string,
    scope: string,
    filters: Record<string, unknown>,
  ): string {
    return [
      ANALYTICS_CACHE_PREFIX,
      'course',
      courseId,
      scope,
      actorUserId,
      POLICY_VERSION,
      stableSerialize(filters),
    ].join(':');
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch (error) {
      this.logger.warn(
        `Quiz analytics cache read failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
    try {
      await this.cache.set(key, value, ttlSeconds);
    } catch (error) {
      this.logger.warn(
        `Quiz analytics cache write failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async invalidateQuiz(quizId: string, courseId?: string): Promise<void> {
    try {
      await this.cache.delPattern(
        `${ANALYTICS_CACHE_PREFIX}:quiz:${quizId}:`,
      );

      if (courseId) {
        await this.cache.delPattern(
          `${ANALYTICS_CACHE_PREFIX}:course:${courseId}:`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Quiz analytics cache invalidation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async invalidateCourse(courseId: string): Promise<void> {
    try {
      await this.cache.delPattern(
        `${ANALYTICS_CACHE_PREFIX}:course:${courseId}:`,
      );
    } catch (error) {
      this.logger.warn(
        `Course analytics cache invalidation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
