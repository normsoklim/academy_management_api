import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Student } from './entities/student.entity.js';
import { User } from '../users/entities/user.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { StudentsController } from './students.controller.js';
import { StudentsService } from './students.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Student, User, UserRole]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [StudentsController],
  providers: [StudentsService],
  exports: [StudentsService],
})
export class StudentsModule {}
