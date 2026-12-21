import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { CourseCategory } from './course-category.entity.js';
import { CourseLevel } from '../enums/course-level.enum.js';
import { CourseStatus } from '../enums/course-status.enum.js';
import { CourseCurrency } from '../enums/course-currency.enum.js';
import { LearningMode } from '../dto/public-course-query.dto.js';

/**
 * An educational program offered by the academy (for example "Web
 * Development"). A course is not a class: the concrete groups of students
 * taking it are `batches`, and a student's registration in a batch is an
 * `enrollment`.
 *
 * `price` is the course's standard price only. The amount a student actually
 * agreed to pay is stored with the enrollment, so changing this column never
 * rewrites an existing agreement.
 */
@Entity('courses')
@Index('UQ_courses_course_code', ['courseCode'], { unique: true })
@Index('UQ_courses_slug', ['slug'], { unique: true })
@Index('IDX_courses_category_id', ['categoryId'])
@Index('IDX_courses_status', ['status'])
@Index('IDX_courses_level', ['level'])
export class Course {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'course_code',
    type: 'varchar',
    length: 30,
  })
  courseCode: string;

  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => CourseCategory, (category) => category.courses, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'FK_courses_category_id',
  })
  category: CourseCategory;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'varchar', length: 220 })
  slug: string;

  @Column({
    name: 'short_description',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  shortDescription: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'learning_objectives',
    type: 'jsonb',
    nullable: true,
  })
  learningObjectives: string[] | null;

  @Column({
    type: 'enum',
    enum: CourseLevel,
    enumName: 'courses_level_enum',
    default: CourseLevel.BEGINNER,
  })
  level: CourseLevel;

  @Column({
    name: 'learning_mode',
    type: 'enum',
    enum: LearningMode,
    enumName: 'courses_learning_mode_enum',
    nullable: true,
  })
  learningMode: LearningMode | null;

  @Column({
    name: 'duration_hours',
    type: 'smallint',
  })
  durationHours: number;

  /**
   * PostgreSQL `NUMERIC` values are returned by the `pg` driver as strings.
   * Keeping the string avoids losing decimal precision through JavaScript
   * floating-point numbers.
   */
  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  price: string;

  @Column({
    type: 'varchar',
    length: 3,
    default: CourseCurrency.USD,
  })
  currency: CourseCurrency;

  @Column({
    name: 'thumbnail_url',
    type: 'text',
    nullable: true,
  })
  thumbnailUrl: string | null;

  @Column({
    type: 'enum',
    enum: CourseStatus,
    enumName: 'courses_status_enum',
    default: CourseStatus.DRAFT,
  })
  status: CourseStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
  })
  deletedAt: Date | null;
}
