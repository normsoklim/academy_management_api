import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';

import { LmsAuthorizationService } from './lms-authorization.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Course,
      Batch,
      BatchTrainer,
      User,
      StudentLmsAccess,
    ]),
  ],
  providers: [LmsAuthorizationService, DataScopeService],
  exports: [LmsAuthorizationService, DataScopeService],
})
export class LmsAuthorizationModule {}
