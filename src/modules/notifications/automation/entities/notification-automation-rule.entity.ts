import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('notification_automation_rules')
@Index(['ruleKey'], { unique: true })
@Index(['isActive', 'triggerType'])
export class NotificationAutomationRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'rule_key', type: 'varchar', length: 100, unique: true })
  ruleKey: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'template_key', type: 'varchar', length: 100 })
  templateKey: string;

  @Column({ type: 'varchar', length: 50 })
  category: string;

  @Column({ name: 'trigger_type', type: 'varchar', length: 30 })
  triggerType: 'EVENT' | 'SCHEDULED';

  @Column({
    name: 'trigger_config',
    type: 'jsonb',
    default: {},
  })
  triggerConfig: Record<string, unknown>;

  @Column({
    name: 'channel_config',
    type: 'jsonb',
    default: {},
  })
  channelConfig: Record<string, unknown>;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
