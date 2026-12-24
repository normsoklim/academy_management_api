import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';
import { validationSchema } from './config/validation.schema.js';
import redisConfig from './config/redis.config.js';
import { DatabaseModule } from './database/database.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { PermissionsModule } from './modules/permissions/permissions.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { StudentsModule } from './modules/students/students.module.js';
import { TrainersModule } from './modules/trainers/trainers.module.js';
import { CoursesModule } from './modules/courses/courses.module.js';
import { BatchesModule } from './modules/batches/batches.module.js';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { InvoicesModule } from './modules/invoices/invoices.module.js';
import { ReceiptsModule } from './modules/receipts/receipts.module.js';
import { MembershipsModule } from './modules/memberships/memberships.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { CertificatesModule } from './modules/certificates/certificates.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { LmsModule } from './modules/lms/lms.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { EventsModule } from './modules/events/events.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware.js';


@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      load: [redisConfig],
      validationSchema,
      validationOptions: {
        libraryOptions: {
          abortEarly: false,
        },
      },
    }),
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redis = configService.get('redis');

        return {
          connection: {
            host: redis.host,
            port: redis.port,
            username: redis.username,
            password: redis.password,
            tls: redis.tls ? {} : undefined,
            maxRetriesPerRequest: null,
          },
        };
      },
    }),
    DatabaseModule,
    UsersModule,
    AuthModule,
    RolesModule,
    PermissionsModule,
    AuditLogsModule,
    StudentsModule,
    TrainersModule,
    CoursesModule,
    BatchesModule,
    EnrollmentsModule,
    PaymentsModule,
    InvoicesModule,
    ReceiptsModule,
    MembershipsModule,
    SubscriptionsModule,
    PromotionsModule,
    CertificatesModule,
    PublicModule,
    LmsModule,
    NotificationsModule,
    EventsModule,
    AttendanceModule,
    ReportsModule,
    SettingsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes({
      path: '*',
      method: RequestMethod.ALL,
    });
  }
}
