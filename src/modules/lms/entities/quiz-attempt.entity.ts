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

import { Quiz } from './quiz.entity.js';
import type { Quiz as QuizType } from './quiz.entity.js';
import { StudentLmsAccess } from './student-lms-access.entity.js';
import { QuizAnswer } from './quiz-answer.entity.js';
import { QuizAttemptStatus } from '../enums/quiz-attempt-status.enum.js';

/**
 * Each student's quiz attempt.
 */
@Entity('quiz_attempts')
@Index('UQ_quiz_attempts_quiz_id_student_access_id_attempt_number', ['quizId', 'studentLmsAccessId', 'attemptNumber'], {
  unique: true,
})
@Index('IDX_quiz_attempts_quiz_id', ['quizId'])
@Index('IDX_quiz_attempts_student_access_id', ['studentLmsAccessId'])
@Index('IDX_quiz_attempts_status', ['status'])
export class QuizAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => Quiz, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'quiz_id',
    foreignKeyConstraintName: 'FK_quiz_attempts_quiz_id',
  })
  quiz: QuizType;

  @Column({ name: 'student_lms_access_id', type: 'uuid' })
  studentLmsAccessId: string;

  @ManyToOne(() => StudentLmsAccess, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_lms_access_id',
    foreignKeyConstraintName: 'FK_quiz_attempts_access_id',
  })
  access: StudentLmsAccess;

  @Column({ name: 'attempt_number', type: 'integer' })
  attemptNumber: number;

  @Column({
    type: 'enum',
    enum: QuizAttemptStatus,
    enumName: 'quiz_attempt_status_enum',
    default: QuizAttemptStatus.IN_PROGRESS,
  })
  status: QuizAttemptStatus;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt: Date | null;

  @Column({ name: 'score', type: 'numeric', precision: 8, scale: 2, nullable: true })
  score: string | null;

  @Column({ name: 'is_passed', type: 'boolean', nullable: true })
  isPassed: boolean | null;

  @Column({ name: 'graded_at', type: 'timestamptz', nullable: true })
  gradedAt: Date | null;

  @OneToMany(() => QuizAnswer, (answer) => answer.attempt)
  answers: QuizAnswer[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
