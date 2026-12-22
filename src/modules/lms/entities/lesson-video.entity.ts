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

import { Lesson } from './lesson.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { VideoProcessingStatus } from '../enums/video-processing-status.enum.js';

/**
 * Video file attached to a lesson. Stored in private object storage (R2);
 * only metadata lives here. Students get short-lived signed playback URLs.
 *
 * Only one active, non-deleted video per lesson.
 */
@Entity('lesson_videos')
@Index('IDX_lesson_videos_lesson_id', ['lessonId'])
@Index('IDX_lesson_videos_processing_status', ['processingStatus'])
@Index(
  'IDX_lesson_videos_one_active_per_lesson',
  ['lessonId'],
  {
    where: '"is_active" = TRUE AND "deleted_at" IS NULL',
    unique: true,
  },
)
export class LessonVideo {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'lesson_id', type: 'uuid' })
  lessonId: string;

  @ManyToOne(() => Lesson, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'lesson_id',
    foreignKeyConstraintName: 'FK_lesson_videos_lesson_id',
  })
  lesson: Lesson;

  @Column({
    name: 'storage_provider',
    type: 'varchar',
    length: 30,
    default: "'R2'",
  })
  storageProvider: string;

  @Column({ name: 'storage_bucket', type: 'varchar', length: 150 })
  storageBucket: string;

  @Column({ name: 'storage_key', type: 'text', unique: true })
  storageKey: string;

  @Column({ name: 'original_filename', type: 'varchar', length: 255 })
  originalFilename: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 150 })
  mimeType: string;

  @Column({ name: 'file_size_bytes', type: 'bigint' })
  fileSizeBytes: string;

  @Column({ name: 'duration_seconds', type: 'integer', nullable: true })
  durationSeconds: number | null;

  @Column({ name: 'width', type: 'integer', nullable: true })
  width: number | null;

  @Column({ name: 'height', type: 'integer', nullable: true })
  height: number | null;

  @Column({
    type: 'enum',
    enum: VideoProcessingStatus,
    enumName: 'video_processing_status_enum',
    default: VideoProcessingStatus.UPLOADING,
  })
  processingStatus: VideoProcessingStatus;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive: boolean;

  @Column({ name: 'uploaded_by', type: 'uuid', nullable: false })
  uploadedBy: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'uploaded_by',
    foreignKeyConstraintName: 'FK_lesson_videos_uploaded_by',
  })
  uploader: User;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
