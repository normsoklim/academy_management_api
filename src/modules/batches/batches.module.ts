import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Batch } from './entities/batch.entity.js';
import { BatchTrainer } from './entities/batch-trainer.entity.js';
import { BatchSchedule } from './entities/batch-schedule.entity.js';
import { BatchStatusHistory } from './entities/batch-status-history.entity.js';

import { Course } from '../courses/entities/course.entity.js';
import { Trainer } from '../trainers/entities/trainer.entity.js';
import { User } from '../users/entities/user.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { BatchesController } from './batches.controller.js';
import { BatchTrainersController } from './batch-trainers.controller.js';
import { BatchSchedulesController } from './batch-schedules.controller.js';

import { BatchesService } from './batches.service.js';
import { BatchTrainersService } from './batch-trainers.service.js';
import { BatchSchedulesService } from './batch-schedules.service.js';
import { BatchAccessService } from './batch-access.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Batch,
      BatchTrainer,
      BatchSchedule,
      BatchStatusHistory,
      Course,
      Trainer,
      User,
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [
    BatchesController,
    BatchTrainersController,
    BatchSchedulesController,
  ],
  providers: [
    BatchesService,
    BatchTrainersService,
    BatchSchedulesService,
    BatchAccessService,
  ],
  exports: [BatchesService, BatchTrainersService, BatchSchedulesService],
})
export class BatchesModule {}