import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { BatchSchedule } from './entities/batch-schedule.entity.js';
import { BatchAccessService } from './batch-access.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateBatchScheduleDto } from './dto/create-batch-schedule.dto.js';
import { UpdateBatchScheduleDto } from './dto/update-batch-schedule.dto.js';

const AUDIT_ENTITY_TYPE = 'BATCH';

const DAY_ORDER: Record<string, number> = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
  sunday: 6,
};

@Injectable()
export class BatchSchedulesService {
  constructor(
    @InjectRepository(BatchSchedule)
    private readonly scheduleRepository: Repository<BatchSchedule>,

    private readonly batchAccessService: BatchAccessService,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private snapshotSchedule(schedule: BatchSchedule): Record<string, unknown> {
    return {
      id: schedule.id,
      batchId: schedule.batchId,
      day: schedule.day,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      roomName: schedule.roomName ?? null,
      locationNote: schedule.locationNote ?? null,
      isActive: schedule.isActive,
    };
  }

  private assertTimeRange(startTime: string, endTime: string): void {
    if (startTime >= endTime) {
      throw new BadRequestException(
        'The session end time must be after the start time.',
      );
    }
  }

  async create(
    batchId: string,
    dto: CreateBatchScheduleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<BatchSchedule> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await this.batchAccessService.assertTrainerAccess(
        batchId,
        actorUserId,
        'batches.manage_schedules',
      );
      this.batchAccessService.assertEditable(batch);

      this.assertTimeRange(dto.startTime, dto.endTime);

      const schedule = await manager.getRepository(BatchSchedule).save(
        manager.getRepository(BatchSchedule).create({
          batchId: batch.id,
          day: dto.day,
          startTime: dto.startTime,
          endTime: dto.endTime,
          roomName: dto.roomName ?? null,
          locationNote: dto.locationNote ?? null,
          isActive: true,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_SCHEDULE_CREATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: schedule.id,
          description: 'Batch schedule created.',
          newValues: this.snapshotSchedule(schedule),
          metadata: { batchId },
          ...requestInfo,
        },
        manager,
      );

      return schedule;
    });
  }

  async list(batchId: string, actorUserId: string): Promise<BatchSchedule[]> {
    const batch = await this.batchAccessService.assertTrainerAccess(
      batchId,
      actorUserId,
      'batches.read',
    );

    const schedules = await this.scheduleRepository.find({
      where: { batchId: batch.id },
      order: { startTime: 'ASC' },
    });

    return schedules.sort(
      (a, b) =>
        DAY_ORDER[a.day] - DAY_ORDER[b.day] ||
        a.startTime.localeCompare(b.startTime),
    );
  }

  async update(
    batchId: string,
    scheduleId: string,
    dto: UpdateBatchScheduleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<BatchSchedule> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await this.batchAccessService.assertTrainerAccess(
        batchId,
        actorUserId,
        'batches.manage_schedules',
      );
      this.batchAccessService.assertEditable(batch);

      const schedule = await manager.getRepository(BatchSchedule).findOne({
        where: { id: scheduleId, batchId: batch.id },
      });

      if (!schedule) {
        throw new NotFoundException('Batch schedule not found.');
      }

      const changes = Object.fromEntries(
        Object.entries(dto).filter(([, value]) => value !== undefined),
      );

      const merged = {
        day: changes.day ?? schedule.day,
        startTime: (changes.startTime ?? schedule.startTime) as string,
        endTime: (changes.endTime ?? schedule.endTime) as string,
      };

      this.assertTimeRange(merged.startTime, merged.endTime);

      Object.assign(schedule, changes);
      const savedSchedule = await manager.getRepository(BatchSchedule).save(schedule);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_SCHEDULE_UPDATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: scheduleId,
          description: 'Batch schedule updated.',
          oldValues: this.snapshotSchedule(schedule),
          newValues: this.snapshotSchedule(savedSchedule),
          metadata: { batchId },
          ...requestInfo,
        },
        manager,
      );

      return savedSchedule;
    });
  }

  async remove(
    batchId: string,
    scheduleId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const batch = await this.batchAccessService.assertTrainerAccess(
        batchId,
        actorUserId,
        'batches.manage_schedules',
      );
      this.batchAccessService.assertEditable(batch);

      const schedule = await manager.getRepository(BatchSchedule).findOne({
        where: { id: scheduleId, batchId: batch.id },
      });

      if (!schedule) {
        throw new NotFoundException('Batch schedule not found.');
      }

      const oldValues = this.snapshotSchedule(schedule);

      await manager.getRepository(BatchSchedule).remove(schedule);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_SCHEDULE_DELETED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: scheduleId,
          description: 'Batch schedule deleted.',
          oldValues,
          metadata: { batchId },
          ...requestInfo,
        },
        manager,
      );

      return { message: 'Batch schedule deleted successfully.' };
    });
  }
}