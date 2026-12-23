import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { LmsAuthorizationService } from './lms-authorization.service.js';
import { PermissionsModule } from '../../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Course,
      Batch,
      BatchTrainer,
      User,
      StudentLmsAccess,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    PermissionsModule,
  ],
  providers: [LmsAuthorizationService],
  exports: [LmsAuthorizationService],
})
export class LmsAuthorizationModule {}
