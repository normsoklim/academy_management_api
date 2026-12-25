import {
  Check,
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

import { User } from '../../users/entities/user.entity.js';
import { SystemSettingHistory } from './system-setting-history.entity.js';
import type { SettingCategory } from '../enums/setting-category.enum.js';
import type { SettingValueType } from '../enums/setting-value-type.enum.js';

@Entity('system_settings')
@Index('UQ_system_settings_setting_key', ['settingKey'], { unique: true })
@Index('IDX_system_settings_category', ['category'])
@Index('IDX_system_settings_active', ['isActive'])
@Index('IDX_system_settings_deleted_at', ['deletedAt'])
@Check(
  'chk_system_settings_category',
  `"category" IN (
    'GENERAL', 'ACADEMIC', 'SYSTEM', 'SECURITY',
    'NOTIFICATION', 'EMAIL', 'PAYMENT', 'STORAGE',
    'INTEGRATION', 'MAINTENANCE', 'FEATURE', 'BACKUP'
  )`,
)
@Check(
  'chk_system_settings_value_type',
  `"value_type" IN ('STRING', 'NUMBER', 'BOOLEAN', 'OBJECT', 'ARRAY')`,
)
@Check(
  'chk_system_settings_value',
  `"setting_value" IS NULL OR CASE "value_type"
    WHEN 'STRING' THEN jsonb_typeof("setting_value") = 'string'
    WHEN 'NUMBER' THEN jsonb_typeof("setting_value") = 'number'
    WHEN 'BOOLEAN' THEN jsonb_typeof("setting_value") = 'boolean'
    WHEN 'OBJECT' THEN jsonb_typeof("setting_value") = 'object'
    WHEN 'ARRAY' THEN jsonb_typeof("setting_value") = 'array'
    ELSE FALSE
  END`,
)
export class SystemSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 50,
  })
  category: SettingCategory;

  @Column({
    name: 'setting_key',
    type: 'varchar',
    length: 150,
  })
  settingKey: string;

  @Column({
    name: 'setting_value',
    type: 'jsonb',
    nullable: true,
  })
  settingValue: Record<string, unknown> | string | number | boolean | null;

  @Column({
    name: 'value_type',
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
    name: 'is_public',
    type: 'boolean',
    default: false,
  })
  isPublic: boolean;

  @Column({
    name: 'is_active',
    type: 'boolean',
    default: true,
  })
  isActive: boolean;

  @Column({
    name: 'created_by',
    type: 'uuid',
    nullable: true,
  })
  createdBy: string | null;

  @Column({
    name: 'updated_by',
    type: 'uuid',
    nullable: true,
  })
  updatedBy: string | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamp with time zone',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamp with time zone',
  })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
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

  @OneToMany(
    () => SystemSettingHistory,
    (history) => history.setting,
  )
  histories: SystemSettingHistory[];
}
