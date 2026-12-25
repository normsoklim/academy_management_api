import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MailModule } from '../mail/mail.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository.js';
import { GoogleStrategy } from './strategies/google.strategy.js';
import { MicrosoftStrategy } from './strategies/microsoft.strategy.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { OtpService } from './otp.service.js';

@Module({
  imports: [
    UsersModule,
    AuditLogsModule,
    MailModule,
    TypeOrmModule.forFeature([RefreshToken]),
    PassportModule.register({
      defaultStrategy: 'jwt',
    }),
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
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    GoogleStrategy,
    MicrosoftStrategy,
    OtpService,
    RefreshTokensRepository,
  ],
  exports: [AuthService],
})
export class AuthModule {}
