import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);

  const apiPrefix = configService.get<string>
  (
    'API_PREFIX', 
    'api/v1'
  );
  const port = configService.get<number>('PORT', 4000);

  const frontendUrl = configService.get<string>(
    'FRONTEND_URL',
  );
  app.setGlobalPrefix(apiPrefix);

  app.enableCors({
    origin: frontendUrl,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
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

  console.log(
    `A&A-AMS API running at http://localhost:${port}/${apiPrefix}`,
  );
}


void bootstrap();
