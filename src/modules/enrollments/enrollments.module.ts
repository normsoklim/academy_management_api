import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Enrollment } from './entities/enrollment.entity.js';
import { EnrollmentStatusHistory } from './entities/enrollment-status-history.entity.js';

import { Student } from '../students/entities/student.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { EnrollmentsController } from './enrollments.controller.js';
import { EnrollmentsService } from './enrollments.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Enrollment,
      EnrollmentStatusHistory,
      Student,
      Batch,
      BatchTrainer,
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}