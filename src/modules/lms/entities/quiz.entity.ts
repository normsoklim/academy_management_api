import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { LearningModule } from './learning-module.entity.js';
import { Lesson } from './lesson.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { QuizStatus } from '../enums/quiz-status.enum.js';
import { BatchQuizSetting } from './batch-quiz-setting.entity.js';
import { QuizQuestion } from './quiz-question.entity.js';
import { QuizAttempt } from './quiz-attempt.entity.js';

/**
 * Reusable quiz belonging to a course. Correct answers are never exposed
 * through student-facing APIs.
 */
@Entity('quizzes')
@Index('IDX_quizzes_course_id', ['courseId'])
@Index('IDX_quizzes_module_id', ['moduleId'])
@Index('IDX_quizzes_lesson_id', ['lessonId'])
@Index('IDX_quizzes_status', ['status'])
export class Quiz {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'course_id', type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'course_id',
    foreignKeyConstraintName: 'FK_quizzes_course_id',
  })
  course: Course;

  @Column({ name: 'module_id', type: 'uuid', nullable: true })
  moduleId: string | null;

  @ManyToOne(() => LearningModule, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'module_id',
    foreignKeyConstraintName: 'FK_quizzes_module_id',
  })
  module: LearningModule | null;

  @Column({ name: 'lesson_id', type: 'uuid', nullable: true })
  lessonId: string | null;

  @ManyToOne(() => Lesson, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'lesson_id',
    foreignKeyConstraintName: 'FK_quizzes_lesson_id',
  })
  lesson: Lesson | null;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'duration_minutes', type: 'integer', nullable: true })
  durationMinutes: number | null;

  @Column({ name: 'total_marks', type: 'numeric', precision: 8, scale: 2 })
  totalMarks: string;

  @Column({ name: 'pass_marks', type: 'numeric', precision: 8, scale: 2 })
  passMarks: string;

  @Column({ name: 'max_attempts', type: 'integer', default: 1 })
  maxAttempts: number;

  @Column({ name: 'shuffle_questions', type: 'boolean', default: false })
  shuffleQuestions: boolean;

  @Column({ name: 'show_correct_answers', type: 'boolean', default: false })
  showCorrectAnswers: boolean;

  @Column({ name: 'show_results', type: 'boolean', default: false })
  showResults: boolean;

  @Column({ name: 'show_feedback', type: 'boolean', default: true })
  showFeedback: boolean;

  @Column({
    type: 'enum',
    enum: QuizStatus,
    enumName: 'quiz_status_enum',
    default: QuizStatus.DRAFT,
  })
  status: QuizStatus;

  @Column({ name: 'start_at', type: 'timestamptz', nullable: true })
  startAt: Date | null;

  @Column({ name: 'end_at', type: 'timestamptz', nullable: true })
  endAt: Date | null;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_quizzes_created_by',
  })
  creator: User | null;

  @OneToMany(() => QuizQuestion, (question) => question.quiz)
  questions: QuizQuestion[];

  @OneToMany(() => BatchQuizSetting, (setting) => setting.quiz)
  batchSettings: BatchQuizSetting[];

  @OneToMany(() => QuizAttempt, (attempt) => attempt.quiz)
  attempts: QuizAttempt[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
