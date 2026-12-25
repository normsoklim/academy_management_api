import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { QuizAttempt } from '../../entities/quiz-attempt.entity.js';
import type { QuizAttempt as AttemptType } from '../../entities/quiz-attempt.entity.js';
import { QuizQuestion } from '../../entities/quiz-question.entity.js';
import type { QuizQuestion as QuestionType } from '../../entities/quiz-question.entity.js';

/**
 * Preserves the question snapshot and order presented to the student in a
 * specific attempt. This ensures that later edits to the question bank cannot
 * change historical results.
 */
@Entity('quiz_attempt_questions')
@Index('UQ_quiz_attempt_questions_attempt_id_question_id', [
  'attemptId',
  'questionId',
], {
  unique: true,
})
@Index('IDX_quiz_attempt_questions_attempt_id', ['attemptId'])
@Index('IDX_quiz_attempt_questions_question_id', ['questionId'])
export class QuizAttemptQuestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'attempt_id', type: 'uuid' })
  attemptId: string;

  @ManyToOne(() => QuizAttempt, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'attempt_id',
    foreignKeyConstraintName: 'FK_quiz_attempt_questions_attempt_id',
  })
  attempt: AttemptType;

  @Column({ name: 'question_id', type: 'uuid' })
  questionId: string;

  @ManyToOne(() => QuizQuestion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'question_id',
    foreignKeyConstraintName: 'FK_quiz_attempt_questions_question_id',
  })
  question: QuestionType;

  @Column({ name: 'question_text_snapshot', type: 'text' })
  questionTextSnapshot: string;

  @Column({ name: 'question_type_snapshot', type: 'varchar', length: 30 })
  questionTypeSnapshot: string;

  @Column({
    name: 'marks_snapshot',
    type: 'numeric',
    precision: 8,
    scale: 2,
  })
  marksSnapshot: string;

  @Column({
    name: 'options_snapshot',
    type: 'jsonb',
    nullable: true,
  })
  optionsSnapshot: Array<{
    optionId: string;
    optionText: string;
    displayOrder: number;
  }> | null;

  @Column({ name: 'display_order', type: 'integer' })
  displayOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
