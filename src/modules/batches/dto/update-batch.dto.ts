import { PartialType } from '@nestjs/swagger';

import { CreateBatchDto } from './create-batch.dto.js';

/**
 * Batch update payload.
 *
 * `status` is intentionally not part of the update: status changes go through
 * `PATCH /batches/:id/status` so every transition is validated and recorded in
 * `batch_status_history` and the audit log.
 */
export class UpdateBatchDto extends PartialType(CreateBatchDto) {}