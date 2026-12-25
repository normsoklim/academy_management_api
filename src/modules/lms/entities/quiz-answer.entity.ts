import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { QuizAttempt } from './quiz-attempt.entity.js';
import type { QuizAttempt as AttemptType } from './quiz-attempt.entity.js';
import { QuizQuestion } from './quiz-question.entity.js';
import type { QuizQuestion as QuestionType } from './quiz-question.entity.js';

/**
 * Answers submitted by students in a quiz attempt. `selected_option_ids`
 * stores selected option UUIDs for objective questions.
 */
@Entity('quiz_answers')
@Index('UQ_quiz_answers_attempt_id_question_id', ['attemptId', 'questionId'], {
  unique: true,
})
@Index('IDX_quiz_answers_attempt_id', ['attemptId'])
export class QuizAnswer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'attempt_id', type: 'uuid' })
  attemptId: string;

  @ManyToOne(() => QuizAttempt, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'attempt_id',
    foreignKeyConstraintName: 'FK_quiz_answers_attempt_id',
  })
  attempt: AttemptType;

  @Column({ name: 'question_id', type: 'uuid' })
  questionId: string;

  @ManyToOne(() => QuizQuestion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'question_id',
    foreignKeyConstraintName: 'FK_quiz_answers_question_id',
  })
  question: QuestionType;

  @Column({ type: 'text', nullable: true })
  answerText: string | null;

  @Column({ name: 'selected_option_ids', type: 'jsonb', nullable: true })
  selectedOptionIds: string[] | null;

  @Column({ name: 'marks_obtained', type: 'numeric', precision: 8, scale: 2, nullable: true })
  marksObtained: string | null;

  @Column({ name: 'is_correct', type: 'boolean', nullable: true })
  isCorrect: boolean | null;

  @Column({ name: 'graded_by', type: 'uuid', nullable: true })
  gradedBy: string | null;

  @Column({ name: 'grading_feedback', type: 'text', nullable: true })
  gradingFeedback: string | null;

  @Column({ name: 'graded_at', type: 'timestamptz', nullable: true })
  gradedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
