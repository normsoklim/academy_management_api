import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AssignmentsController } from './assignments.controller.js';
import { AssignmentsService } from './assignments.service.js';

import { Assignment } from '../entities/assignment.entity.js';
import { AssignmentAttachment } from '../entities/assignment-attachment.entity.js';
import { AssignmentSubmission } from '../entities/assignment-submission.entity.js';
import { AssignmentSubmissionFile } from '../entities/assignment-submission-file.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Assignment,
      AssignmentAttachment,
      AssignmentSubmission,
      AssignmentSubmissionFile,
    ]),
  ],
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
