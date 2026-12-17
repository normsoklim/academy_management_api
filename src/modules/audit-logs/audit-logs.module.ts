import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLog } from './entities/audit-log.entity.js';
import { AuditLogsController } from './audit-logs.controller.js';
import { AuditLogsService } from './audit-logs.service.js';

import { PermissionsModule } from '../permissions/permissions.module.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog, UserRole]),
    forwardRef(() => PermissionsModule),
  ],
  controllers: [AuditLogsController],
  providers: [AuditLogsService],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}
