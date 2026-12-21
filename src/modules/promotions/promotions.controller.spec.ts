import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { PromotionsController } from './promotions.controller.js';
import { PromotionsService } from './promotions.service.js';
import { DiscountCalculationService } from './services/discount-calculation.service.js';
import { PromotionUsageReportService } from './services/promotion-usage-report.service.js';
import { QueryPromotionUsageDto } from './dto/query-promotion-usage.dto.js';
import { PromotionUsageStatus } from './enums/promotion-usage-status.enum.js';

const PROMOTION_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

describe('PromotionsController reporting routes', () => {
  const reflector = new Reflector();
  const promotionsService = {
    findOne: vi.fn(),
  };
  const reportService = {
    getUsageOverview: vi.fn(),
    getPromotionSummary: vi.fn(),
    getPromotionUsages: vi.fn(),
    getRemainingCapacity: vi.fn(),
    exportPromotionUsages: vi.fn(),
  };

  const controller = new PromotionsController(
    promotionsService as unknown as PromotionsService,
    {} as unknown as DiscountCalculationService,
    reportService as unknown as PromotionUsageReportService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('protects the controller with JWT authentication and permissions', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      PromotionsController,
    ) as unknown[];

    expect(guards).toEqual([JwtAuthGuard, PermissionsGuard]);
  });

  it.each([
    ['getUsageOverview', ['promotions.reports.read']],
    ['getUsageSummary', ['promotions.usage.read']],
    ['getPromotionUsages', ['promotions.usage.read']],
    ['getRemainingCapacity', ['promotions.usage.read']],
    ['exportPromotionUsages', ['promotions.usage.export']],
  ] as const)('requires the expected permission for %s', (method, expected) => {
    const handler = PromotionsController.prototype[method];
    const permissions = reflector.getAllAndOverride<string[]>(
      'required_permissions',
      [handler, PromotionsController],
    );

    expect(permissions).toEqual(expected);
  });

  it('uses a static path for the overview endpoint', () => {
    const handler = PromotionsController.prototype.getUsageOverview;
    const path = Reflect.getMetadata('path', handler) as string;

    expect(path).toBe('usage-overview');
  });

  it('forwards overview date filters to the report service', async () => {
    reportService.getUsageOverview.mockResolvedValue({ usage: { total: 0 } });

    const result = await controller.getUsageOverview({
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });

    expect(result).toEqual({ usage: { total: 0 } });
    expect(reportService.getUsageOverview).toHaveBeenCalledWith(
      '2026-12-01',
      '2026-12-31',
    );
  });

  it('forwards usage filters to the report service', async () => {
    const query: QueryPromotionUsageDto = {
      status: PromotionUsageStatus.APPLIED,
      page: 1,
      limit: 20,
    };
    reportService.getPromotionUsages.mockResolvedValue({ items: [] });

    await controller.getPromotionUsages(PROMOTION_ID, query);

    expect(reportService.getPromotionUsages).toHaveBeenCalledWith(
      PROMOTION_ID,
      query,
    );
  });

  it('streams the CSV export with download headers and passes the actor', async () => {
    reportService.exportPromotionUsages.mockResolvedValue('"a"\r\n"b"');
    const response = {
      setHeader: vi.fn(),
      send: vi.fn(),
    } as unknown as Response;
    const request = {
      user: { id: USER_ID, email: 'admin@example.com' },
      headers: { 'user-agent': 'vitest' },
      ip: '127.0.0.1',
      requestId: 'req-1',
    } as unknown as Request & {
      user: { id: string; email: string };
    };

    await controller.exportPromotionUsages(
      PROMOTION_ID,
      request,
      response,
    );

    expect(reportService.exportPromotionUsages).toHaveBeenCalledWith(
      PROMOTION_ID,
      USER_ID,
      {
        ipAddress: '127.0.0.1',
        userAgent: 'vitest',
        requestId: 'req-1',
      },
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/csv; charset=utf-8',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      `attachment; filename="promotion-${PROMOTION_ID}-usages.csv"`,
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'private, no-store',
    );

    const body = (response.send as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Buffer;

    expect(body.toString('utf8')).toBe('\uFEFF"a"\r\n"b"');
  });
});
