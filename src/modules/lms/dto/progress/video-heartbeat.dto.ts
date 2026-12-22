import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class VideoHeartbeatDto {
  @IsInt()
  @Min(0)
  positionSeconds: number;

  @IsInt()
  @Min(1)
  durationSeconds: number;
}
