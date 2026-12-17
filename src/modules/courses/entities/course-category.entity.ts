import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Course } from './course.entity.js';

/**
 * Groups courses into a manageable taxonomy (Programming, Web Development,
 * Graphic Design, ...).
 *
 * Categories are deactivated rather than deleted: courses reference them with
 * `onDelete: RESTRICT`, so a category that is already in use cannot be removed
 * without breaking historical course records.
 */
@Entity('course_categories')
@Index('UQ_course_categories_code', ['code'], { unique: true })
@Index('UQ_course_categories_name', ['name'], { unique: true })
export class CourseCategory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'is_active',
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  @OneToMany(() => Course, (course) => course.category)
  courses: Course[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
