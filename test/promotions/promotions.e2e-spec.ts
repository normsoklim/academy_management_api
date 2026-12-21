import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';

import { AppModule } from '../../src/app.module.js';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor.js';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter.js';

import {
  activatePromotion,
  authed,
  createPromotion,
  createStudent,
  isoInFuture,
  isoInPast,
  login,
  seedBaseData,
} from './helpers_seed_only.js';

/**
 * Boots the full application with the same global configuration as `main.ts`
 * (API prefix, validation pipe, response interceptor, exception filter and raw
 * body) so the e2e suite exercises the real HTTP surface.
 *
 * NOTE: Vitest (v4) in this repo fails collection with
 * "Cannot read properties of undefined (reading 'config')" when a spec file
 * that boots the app declares a module-level `http` handle or more than one
 * `it` block. This spec therefore keeps only `app`/`dataSource` at module
 * level, bootstraps inside `describe`, and uses a single `it` that obtains the
 * http server locally and runs all assertions sequentially.
 */
describe('Promotions API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;
  let batchId: string;
  let courseId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: (errors) =>
          new BadRequestException({
            message: 'Validation failed.',
            details: errors.map((error) => ({
              field: error.property,
              messages: Object.values(error.constraints ?? {}),
            })),
          }),
      }),
    );

    await app.init();

    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));

    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('promotions CRUD, lifecycle, preview, reports and CSV export', async () => {
    const http = app.getHttpServer();

    const base = await seedBaseData(dataSource);
    batchId = base.batchId;
    courseId = base.courseId;
    adminToken = await login(http, base.admin.email, base.admin.password);

    const eligibility = () => ({ courseIds: [courseId], batchIds: [batchId] });

    // --- CRUD and lifecycle ---
    const code = `E2E_${Date.now()}`;
    const created = await authed(http, adminToken)
      .post('/api/v1/promotions')
      .send({
        name: 'E2E Early Bird',
        code,
        type: 'EARLY_BIRD',
        discountType: 'PERCENTAGE',
        discountValue: 15,
        startAt: isoInPast(1),
        endAt: isoInFuture(30),
        eligibility: eligibility(),
      })
      .expect(201);

    const promotionId = (created.body as { data: { id: string } }).data.id;
    expect(created.body.data.code).toBe(code);

    const list = await authed(http, adminToken)
      .get('/api/v1/promotions')
      .expect(200);
    expect(list.body.data).toBeInstanceOf(Array);

    const one = await authed(http, adminToken)
      .get(`/api/v1/promotions/${promotionId}`)
      .expect(200);
    expect(one.body.data.id).toBe(promotionId);

    const updated = await authed(http, adminToken)
      .patch(`/api/v1/promotions/${promotionId}`)
      .send({ priority: 42 })
      .expect(200);
    expect(updated.body.data.priority).toBe(42);

    // Activate uses POST per the API checklist.
    await authed(http, adminToken)
      .post(`/api/v1/promotions/${promotionId}/activate`)
      .expect(200);

    const active = await authed(http, adminToken)
      .get(`/api/v1/promotions/${promotionId}`)
      .expect(200);
    expect(active.body.data.status).toBe('ACTIVE');

    // Disable uses POST per the API checklist.
    await authed(http, adminToken)
      .post(`/api/v1/promotions/${promotionId}/disable`)
      .expect(200);

    const disabled = await authed(http, adminToken)
      .get(`/api/v1/promotions/${promotionId}`)
      .expect(200);
    expect(disabled.body.data.status).toBe('DISABLED');

    // --- Duplicate code rejected ---
    const dupCode = `DUP_${Date.now()}`;
    const payload = {
      name: 'Dup A',
      code: dupCode,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      startAt: isoInPast(1),
      endAt: isoInFuture(30),
      eligibility: eligibility(),
    };
    await authed(http, adminToken).post('/api/v1/promotions').send(payload).expect(201);
    await authed(http, adminToken)
      .post('/api/v1/promotions')
      .send({ ...payload, name: 'Dup B' })
      .expect(409);

    // --- RBAC ---
    await authed(http, '').get('/api/v1/promotions').expect(401);
    const student = await createStudent(dataSource, 'promo-rbac');
    const studentToken = await login(http, student.email, student.password);
    await authed(http, studentToken).get('/api/v1/promotions').expect(403);

    // --- Preview ---
    const prevCode = `PREV_${Date.now()}`;
    const prevId = await createPromotion(http, adminToken, {
      name: 'Preview Promo',
      code: prevCode,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      eligibility: eligibility(),
    });
    await activatePromotion(http, adminToken, prevId);

    const preview = await authed(http, adminToken)
      .post('/api/v1/promotions/preview')
      .send({ batchId, promoCode: prevCode })
      .expect(200);
    const data = (preview.body as { data: any }).data;
    expect(data.originalAmount).toBe('200.00');
    expect(data.discountAmount).toBe('40.00');
    expect(data.finalAmount).toBe('160.00');
    expect(data.discountSource).toBe('PROMOTION');
    expect(data.promotionCode).toBe(prevCode);

    // --- Reports ---
    const reportId = await createPromotion(http, adminToken, {
      name: 'Report Promo',
      code: `RPT_${Date.now()}`,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      usageLimit: 100,
      eligibility: eligibility(),
    });
    await activatePromotion(http, adminToken, reportId);

    const overview = await authed(http, adminToken)
      .get('/api/v1/promotions/usage-overview')
      .expect(200);
    expect(overview.body.data).toBeDefined();

    const summary = await authed(http, adminToken)
      .get(`/api/v1/promotions/${reportId}/usage-summary`)
      .expect(200);
    expect(summary.body.data).toBeDefined();

    const usages = await authed(http, adminToken)
      .get(`/api/v1/promotions/${reportId}/usages`)
      .expect(200);
    expect(usages.body.data).toBeDefined();

    const capacity = await authed(http, adminToken)
      .get(`/api/v1/promotions/${reportId}/remaining-capacity`)
      .expect(200);
    expect(capacity.body.data).toBeDefined();

    // --- CSV export ---
    const exportId = await createPromotion(http, adminToken, {
      name: 'Export Promo',
      code: `EXP_${Date.now()}`,
      type: 'EARLY_BIRD',
      discountType: 'PERCENTAGE',
      discountValue: 5,
      eligibility: eligibility(),
    });
    await activatePromotion(http, adminToken, exportId);

    const exported = await authed(http, adminToken)
      .get(`/api/v1/promotions/${exportId}/export`)
      .expect(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(typeof exported.text).toBe('string');
  });
});
