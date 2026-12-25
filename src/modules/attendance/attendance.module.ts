import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AttendanceSession } from './entities/attendance-session.entity.js';
import { AttendanceRecord } from './entities/attendance-record.entity.js';
import { AttendanceStatusHistory } from './entities/attendance-status-history.entity.js';
import { AttendanceExcuse } from './entities/attendance-excuse.entity.js';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';
import { Trainer } from '../trainers/entities/trainer.entity.js';
import { User } from '../users/entities/user.entity.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

import { AttendanceService } from './attendance.service.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceReportCalculationService } from './services/attendance-report-calculation.service.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AttendanceSession,
      AttendanceRecord,
      AttendanceStatusHistory,
      AttendanceExcuse,
      Enrollment,
      Student,
      Batch,
      BatchTrainer,
      Trainer,
      User,
      UserRole
    ]),
    forwardRef(() => AuditLogsModule),
    forwardRef(() => PermissionsModule),
    forwardRef(() => NotificationsModule),
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService, AttendanceReportCalculationService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
