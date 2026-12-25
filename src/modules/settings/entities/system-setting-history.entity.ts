import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import type { SystemSetting } from './system-setting.entity.js';
import type { SettingActionType } from '../common/enums/setting-action-type.enum.js';
import type { SettingValueType } from '../enums/setting-value-type.enum.js';

@Entity('system_setting_histories')
@Index('IDX_setting_history_setting_created', [
  'settingId',
  'createdAt',
])
@Index('IDX_setting_history_changed_by', ['changedBy'])
@Index('IDX_setting_history_created_at', ['createdAt'])
@Check(
  'chk_setting_history_action',
  `"action_type" IN ('CREATE', 'UPDATE', 'DEACTIVATE', 'ACTIVATE')`,
)
export class SystemSettingHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'uuid',
  })
  settingId: string;

  @Column({
    type: 'varchar',
    length: 20,
  })
  actionType: SettingActionType;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  oldValue:
    | Record<string, unknown>
    | string
    | number
    | boolean
    | null;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  newValue:
    | Record<string, unknown>
    | string
    | number
    | boolean
    | null;

  @Column({
    type: 'uuid',
    nullable: true,
  })
  changedBy: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  changeReason: string | null;

  @CreateDateColumn({
    type: 'timestamp with time zone',
  })
  createdAt: Date;

  @ManyToOne('SystemSetting')
  @JoinColumn({ name: 'setting_id' })
  setting: SystemSetting;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'changed_by' })
  changedByUser: User | null;
}
