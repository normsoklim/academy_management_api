import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  INestApplication,
  Logger,
  MiddlewareConsumer,
  Module,
  NestModule,
  NotFoundException,
  Post,
  Req,
  RequestMethod,
  Res,
  ValidationPipe,
} from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { IsEmail } from 'class-validator';
import type { Request, Response } from 'express';
import request from 'supertest';

import { ResponseInterceptor } from './interceptors/response.interceptor.js';
import { HttpExceptionFilter } from './filters/http-exception.filter.js';
import { RequestIdMiddleware } from './middleware/request-id.middleware.js';
import { ResponseMessage } from './decorators/response-message.decorator.js';
import { SkipResponseTransform } from './decorators/skip-response-transform.decorator.js';

class TestDto {
  @IsEmail()
  email!: string;
}

@Controller('items')
class TestController {
  @Get()
  findAll() {
    return [{ id: 'item-1' }];
  }

  @Get('paginated')
  findPaginated() {
    return {
      data: [{ id: 'item-1' }],
      pagination: { page: 1, limit: 20, total: 100, totalPages: 5 },
    };
  }

  @Post()
  create(@Body() body: TestDto) {
    return { id: 'item-1', email: body.email };
  }

  @Post('custom')
  @ResponseMessage('Item created with a custom message.')
  createCustom(@Body() body: TestDto) {
    return { email: body.email };
  }

  @Get('no-content')
  @HttpCode(HttpStatus.NO_CONTENT)
  noContent(): void {
    return;
  }

  @Get('redirect')
  @SkipResponseTransform()
  redirect(@Res() response: Response) {
    response.redirect('http://localhost:3000/auth/callback?token=abc');
  }

  @Get('skipped')
  @SkipResponseTransform()
  skipped() {
    return { raw: true };
  }

  @Get('forbidden')
  forbidden() {
    throw new ForbiddenException('Missing permission.');
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('Item not found.');
  }

  @Get('boom')
  boom() {
    throw new Error('SELECT * FROM users failed: password=secret');
  }

  @Get('request-id')
  requestId(@Req() req: Request & { requestId?: string }) {
    return { requestId: req.requestId ?? null };
  }
}

@Module({
  controllers: [TestController],
})
class TestAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes({
      path: '*',
      method: RequestMethod.ALL,
    });
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('Standardized API responses', () => {
  let app: INestApplication;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const moduleFixture = await Test.createTestingModule({
      imports: [TestAppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: (errors) => {
          const details = errors.map((error) => ({
            field: error.property,
            messages: Object.values(error.constraints ?? {}),
          }));

          return new BadRequestException({
            message: 'Validation failed.',
            details,
          });
        },
      }),
    );
    app.useGlobalInterceptors(
      new ResponseInterceptor(app.get(Reflector)),
    );
    app.useGlobalFilters(
      new HttpExceptionFilter(app.get(HttpAdapterHost)),
    );

    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  it('wraps successful responses with request ID and path', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items')
      .expect(200);

    expect(response.headers['x-request-id']).toMatch(UUID_REGEX);
    expect(response.body).toMatchObject({
      success: true,
      statusCode: 200,
      message: 'Request successful.',
      data: [{ id: 'item-1' }],
      meta: null,
      path: '/api/v1/items',
      requestId: response.headers['x-request-id'],
    });
    expect(new Date(response.body.timestamp).toISOString()).toBe(
      response.body.timestamp,
    );
  });

  it('uses the generated request ID on the request', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/request-id')
      .set('X-Request-ID', 'client-supplied-id')
      .expect(200);

    expect(response.headers['x-request-id']).toMatch(UUID_REGEX);
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
    expect(response.body.data.requestId).toBe(response.headers['x-request-id']);
  });

  it('moves pagination into meta.pagination', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/paginated')
      .expect(200);

    expect(response.body.data).toEqual([{ id: 'item-1' }]);
    expect(response.body.meta).toEqual({
      pagination: { page: 1, limit: 20, total: 100, totalPages: 5 },
    });
  });

  it('returns 201 with the default message', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/items')
      .send({ email: 'student@example.com' })
      .expect(201);

    expect(response.body).toMatchObject({
      success: true,
      statusCode: 201,
      message: 'Resource created successfully.',
      data: { id: 'item-1', email: 'student@example.com' },
    });
  });

  it('uses the custom @ResponseMessage', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/items/custom')
      .send({ email: 'student@example.com' })
      .expect(201);

    expect(response.body.message).toBe(
      'Item created with a custom message.',
    );
  });

  it('keeps 204 responses empty', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/no-content')
      .expect(204);

    expect(response.text).toBe('');
  });

  it('does not transform redirect responses marked with @SkipResponseTransform', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/redirect')
      .expect(302);

    expect(response.headers.location).toBe(
      'http://localhost:3000/auth/callback?token=abc',
    );
    expect(response.text).not.toContain('"success"');
  });

  it('bypasses the envelope for handlers marked with @SkipResponseTransform', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/skipped')
      .expect(200);

    expect(response.body).toEqual({ raw: true });
  });

  it('returns structured validation errors', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/items')
      .send({ email: 'invalid-email' })
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 400,
      error: 'BAD_REQUEST',
      message: 'Validation failed.',
      details: [
        {
          field: 'email',
          messages: ['email must be an email'],
        },
      ],
      path: '/api/v1/items',
      requestId: response.headers['x-request-id'],
    });
  });

  it('rejects unknown properties through the validation pipe', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/items')
      .send({ email: 'student@example.com', unexpected: true })
      .expect(400);

    expect(response.body.details).toEqual([
      {
        field: 'unexpected',
        messages: ['property unexpected should not exist'],
      },
    ]);
  });

  it('returns structured 403 and 404 errors', async () => {
    const forbidden = await request(app.getHttpServer())
      .get('/api/v1/items/forbidden')
      .expect(403);

    expect(forbidden.body).toMatchObject({
      success: false,
      statusCode: 403,
      error: 'FORBIDDEN',
      message: 'Missing permission.',
      details: null,
    });

    const missing = await request(app.getHttpServer())
      .get('/api/v1/items/missing')
      .expect(404);

    expect(missing.body).toMatchObject({
      success: false,
      statusCode: 404,
      error: 'NOT_FOUND',
      message: 'Item not found.',
    });
  });

  it('returns a standard 404 for unknown routes', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 404,
      error: 'NOT_FOUND',
    });
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });

  it('does not leak internal error details on 500 responses', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/items/boom')
      .expect(500);

    expect(response.body).toMatchObject({
      success: false,
      statusCode: 500,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
      details: null,
    });
    expect(JSON.stringify(response.body)).not.toContain('SELECT');
    expect(JSON.stringify(response.body)).not.toContain('password');
    expect(response.body).not.toHaveProperty('stack');
  });
});
