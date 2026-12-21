import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Course } from '../../courses/entities/course.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> PromotionCourse cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';

/**
 * Connects a promotion to one of the courses it applies to.
 *
 * A promotion with no rows in this table is not restricted by course.
 */
@Entity('promotion_courses')
@Index('UQ_promotion_courses_promotion_course', ['promotionId', 'courseId'], {
  unique: true,
})
@Index('IDX_promotion_courses_course_id', ['courseId'])
export class PromotionCourse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, (promotion) => promotion.courses, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_promotion_courses_promotion',
  })
  promotion: PromotionType;

  @Column({ name: 'course_id', type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'course_id',
    foreignKeyConstraintName: 'FK_promotion_courses_course',
  })
  course: Course;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
