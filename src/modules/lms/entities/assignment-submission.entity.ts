import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Assignment } from './assignment.entity.js';
import type { Assignment as AssignmentType } from './assignment.entity.js';
import { StudentLmsAccess } from './student-lms-access.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { AssignmentSubmissionStatus } from '../enums/assignment-submission-status.enum.js';
import { AssignmentSubmissionFile } from './assignment-submission-file.entity.js';

/**
 * Student assignment submissions and grading information. One record per
 * attempt; resubmissions create new attempts instead of overwriting.
 */
@Entity('assignment_submissions')
@Index('UQ_assignment_submissions_assignment_student_attempt', ['assignmentId', 'studentLmsAccessId', 'attemptNumber'], {
  unique: true,
})
@Index('IDX_assignment_submissions_assignment_id', ['assignmentId'])
@Index('IDX_assignment_submissions_status', ['status'])
@Index('IDX_assignment_submissions_student_id', ['studentLmsAccessId'])
@Index('IDX_assignment_submissions_submitted_at', ['submittedAt'])
export class AssignmentSubmission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'assignment_id', type: 'uuid' })
  assignmentId: string;

  @ManyToOne(() => Assignment, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'assignment_id',
    foreignKeyConstraintName: 'FK_assignment_submissions_assignment_id',
  })
  assignment: AssignmentType;

  @Column({ name: 'student_lms_access_id', type: 'uuid' })
  studentLmsAccessId: string;

  @ManyToOne(() => StudentLmsAccess, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_lms_access_id',
    foreignKeyConstraintName: 'FK_assignment_submissions_access_id',
  })
  access: StudentLmsAccess;

  @Column({ name: 'attempt_number', type: 'integer' })
  attemptNumber: number;

  @Column({ type: 'text', nullable: true })
  answerText: string | null;

  @Column({
    type: 'enum',
    enum: AssignmentSubmissionStatus,
    enumName: 'assignment_submission_status_enum',
    default: AssignmentSubmissionStatus.DRAFT,
  })
  status: AssignmentSubmissionStatus;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt: Date | null;

  @Column({ name: 'score', type: 'numeric', precision: 8, scale: 2, nullable: true })
  score: string | null;

  @Column({ type: 'text', nullable: true })
  feedback: string | null;

  @Column({ name: 'graded_by', type: 'uuid', nullable: true })
  gradedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'graded_by',
    foreignKeyConstraintName: 'FK_assignment_submissions_graded_by',
  })
  grader: User | null;

  @Column({ name: 'graded_at', type: 'timestamptz', nullable: true })
  gradedAt: Date | null;

  @OneToMany(() => AssignmentSubmissionFile, (file) => file.submission)
  files: AssignmentSubmissionFile[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
