import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAutomationRuleDto {
  @IsString()
  @MaxLength(100)
  ruleKey: string;

  @IsString()
  @MaxLength(150)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  @MaxLength(100)
  templateKey: string;

  @IsString()
  @MaxLength(50)
  category: string;

  @IsEnum(['EVENT', 'SCHEDULED'])
  triggerType: 'EVENT' | 'SCHEDULED';

  @IsOptional()
  @Type(() => Object)
  triggerConfig?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Object)
  channelConfig?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
