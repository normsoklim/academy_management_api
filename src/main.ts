import { NestFactory } from '@nestjs/core';
import {
  BadRequestException,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { AppLogger } from './common/utils/logger.util.js';

async function bootstrap() {
  // rawBody is required so the payment webhook controller can verify the
  // provider's HMAC signature over the exact bytes received (re-serializing
  // the parsed JSON would change the signature).
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const configService = app.get(ConfigService);

  const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
  const port = configService.get<number>('PORT', 4000);

  const frontendUrl = configService.get<string>('FRONTEND_URL');
  // Microsoft OAuth routes are mounted at the root (/auth/microsoft/...) so
  // they match MICROSOFT_CALLBACK_URL exactly as registered in Entra ID.
  app.setGlobalPrefix(apiPrefix, {
    exclude: [
      { path: 'auth/microsoft', method: RequestMethod.GET },
      { path: 'auth/microsoft/callback', method: RequestMethod.GET },
    ],
  });

  app.enableCors({
    origin: frontendUrl,
    credentials: true,
  });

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

  // Global response interceptor
  app.useGlobalInterceptors(
    new ResponseInterceptor(app.get(Reflector)),
  );

  // Global exception filter
  app.useGlobalFilters(
    new HttpExceptionFilter(app.get(HttpAdapterHost)),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('A&A Academy Management System API')
    .setDescription('A&A-AMS backend API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document);

  await app.listen(port, '0.0.0.0');

  AppLogger.log(
    `A&A-AMS API running at http://localhost:${port}/${apiPrefix}`,
    'Bootstrap',
  );
}

void bootstrap();
