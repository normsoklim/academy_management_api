import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { AssignmentSubmission } from './assignment-submission.entity.js';
import type { AssignmentSubmission as AssignmentSubmissionType } from './assignment-submission.entity.js';

/**
 * File attachments belonging to a submission. Same private storage approach
 * as learning materials.
 */
@Entity('assignment_submission_files')
@Index('IDX_assignment_submission_files_submission_id', ['submissionId'])
export class AssignmentSubmissionFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'submission_id', type: 'uuid' })
  submissionId: string;

  @ManyToOne(() => AssignmentSubmission, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'submission_id',
    foreignKeyConstraintName: 'FK_assignment_submission_files_submission_id',
  })
  submission: AssignmentSubmissionType;

  @Column({ name: 'storage_key', type: 'text' })
  storageKey: string;

  @Column({ name: 'original_filename', type: 'varchar', length: 255 })
  originalFilename: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 150 })
  mimeType: string;

  @Column({ name: 'file_size_bytes', type: 'bigint' })
  fileSizeBytes: string;

  @Column({ name: 'uploaded_at', type: 'timestamptz' })
  uploadedAt: Date;
}
