import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Trainer } from './entities/trainer.entity.js';
import { User } from '../users/entities/user.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateTrainerDto } from './dto/create-trainer.dto.js';
import { UpdateTrainerDto } from './dto/update-trainer.dto.js';
import { QueryTrainerDto } from './dto/query-trainer.dto.js';

import { TrainerEmploymentType } from './enums/trainer-employment-type.enum.js';
import { TrainerStatus } from './enums/trainer-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'TRAINER';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class TrainersService {
  constructor(
    @InjectRepository(Trainer)
    private readonly trainerRepository: Repository<Trainer>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
  ) {}

  /**
   * Audit snapshot. Free-text fields such as `address`, `bio` and `notes` are
   * left out on purpose: they can hold unnecessary personal information and
   * are not needed to explain a change.
   */
  private snapshotTrainer(trainer: Trainer): Record<string, unknown> {
    return {
      trainerCode: trainer.trainerCode,
      firstName: trainer.firstName,
      lastName: trainer.lastName,
      gender: trainer.gender ?? null,
      dateOfBirth: trainer.dateOfBirth ?? null,
      email: trainer.email ?? null,
      phone: trainer.phone ?? null,
      qualification: trainer.qualification ?? null,
      specialization: trainer.specialization ?? null,
      experienceYears: trainer.experienceYears,
      employmentType: trainer.employmentType,
      hireDate: trainer.hireDate ?? null,
      status: trainer.status,
      userId: trainer.userId ?? null,
    };
  }

  /**
   * Requests the next value from a PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   */
  private async generateTrainerCode(manager: EntityManager): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('trainer_code_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a trainer code.');
    }

    const year = new Date().getFullYear();

    return `TRN-${year}-${String(sequence).padStart(5, '0')}`;
  }

  private async assertUserCanBeLinked(
    manager: EntityManager,
    userId: string,
    currentTrainerId?: string,
  ): Promise<void> {
    const userRepository = manager.getRepository(User);
    const trainerRepository = manager.getRepository(Trainer);

    const user = await userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Linked user account not found.');
    }

    // Include soft-deleted profiles: the unique index still reserves the
    // account, so a clear conflict is better than a raw database error.
    const existingTrainer = await trainerRepository.findOne({
      where: { userId },
      withDeleted: true,
    });

    if (existingTrainer && existingTrainer.id !== currentTrainerId) {
      throw new ConflictException(
        'This user is already linked to a trainer profile.',
      );
    }
  }

  private async requireListScope(actorUserId: string): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'trainers.read',
    );

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'Assigned trainer access is not available until batches and trainer assignments are configured.',
      );
    }

    return scope;
  }

  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    trainer: Trainer,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN && trainer.userId === actorUserId) {
      return;
    }

    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'Assigned trainer access is not available until batches and trainer assignments are configured.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this trainer.',
    );
  }

  /**
   * Keeps only values the client actually sent. DTO instances expose every
   * declared field, so an unfiltered `Object.assign` would overwrite columns
   * with `undefined`. `null` is kept only for `userId`, which can be used to
   * unlink a login account.
   */
  private pickDefinedFields(dto: object): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(dto).filter(
        ([key, value]) =>
          value !== undefined &&
          (value !== null || key === 'userId'),
      ),
    );
  }

  async create(
    dto: CreateTrainerDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Trainer> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const trainerRepository = manager.getRepository(Trainer);

        if (dto.userId) {
          await this.assertUserCanBeLinked(manager, dto.userId);
        }

        const trainerCode = await this.generateTrainerCode(manager);

        const trainer = trainerRepository.create({
          trainerCode,
          userId: dto.userId ?? null,
          firstName: dto.firstName,
          lastName: dto.lastName,
          gender: dto.gender ?? null,
          dateOfBirth: dto.dateOfBirth ?? null,
          email: dto.email ?? null,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          qualification: dto.qualification ?? null,
          specialization: dto.specialization ?? null,
          experienceYears: dto.experienceYears ?? 0,
          bio: dto.bio ?? null,
          employmentType:
            dto.employmentType ?? TrainerEmploymentType.FULL_TIME,
          hireDate: dto.hireDate ?? null,
          status: TrainerStatus.ACTIVE,
          notes: dto.notes ?? null,
          createdBy: actorUserId,
        });

        const savedTrainer = await trainerRepository.save(trainer);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'TRAINER_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedTrainer.id,
            description: 'Trainer profile created.',
            newValues: this.snapshotTrainer(savedTrainer),
            ...requestInfo,
          },
          manager,
        );

        return savedTrainer;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A trainer with the same unique information already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(query: QueryTrainerDto, actorUserId: string) {
    const scope = await this.requireListScope(actorUserId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.trainerRepository
      .createQueryBuilder('trainer')
      .orderBy('trainer.createdAt', 'DESC');

    // Trainers only ever see their own profile. Assigned scope is denied
    // above until batch and trainer-assignment relationships exist.
    if (scope === DataScope.OWN) {
      queryBuilder.andWhere('trainer.userId = :actorUserId', {
        actorUserId,
      });
    }

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          trainer.trainerCode ILIKE :search OR
          trainer.firstName ILIKE :search OR
          trainer.lastName ILIKE :search OR
          trainer.email ILIKE :search OR
          trainer.phone ILIKE :search OR
          trainer.specialization ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.status) {
      queryBuilder.andWhere('trainer.status = :status', {
        status: query.status,
      });
    }

    if (query.employmentType) {
      queryBuilder.andWhere(
        'trainer.employmentType = :employmentType',
        { employmentType: query.employmentType },
      );
    }

    const [data, total] = await queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, actorUserId: string): Promise<Trainer> {
    const trainer = await this.trainerRepository.findOne({
      where: { id },
    });

    if (!trainer) {
      throw new NotFoundException('Trainer not found.');
    }

    await this.assertRecordScope(actorUserId, 'trainers.read', trainer);

    return trainer;
  }

  /**
   * Resolves the trainer profile for the authenticated user. This never
   * accepts a trainer ID from the client.
   */
  async findMe(actorUserId: string): Promise<Trainer> {
    const trainer = await this.trainerRepository.findOne({
      where: { userId: actorUserId },
    });

    if (!trainer) {
      throw new NotFoundException(
        'Trainer profile not found for the current user.',
      );
    }

    return trainer;
  }

  async update(
    id: string,
    dto: UpdateTrainerDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Trainer> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const trainerRepository = manager.getRepository(Trainer);

        const trainer = await trainerRepository.findOne({
          where: { id },
        });

        if (!trainer) {
          throw new NotFoundException('Trainer not found.');
        }

        await this.assertRecordScope(
          actorUserId,
          'trainers.update',
          trainer,
        );

        const oldValues = this.snapshotTrainer(trainer);
        const changes = this.pickDefinedFields(dto);

        let accountLinkChanged = false;

        if (Object.prototype.hasOwnProperty.call(changes, 'userId')) {
          const nextUserId = changes.userId as string | null;

          if (nextUserId !== trainer.userId) {
            if (nextUserId) {
              await this.assertUserCanBeLinked(
                manager,
                nextUserId,
                id,
              );
            }

            trainer.userId = nextUserId;
            accountLinkChanged = true;
          }

          delete changes.userId;
        }

        Object.assign(trainer, changes);
        trainer.updatedBy = actorUserId;

        const savedTrainer = await trainerRepository.save(trainer);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'TRAINER_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Trainer information updated.',
            oldValues,
            newValues: this.snapshotTrainer(savedTrainer),
            ...requestInfo,
          },
          manager,
        );

        if (accountLinkChanged) {
          await this.auditLogsService.record(
            {
              actorUserId,
              action: 'TRAINER_ACCOUNT_LINKED',
              entityType: AUDIT_ENTITY_TYPE,
              entityId: id,
              description: savedTrainer.userId
                ? 'User account linked to trainer.'
                : 'User account unlinked from trainer.',
              oldValues: { userId: oldValues.userId },
              newValues: { userId: savedTrainer.userId ?? null },
              ...requestInfo,
            },
            manager,
          );
        }

        return savedTrainer;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A unique value is already in use.');
      }

      throw error;
    }
  }

  /**
   * Trainer self-service update. Status and account linking can only be
   * changed through the administrative endpoints.
   */
  async updateMe(
    dto: UpdateTrainerDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Trainer> {
    if (dto.status !== undefined || dto.userId !== undefined) {
      throw new ForbiddenException(
        'Trainers cannot update their own status or linked user account.',
      );
    }

    const trainer = await this.findMe(actorUserId);

    return this.update(trainer.id, dto, actorUserId, requestInfo);
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Trainer> {
    return this.dataSource.transaction(async (manager) => {
      const trainerRepository = manager.getRepository(Trainer);

      const trainer = await trainerRepository.findOne({
        where: { id },
      });

      if (!trainer) {
        throw new NotFoundException('Trainer not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'trainers.update',
        trainer,
      );

      const oldValues = this.snapshotTrainer(trainer);

      trainer.status = TrainerStatus.INACTIVE;
      trainer.updatedBy = actorUserId;

      const savedTrainer = await trainerRepository.save(trainer);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'TRAINER_DEACTIVATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Trainer deactivated.',
          oldValues,
          newValues: this.snapshotTrainer(savedTrainer),
          ...requestInfo,
        },
        manager,
      );

      return savedTrainer;
    });
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const trainerRepository = manager.getRepository(Trainer);

      const trainer = await trainerRepository.findOne({
        where: { id },
      });

      if (!trainer) {
        throw new NotFoundException('Trainer not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'trainers.delete',
        trainer,
      );

      const oldValues = this.snapshotTrainer(trainer);

      trainer.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await trainerRepository.save(trainer);
      await trainerRepository.softRemove(trainer);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'TRAINER_DELETED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Trainer soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );
    });
  }

  async restore(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Trainer> {
    return this.dataSource.transaction(async (manager) => {
      const trainerRepository = manager.getRepository(Trainer);

      const trainer = await trainerRepository.findOne({
        where: { id },
        withDeleted: true,
      });

      if (!trainer) {
        throw new NotFoundException('Trainer record not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'trainers.update',
        trainer,
      );

      if (!trainer.deletedAt) {
        throw new BadRequestException('Trainer is not deleted.');
      }

      await trainerRepository.restore(id);

      const restoredTrainer = await trainerRepository.findOne({
        where: { id },
      });

      if (!restoredTrainer) {
        throw new NotFoundException('Trainer not found.');
      }

      restoredTrainer.updatedBy = actorUserId;

      const savedTrainer = await trainerRepository.save(restoredTrainer);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'TRAINER_RESTORED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Trainer restored.',
          oldValues: { deletedAt: trainer.deletedAt },
          newValues: this.snapshotTrainer(savedTrainer),
          ...requestInfo,
        },
        manager,
      );

      return savedTrainer;
    });
  }
}
