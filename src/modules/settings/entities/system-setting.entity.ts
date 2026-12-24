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

import { User } from '../../users/entities/user.entity.js';
import type { SettingCategory } from '../enums/setting-category.enum.js';
import type { SettingValueType } from '../enums/setting-value-type.enum.js';

@Entity('system_settings')
@Index('UQ_system_settings_setting_key', ['settingKey'], { unique: true })
@Index('IDX_system_settings_category', ['category'])
@Index('IDX_system_settings_active', ['isActive'])
@Index('IDX_system_settings_deleted_at', ['deletedAt'])
export class SystemSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 50,
  })
  category: SettingCategory;

  @Column({
    type: 'varchar',
    length: 150,
  })
  settingKey: string;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  settingValue: Record<string, unknown> | string | number | boolean | null;

  @Column({
    type: 'varchar',
    length: 20,
  })
  valueType: SettingValueType;

  @Column({
    type: 'text',
    nullable: true,
  })
  description: string | null;

  @Column({
    type: 'boolean',
    default: false,
  })
  isPublic: boolean;

  @Column({
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  createdBy: string | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  updatedBy: string | null;

  @CreateDateColumn({
    type: 'timestamp with time zone',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamp with time zone',
  })
  updatedAt: Date;

  @DeleteDateColumn({
    type: 'timestamp with time zone',
    nullable: true,
  })
  deletedAt: Date | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'updated_by' })
  updater: User | null;
}
