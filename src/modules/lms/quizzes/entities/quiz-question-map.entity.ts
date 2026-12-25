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

import { Quiz } from '../../entities/quiz.entity.js';
import type { Quiz as QuizType } from '../../entities/quiz.entity.js';
import { QuizQuestion } from '../../entities/quiz-question.entity.js';
import type { QuizQuestion as QuestionType } from '../../entities/quiz-question.entity.js';

/**
 * Connects quizzes with questions from the reusable question bank.
 * Allows the same question to be used in multiple quizzes with optional
 * per-quiz marks override and display ordering.
 */
@Entity('quiz_questions_map')
@Index('UQ_quiz_questions_map_quiz_id_question_id', ['quizId', 'questionId'], {
  unique: true,
})
@Index('IDX_quiz_questions_map_quiz_id', ['quizId'])
@Index('IDX_quiz_questions_map_question_id', ['questionId'])
export class QuizQuestionMap {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => Quiz, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'quiz_id',
    foreignKeyConstraintName: 'FK_quiz_questions_map_quiz_id',
  })
  quiz: QuizType;

  @Column({ name: 'question_id', type: 'uuid' })
  questionId: string;

  @ManyToOne(() => QuizQuestion, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'question_id',
    foreignKeyConstraintName: 'FK_quiz_questions_map_question_id',
  })
  question: QuestionType;

  @Column({
    name: 'marks_override',
    type: 'numeric',
    precision: 8,
    scale: 2,
    nullable: true,
  })
  marksOverride: string | null;

  @Column({ name: 'display_order', type: 'integer', default: 0 })
  displayOrder: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
