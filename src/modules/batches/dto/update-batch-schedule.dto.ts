import { PartialType } from '@nestjs/swagger';

import { CreateBatchScheduleDto } from './create-batch-schedule.dto.js';

/**
 * Schedule update payload. All fields are optional; omitted values keep their
 * current value.
 */
export class UpdateBatchScheduleDto extends PartialType(
  CreateBatchScheduleDto,
) {}