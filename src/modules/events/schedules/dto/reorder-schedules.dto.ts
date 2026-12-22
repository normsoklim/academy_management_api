import { IsArray, IsInt, IsNotEmpty, IsUUID, Max, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ReorderSchedulesDto {
  @ApiProperty({
    example: [
      { scheduleId: 'schedule-uuid-1', displayOrder: 1 },
      { scheduleId: 'schedule-uuid-2', displayOrder: 2 },
    ],
  })
  @IsArray()
  @IsNotEmpty()
  items: Array<{ scheduleId: string; displayOrder: number }>;
}
