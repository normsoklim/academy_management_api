import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { QuizAnswer } from '../../entities/quiz-answer.entity.js';
import type { QuizAnswer as AnswerType } from '../../entities/quiz-answer.entity.js';
import { QuizAttempt } from '../../entities/quiz-attempt.entity.js';
import type { QuizAttempt as AttemptType } from '../../entities/quiz-attempt.entity.js';
import { QuizQuestion } from '../../entities/quiz-question.entity.js';
import type { QuizQuestion as QuestionType } from '../../entities/quiz-question.entity.js';
import { User } from '../../../users/entities/user.entity.js';
import type { User as UserType } from '../../../users/entities/user.entity.js';

/**
 * Append-only audit trail for manual and automatic grade changes. Keeping
 * histories separate from quiz_answers preserves every revision while the
 * answer row always contains the current grade.
 */
@Entity('quiz_answer_grade_histories')
@Index('IDX_quiz_answer_grade_histories_answer_id', ['answerId'])
@Index('IDX_quiz_answer_grade_histories_attempt_id', ['attemptId'])
@Index('IDX_quiz_answer_grade_histories_changed_at', ['changedAt'])
export class QuizAnswerGradeHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'answer_id', type: 'uuid' })
  answerId: string;

  @ManyToOne(() => QuizAnswer, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'answer_id',
    foreignKeyConstraintName: 'FK_quiz_answer_grade_histories_answer_id',
  })
  answer: AnswerType;

  @Column({ name: 'attempt_id', type: 'uuid' })
  attemptId: string;

  @ManyToOne(() => QuizAttempt, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'attempt_id',
    foreignKeyConstraintName: 'FK_quiz_answer_grade_histories_attempt_id',
  })
  attempt: AttemptType;

  @Column({ name: 'question_id', type: 'uuid' })
  questionId: string;

  @ManyToOne(() => QuizQuestion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'question_id',
    foreignKeyConstraintName: 'FK_quiz_answer_grade_histories_question_id',
  })
  question: QuestionType;

  @Column({
    name: 'previous_marks_obtained',
    type: 'numeric',
    precision: 8,
    scale: 2,
    nullable: true,
  })
  previousMarksObtained: string | null;

  @Column({
    name: 'new_marks_obtained',
    type: 'numeric',
    precision: 8,
    scale: 2,
    nullable: true,
  })
  newMarksObtained: string | null;

  @Column({ name: 'previous_feedback', type: 'text', nullable: true })
  previousFeedback: string | null;

  @Column({ name: 'new_feedback', type: 'text', nullable: true })
  newFeedback: string | null;

  @Column({ name: 'previous_is_correct', type: 'boolean', nullable: true })
  previousIsCorrect: boolean | null;

  @Column({ name: 'new_is_correct', type: 'boolean', nullable: true })
  newIsCorrect: boolean | null;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'changed_by',
    foreignKeyConstraintName: 'FK_quiz_answer_grade_histories_changed_by',
  })
  changedByUser: UserType | null;

  @Column({ name: 'change_reason', type: 'varchar', length: 100, nullable: true })
  changeReason: string | null;

  @CreateDateColumn({ name: 'changed_at', type: 'timestamptz' })
  changedAt: Date;
}
