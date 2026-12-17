import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';

@Entity('audit_logs')
@Index('IDX_audit_logs_actor_user_id', ['actorUserId'])
@Index('IDX_audit_logs_entity', ['entityType', 'entityId'])
@Index('IDX_audit_logs_action', ['action'])
@Index('IDX_audit_logs_created_at', ['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  actorUserId: string | null;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'actorUserId',
    foreignKeyConstraintName: 'FK_audit_logs_actor_user_id',
  })
  actor: UserType | null;

  @Column({
    type: 'varchar',
    length: 100,
  })
  action: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  entityType: string;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  entityId: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  oldValues: Record<string, unknown> | null;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  newValues: Record<string, unknown> | null;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  metadata: Record<string, unknown> | null;

  @Column({
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  ipAddress: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  userAgent: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  requestId: string | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;
}
