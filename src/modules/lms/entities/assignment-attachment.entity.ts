import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Assignment } from './assignment.entity.js';
import type { Assignment as AssignmentType } from './assignment.entity.js';

/**
 * Instruction files attached to an assignment (PDF, DOCX, images, etc.).
 * Files live in private object storage; only metadata (storage key, MIME
 * type, size) is stored here. Public R2 URLs are never stored.
 */
@Entity('assignment_attachments')
@Index('IDX_assignment_attachments_assignment_id', ['assignmentId'])
export class AssignmentAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'assignment_id', type: 'uuid' })
  assignmentId: string;

  @ManyToOne(() => Assignment, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'assignment_id',
    foreignKeyConstraintName: 'FK_assignment_attachments_assignment_id',
  })
  assignment: AssignmentType;

  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName: string;

  @Column({ name: 'storage_key', type: 'text' })
  storageKey: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 150 })
  mimeType: string;

  @Column({ name: 'file_size_bytes', type: 'bigint' })
  fileSizeBytes: string;

  @Column({ name: 'uploaded_at', type: 'timestamptz' })
  uploadedAt: Date;
}
