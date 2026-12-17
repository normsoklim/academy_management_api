import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';

import { User } from '../users/entities/user.entity.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

import { RolesService } from './roles.service.js';
import { RolesController } from './roles.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      UserRole,
      User,
    ]),
    AuditLogsModule,
  ],
  controllers: [RolesController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
