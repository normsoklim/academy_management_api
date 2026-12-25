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
import { QuizQuestionOption } from '../../entities/quiz-question-option.entity.js';
import type { QuizQuestionOption as OptionType } from '../../entities/quiz-question-option.entity.js';

/**
 * Normalized storage of selected option IDs for objective questions in a
 * quiz attempt answer. This provides stronger relational integrity than
 * storing selected option IDs as a JSONB array.
 */
@Entity('quiz_attempt_selected_options')
@Index('UQ_quiz_attempt_selected_options_answer_id_option_id', [
  'answerId',
  'optionId',
], {
  unique: true,
})
@Index('IDX_quiz_attempt_selected_options_answer_id', ['answerId'])
@Index('IDX_quiz_attempt_selected_options_option_id', ['optionId'])
export class QuizAttemptSelectedOption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'answer_id', type: 'uuid' })
  answerId: string;

  @ManyToOne(() => QuizAnswer, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'answer_id',
    foreignKeyConstraintName: 'FK_quiz_attempt_selected_options_answer_id',
  })
  answer: AnswerType;

  @Column({ name: 'option_id', type: 'uuid' })
  optionId: string;

  @ManyToOne(() => QuizQuestionOption, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'option_id',
    foreignKeyConstraintName: 'FK_quiz_attempt_selected_options_option_id',
  })
  option: OptionType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
