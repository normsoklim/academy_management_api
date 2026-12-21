import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoursesModule } from '../courses/courses.module.js';
import { BatchesModule } from '../batches/batches.module.js';
import { EnrollmentsModule } from '../enrollments/enrollments.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { MailModule } from '../mail/mail.module.js';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';

import { PublicController } from './public.controller.js';
import { PublicService } from './public.service.js';
import { GuestEnrollmentService } from './services/guest-enrollment.service.js';
import { GuestVerificationService } from './services/guest-verification.service.js';
import { GuestPaymentService } from './services/guest-payment.service.js';

/**
 * Public course catalog API module.
 *
 * This is an API layer: it reuses the existing `CoursesService` and
 * `BatchesService` (and their entities) rather than creating duplicate course
 * or batch entities. It also coordinates guest enrollment through the
 * `EnrollmentsModule` and guest payment/verification through dedicated
 * services.
 */
@Module({
  imports: [
    CoursesModule,
    BatchesModule,
    EnrollmentsModule,
    PaymentsModule,
    MailModule,
    TypeOrmModule.forFeature([Enrollment]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_ACCESS_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>(
            'JWT_ACCESS_EXPIRES_IN',
            '15m',
          ) as JwtSignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [PublicController],
  providers: [
    PublicService,
    GuestEnrollmentService,
    GuestVerificationService,
    GuestPaymentService,
  ],
  exports: [
    PublicService,
    GuestEnrollmentService,
    GuestVerificationService,
    GuestPaymentService,
  ],
})
export class PublicModule {}
