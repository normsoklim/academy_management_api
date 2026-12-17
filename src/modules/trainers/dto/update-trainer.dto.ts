import { PartialType } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { CreateTrainerDto } from './create-trainer.dto.js';
import { TrainerStatus } from '../enums/trainer-status.enum.js';

export class UpdateTrainerDto extends PartialType(CreateTrainerDto) {
  @IsOptional()
  @IsEnum(TrainerStatus)
  status?: TrainerStatus;
}
