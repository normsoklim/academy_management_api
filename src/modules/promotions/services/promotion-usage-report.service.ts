import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource } from 'typeorm';

import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import {
  getAcademyDateEndExclusiveUtc,
  getAcademyDateStartUtc,
} from '../../batches/utils/academy-date.util.js';

import { Promotion } from '../entities/promotion.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';

export interface PromotionUsageFilters {
  status?: PromotionUsageStatus;
  userId?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  page: number;
  limit: number;
}

interface ReportDateBoundaries {
  from?: Date;
  toExclusive?: Date;
}

const CONSUMING_USAGE_STATUSES = [
  PromotionUsageStatus.RESERVED,
  PromotionUsageStatus.APPLIED,
];

const AUDIT_ENTITY_TYPE = 'PROMOTION';

const REPORT_CURRENCY_DECIMALS: Record<string, number> = {
  KHR: 0,
};

@Injectable()
export class PromotionUsageReportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  /**
   * Converts the calendar-date report filters in the academy time zone into
   * UTC boundaries, with an exclusive upper bound for `toDate`.
   */
  private resolveDateBoundaries(
    fromDate?: string,
    toDate?: string,
  ): ReportDateBoundaries {
    const boundaries: ReportDateBoundaries = {};

    try {
      if (fromDate) {
        boundaries.from = getAcademyDateStartUtc(fromDate);
      }

      if (toDate) {
        boundaries.toExclusive = getAcademyDateEndExclusiveUtc(toDate);
      }
    } catch {
      throw new BadRequestException(
        'Invalid date filter. Use an ISO date such as 2026-12-31.',
      );
    }

    if (
      boundaries.from &&
      boundaries.toExclusive &&
      boundaries.from >= boundaries.toExclusive
    ) {
      throw new BadRequestException(
        'fromDate must be earlier than or equal to toDate.',
      );
    }

    return boundaries;
  }

  /**
   * Formats a decimal-safe aggregate (PostgreSQL `SUM` of a numeric column)
   * without passing the value through a JavaScript number.
   */
  private formatMoney(value: unknown, currency: string): string {
    const decimalPlaces =
      REPORT_CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;

    let amount: Decimal;

    try {
      amount = new Decimal(
        typeof value === 'string' || typeof value === 'number'
          ? value
          : '0',
      );
    } catch {
      amount = new Decimal(0);
    }

    if (!amount.isFinite()) {
      amount = new Decimal(0);
    }

    return amount
      .toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP)
      .toFixed(decimalPlaces);
  }

  private escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, '\\$&');
  }

  async getPromotionSummary(promotionId: string) {
    const promotion = await this.dataSource
      .getRepository(Promotion)
      .findOne({ where: { id: promotionId } });

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    const usageRepository = this.dataSource.getRepository(PromotionUsage);

    const counts = await usageRepository
      .createQueryBuilder('usage')
      .select('usage.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('usage.promotionId = :promotionId', { promotionId })
      .groupBy('usage.status')
      .getRawMany();

    const countByStatus = {
      reserved: 0,
      applied: 0,
      released: 0,
    };

    for (const item of counts) {
      if (item.status === PromotionUsageStatus.RESERVED) {
        countByStatus.reserved = Number(item.count);
      } else if (item.status === PromotionUsageStatus.APPLIED) {
        countByStatus.applied = Number(item.count);
      } else if (item.status === PromotionUsageStatus.RELEASED) {
        countByStatus.released = Number(item.count);
      }
    }

    const consumed = countByStatus.reserved + countByStatus.applied;

    const remainingCapacity =
      promotion.usageLimit == null
        ? null
        : Math.max(promotion.usageLimit - consumed, 0);

    const discountResult = await usageRepository
      .createQueryBuilder('usage')
      .select('COALESCE(SUM(usage.discountAmount), 0)', 'totalAmount')
      .where('usage.promotionId = :promotionId', { promotionId })
      .andWhere('usage.status = :status', {
        status: PromotionUsageStatus.APPLIED,
      })
      .getRawOne();

    return {
      promotion: {
        id: promotion.id,
        name: promotion.name,
        code: promotion.code,
        status: promotion.status,
        usageLimit: promotion.usageLimit,
        usageLimitPerUser: promotion.usageLimitPerUser,
      },
      usage: {
        ...countByStatus,
        totalRecords:
          countByStatus.reserved +
          countByStatus.applied +
          countByStatus.released,
        consumed,
        remainingCapacity,
      },
      appliedDiscount: {
        totalAmount: this.formatMoney(
          discountResult?.totalAmount ?? '0',
          promotion.currency,
        ),
        currency: promotion.currency,
      },
    };
  }

  async getPromotionUsages(
    promotionId: string,
    filters: PromotionUsageFilters,
  ) {
    const promotionExists = await this.dataSource
      .getRepository(Promotion)
      .exists({ where: { id: promotionId } });

    if (!promotionExists) {
      throw new NotFoundException('Promotion not found.');
    }

    const boundaries = this.resolveDateBoundaries(
      filters.fromDate,
      filters.toDate,
    );

    const query = this.dataSource
      .getRepository(PromotionUsage)
      .createQueryBuilder('usage')
      .leftJoin('usage.user', 'user')
      .addSelect(['user.id', 'user.firstName', 'user.lastName', 'user.email'])
      .leftJoin('usage.enrollment', 'enrollment')
      .addSelect([
        'enrollment.id',
        'enrollment.enrollmentNumber',
        'enrollment.status',
      ])
      .where('usage.promotionId = :promotionId', { promotionId });

    if (filters.status) {
      query.andWhere('usage.status = :status', {
        status: filters.status,
      });
    }

    if (filters.userId) {
      query.andWhere('usage.userId = :userId', {
        userId: filters.userId,
      });
    }

    if (boundaries.from) {
      query.andWhere('usage.reservedAt >= :fromDate', {
        fromDate: boundaries.from,
      });
    }

    if (boundaries.toExclusive) {
      query.andWhere('usage.reservedAt < :toDate', {
        toDate: boundaries.toExclusive,
      });
    }

    if (filters.search && filters.search.trim().length > 0) {
      const search = `%${this.escapeLikePattern(filters.search.trim())}%`;

      query.andWhere(
        `(
          CAST(usage.userId AS TEXT) ILIKE :search
          OR CAST(usage.enrollmentId AS TEXT) ILIKE :search
          OR enrollment.enrollmentNumber ILIKE :search
          OR user.firstName ILIKE :search
          OR user.lastName ILIKE :search
          OR user.email ILIKE :search
        )`,
        { search },
      );
    }

    query
      .orderBy('usage.reservedAt', 'DESC')
      .addOrderBy('usage.createdAt', 'DESC');

    const [items, total] = await query
      .skip((filters.page - 1) * filters.limit)
      .take(filters.limit)
      .getManyAndCount();

    return {
      items,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  async getUsageOverview(fromDate?: string, toDate?: string) {
    const boundaries = this.resolveDateBoundaries(fromDate, toDate);
    const usageRepository = this.dataSource.getRepository(PromotionUsage);

    const query = usageRepository
      .createQueryBuilder('usage')
      .select('usage.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('usage.status');

    if (boundaries.from) {
      query.andWhere('usage.reservedAt >= :fromDate', {
        fromDate: boundaries.from,
      });
    }

    if (boundaries.toExclusive) {
      query.andWhere('usage.reservedAt < :toDate', {
        toDate: boundaries.toExclusive,
      });
    }

    const counts = await query.getRawMany();

    const usage = {
      reserved: 0,
      applied: 0,
      released: 0,
    };

    for (const item of counts) {
      if (item.status === PromotionUsageStatus.RESERVED) {
        usage.reserved = Number(item.count);
      } else if (item.status === PromotionUsageStatus.APPLIED) {
        usage.applied = Number(item.count);
      } else if (item.status === PromotionUsageStatus.RELEASED) {
        usage.released = Number(item.count);
      }
    }

    const discountQuery = usageRepository
      .createQueryBuilder('usage')
      .innerJoin('usage.promotion', 'promotion')
      .select('promotion.currency', 'currency')
      .addSelect('SUM(usage.discountAmount)', 'totalAmount')
      .where('usage.status = :status', {
        status: PromotionUsageStatus.APPLIED,
      })
      .groupBy('promotion.currency');

    if (boundaries.from) {
      discountQuery.andWhere('usage.appliedAt >= :fromDate', {
        fromDate: boundaries.from,
      });
    }

    if (boundaries.toExclusive) {
      discountQuery.andWhere('usage.appliedAt < :toDate', {
        toDate: boundaries.toExclusive,
      });
    }

    const discountsByCurrency = await discountQuery.getRawMany();

    return {
      usage: {
        ...usage,
        total: usage.reserved + usage.applied + usage.released,
      },
      discountsByCurrency: discountsByCurrency.map((item) => ({
        currency: item.currency,
        totalAmount: this.formatMoney(item.totalAmount ?? '0', item.currency),
      })),
    };
  }

  async getRemainingCapacity(promotionId: string) {
    const promotion = await this.dataSource
      .getRepository(Promotion)
      .findOne({ where: { id: promotionId } });

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    const consumed = await this.dataSource
      .getRepository(PromotionUsage)
      .createQueryBuilder('usage')
      .where('usage.promotionId = :promotionId', { promotionId })
      .andWhere('usage.status IN (:...statuses)', {
        statuses: CONSUMING_USAGE_STATUSES,
      })
      .getCount();

    return {
      promotionId,
      usageLimit: promotion.usageLimit,
      consumed,
      remaining:
        promotion.usageLimit == null
          ? null
          : Math.max(promotion.usageLimit - consumed, 0),
      unlimited: promotion.usageLimit == null,
    };
  }

  async exportPromotionUsages(
    promotionId: string,
    actorUserId?: string | null,
    requestInfo?: AuditRequestInfo,
  ): Promise<string> {
    const promotion = await this.dataSource
      .getRepository(Promotion)
      .findOne({ where: { id: promotionId } });

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    const usages = await this.dataSource
      .getRepository(PromotionUsage)
      .find({
        where: { promotionId },
        order: { reservedAt: 'DESC' },
      });

    const escapeCsv = (value: string | null | undefined): string => {
      let text = value == null ? '' : value;

      // Prevent spreadsheet formula injection.
      if (/^\s*[=+\-@]/.test(text)) {
        text = `'${text}`;
      }

      return `"${text.replace(/"/g, '""')}"`;
    };

    const headers = [
      'Usage ID',
      'User ID',
      'Enrollment ID',
      'Status',
      'Discount Amount',
      'Currency',
      'Reserved At',
      'Applied At',
      'Released At',
    ];

    const rows = usages.map((usage) => [
      usage.id,
      usage.userId,
      usage.enrollmentId,
      usage.status,
      usage.discountAmount,
      promotion.currency,
      usage.reservedAt?.toISOString(),
      usage.appliedAt?.toISOString(),
      usage.releasedAt?.toISOString(),
    ]);

    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) => row.map(escapeCsv).join(',')),
    ].join('\r\n');

    const exportedAt = new Date();

    await this.auditLogsService.record({
      actorUserId: actorUserId ?? null,
      action: 'PROMOTION_USAGES_EXPORTED',
      entityType: AUDIT_ENTITY_TYPE,
      entityId: promotion.id,
      description: 'Promotion usage history exported as CSV.',
      metadata: {
        promotionId: promotion.id,
        exportedAt: exportedAt.toISOString(),
        rowCount: usages.length,
      },
      ...requestInfo,
    });

    return csv;
  }
}
