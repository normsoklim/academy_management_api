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
import { QuizQuestionOption } from './quiz-question-option.entity.js';
import { QuizAnswer } from './quiz-answer.entity.js';
import { QuizQuestionType } from '../enums/quiz-question-type.enum.js';

/**
 * Quiz questions. Answer options live in quiz_question_options.
 */
@Entity('quiz_questions')
@Index('IDX_quiz_questions_quiz_id', ['quizId'])
export class QuizQuestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => Quiz, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'quiz_id',
    foreignKeyConstraintName: 'FK_quiz_questions_quiz_id',
  })
  quiz: QuizType;

  @Column({ name: 'question_text', type: 'text' })
  questionText: string;

  @Column({
    type: 'enum',
    enum: QuizQuestionType,
    enumName: 'quiz_question_type_enum',
  })
  questionType: QuizQuestionType;

  @Column({ name: 'marks', type: 'numeric', precision: 8, scale: 2 })
  marks: string;

  @Column({ name: 'display_order', type: 'integer' })
  displayOrder: number;

  @Column({ type: 'text', nullable: true })
  explanation: string | null;

  @Column({
    name: 'accepted_answers',
    type: 'jsonb',
    nullable: true,
  })
  acceptedAnswers: string[] | null;

  @Column({
    name: 'case_sensitive',
    type: 'boolean',
    default: false,
  })
  caseSensitive: boolean;

  @OneToMany(() => QuizQuestionOption, (option) => option.question)
  options: QuizQuestionOption[];

  @OneToMany(() => QuizAnswer, (answer) => answer.question)
  answers: QuizAnswer[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
