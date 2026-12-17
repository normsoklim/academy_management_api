import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Batch } from './entities/batch.entity.js';
import { BatchTrainer } from './entities/batch-trainer.entity.js';
import { BatchStatus } from './enums/batch-status.enum.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

/**
 * Central access check for batch-scoped resources.
 *
 * Data scopes are resolved from the caller's roles and applied here so every
 * batch sub-resource (trainers, schedules) respects the same rules as the batch
 * itself: ALL sees everything, ASSIGNED sees only batches the caller's trainer
 * profile is assigned to, and OWN sees only batches the caller created.
 */
@Injectable()
export class BatchAccessService {
  constructor(
    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    private readonly dataScopeService: DataScopeService,
  ) {}

  async findBatch(batchId: string): Promise<Batch> {
    const batch = await this.batchRepository.findOne({
      where: { id: batchId },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    return batch;
  }

  async assertBatchAccess(
    batch: Batch,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      if (batch.createdBy === actorUserId) {
        return;
      }

      throw new ForbiddenException('You do not have access to this batch.');
    }

    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batchId: batch.id,
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException('You do not have access to this batch.');
    }
  }

  async assertTrainerAccess(
    batchId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<Batch> {
    const batch = await this.findBatch(batchId);
    await this.assertBatchAccess(batch, actorUserId, permissionCode);
    return batch;
  }

  /** Completed and cancelled batches are immutable. */
  assertEditable(batch: Batch): void {
    if (
      batch.status === BatchStatus.COMPLETED ||
      batch.status === BatchStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Completed or cancelled batches cannot be modified.',
      );
    }
  }
}