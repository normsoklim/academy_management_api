import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { BatchTrainer } from './entities/batch-trainer.entity.js';
import { Trainer } from '../trainers/entities/trainer.entity.js';
import { BatchAccessService } from './batch-access.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { AssignBatchTrainerDto } from './dto/assign-batch-trainer.dto.js';
import { TrainerStatus } from '../trainers/enums/trainer-status.enum.js';

const AUDIT_ENTITY_TYPE = 'BATCH';

@Injectable()
export class BatchTrainersService {
  constructor(
    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    private readonly batchAccessService: BatchAccessService,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private snapshotAssignment(assignment: BatchTrainer): Record<string, unknown> {
    return {
      id: assignment.id,
      batchId: assignment.batchId,
      trainerId: assignment.trainerId,
      isPrimary: assignment.isPrimary,
      assignedBy: assignment.assignedBy ?? null,
      assignedAt: assignment.assignedAt,
    };
  }

  async assign(
    batchId: string,
    dto: AssignBatchTrainerDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<BatchTrainer> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await this.batchAccessService.assertTrainerAccess(
        batchId,
        actorUserId,
        'batches.assign_trainers',
      );
      this.batchAccessService.assertEditable(batch);

      const trainer = await manager.getRepository(Trainer).findOne({
        where: { id: dto.trainerId },
      });

      if (!trainer) {
        throw new NotFoundException('Trainer not found.');
      }

      if (trainer.status !== TrainerStatus.ACTIVE) {
        throw new BadRequestException(
          'Only active trainers can be assigned to a batch.',
        );
      }

      const batchTrainerRepository = manager.getRepository(BatchTrainer);

      const existing = await batchTrainerRepository.findOne({
        where: { batchId, trainerId: trainer.id },
      });

      if (existing) {
        throw new ConflictException(
          'This trainer is already assigned to the batch.',
        );
      }

      // Only one primary trainer per batch: clear the previous flag first so
      // the unique-ish business rule holds even under concurrent requests.
      if (dto.isPrimary) {
        await batchTrainerRepository.update(
          { batchId, isPrimary: true },
          { isPrimary: false },
        );
      }

      const assignment = await batchTrainerRepository.save(
        batchTrainerRepository.create({
          batchId,
          trainerId: trainer.id,
          isPrimary: dto.isPrimary ?? false,
          assignedBy: actorUserId,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_TRAINER_ASSIGNED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: assignment.id,
          description: 'Trainer assigned to batch.',
          newValues: this.snapshotAssignment(assignment),
          metadata: { batchId, trainerId: trainer.id },
          ...requestInfo,
        },
        manager,
      );

      return assignment;
    });
  }

  async list(batchId: string, actorUserId: string): Promise<BatchTrainer[]> {
    const batch = await this.batchAccessService.assertTrainerAccess(
      batchId,
      actorUserId,
      'batches.read',
    );

    return this.batchTrainerRepository.find({
      where: { batchId: batch.id },
      relations: { trainer: true },
      order: { isPrimary: 'DESC', assignedAt: 'ASC' },
    });
  }

  async remove(
    batchId: string,
    trainerId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await this.batchAccessService.assertTrainerAccess(
        batchId,
        actorUserId,
        'batches.assign_trainers',
      );
      this.batchAccessService.assertEditable(batch);

      const batchTrainerRepository = manager.getRepository(BatchTrainer);

      const assignment = await batchTrainerRepository.findOne({
        where: { batchId, trainerId },
      });

      if (!assignment) {
        throw new NotFoundException('Trainer assignment not found.');
      }

      const oldValues = this.snapshotAssignment(assignment);

      await batchTrainerRepository.remove(assignment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_TRAINER_REMOVED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: assignment.id,
          description: 'Trainer removed from batch.',
          oldValues,
          metadata: { batchId, trainerId },
          ...requestInfo,
        },
        manager,
      );

      return { message: 'Trainer removed from batch successfully.' };
    });
  }
}