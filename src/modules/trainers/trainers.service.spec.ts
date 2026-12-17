import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TrainersService } from './trainers.service.js';
import { Trainer } from './entities/trainer.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { StudentGender } from '../students/enums/student-gender.enum.js';
import { QueryTrainerDto } from './dto/query-trainer.dto.js';
import { TrainerEmploymentType } from './enums/trainer-employment-type.enum.js';
import { TrainerStatus } from './enums/trainer-status.enum.js';

const TRAINER_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f701';
const OTHER_TRAINER_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c7d';
const USER_ID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f702';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return {
    id: TRAINER_ID,
    trainerCode: 'TRN-2026-000001',
    userId: null,
    user: null,
    firstName: 'Dara',
    lastName: 'Sok',
    gender: StudentGender.MALE,
    dateOfBirth: '1995-05-20',
    email: 'dara.trainer@example.com',
    phone: '012345678',
    address: 'Phnom Penh, Cambodia',
    qualification: 'Bachelor of Information Technology',
    specialization: 'Web Development',
    experienceYears: 5,
    bio: 'Experienced web development instructor.',
    employmentType: TrainerEmploymentType.FULL_TIME,
    hireDate: '2026-12-01',
    status: TrainerStatus.ACTIVE,
    notes: 'Experienced programming trainer',
    createdBy: ACTOR_ID,
    updatedBy: null,
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

describe('TrainersService', () => {
  let service: TrainersService;

  let trainerRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txTrainerRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    softRemove: ReturnType<typeof vi.fn>;
    restore: ReturnType<typeof vi.fn>;
  };
  let txUserRepository: { findOne: ReturnType<typeof vi.fn> };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    trainerRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    txTrainerRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<Trainer>) => input as Trainer),
      save: vi.fn(async (trainer: Trainer) => trainer),
      softRemove: vi.fn(async (trainer: Trainer) => trainer),
      restore: vi.fn().mockResolvedValue(undefined),
    };
    txUserRepository = { findOne: vi.fn() };

    manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === Trainer ? txTrainerRepository : txUserRepository,
      ),
      query: vi.fn().mockResolvedValue([{ sequence: '7' }]),
    };

    const dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrainersService,
        {
          provide: getRepositoryToken(Trainer),
          useValue: trainerRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: DataScopeService, useValue: dataScopeService },
      ],
    }).compile();

    service = module.get<TrainersService>(TrainersService);
  });

  describe('create', () => {
    const dto = {
      firstName: 'Dara',
      lastName: 'Sok',
      gender: StudentGender.MALE,
      email: 'dara.trainer@example.com',
      specialization: 'Web Development',
      experienceYears: 5,
    };

    it('generates a trainer code from the sequence and records an audit event', async () => {
      const saved = buildTrainer();
      txTrainerRepository.save.mockResolvedValue(saved);

      await expect(
        service.create(dto, ACTOR_ID, {
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
      ).resolves.toBe(saved);

      const year = new Date().getFullYear();

      expect(manager.query).toHaveBeenCalledWith(
        `SELECT nextval('trainer_code_seq') AS sequence`,
      );
      expect(txTrainerRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          trainerCode: `TRN-${year}-000007`,
          firstName: 'Dara',
          lastName: 'Sok',
          experienceYears: 5,
          employmentType: TrainerEmploymentType.FULL_TIME,
          status: TrainerStatus.ACTIVE,
          createdBy: ACTOR_ID,
          userId: null,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'TRAINER_CREATED',
          entityType: 'TRAINER',
          entityId: saved.id,
          description: 'Trainer profile created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
    });

    it('defaults experience years to zero when omitted', async () => {
      const saved = buildTrainer();
      txTrainerRepository.save.mockResolvedValue(saved);

      await service.create(
        { firstName: 'Dara', lastName: 'Sok' },
        ACTOR_ID,
      );

      expect(txTrainerRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          experienceYears: 0,
          gender: null,
          dateOfBirth: null,
          hireDate: null,
        }),
      );
    });

    it('links a user account when it exists and is not already linked', async () => {
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });
      txTrainerRepository.findOne.mockResolvedValue(null);

      await service.create({ ...dto, userId: USER_ID }, ACTOR_ID);

      expect(txTrainerRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
      );
    });

    it('rejects a missing linked user account', async () => {
      txUserRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create({ ...dto, userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txTrainerRepository.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('rejects a user account already linked to another trainer', async () => {
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });
      txTrainerRepository.findOne.mockResolvedValue(
        buildTrainer({ id: OTHER_TRAINER_ID, userId: USER_ID }),
      );

      await expect(
        service.create({ ...dto, userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(txTrainerRepository.findOne).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        withDeleted: true,
      });
      expect(txTrainerRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txTrainerRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    function createQueryBuilder() {
      const qb = {
        orderBy: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        take: vi.fn().mockReturnThis(),
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[buildTrainer()], 1]),
      };
      trainerRepository.createQueryBuilder.mockReturnValue(qb);
      return qb;
    }

    it('applies search, status, employment type filters, and pagination', async () => {
      const qb = createQueryBuilder();

      await expect(
        service.findAll(
          {
            page: 2,
            limit: 5,
            search: '  Web ',
            status: TrainerStatus.ACTIVE,
            employmentType: TrainerEmploymentType.FULL_TIME,
          },
          ACTOR_ID,
        ),
      ).resolves.toEqual({
        data: [buildTrainer()],
        pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('trainer.trainerCode ILIKE :search'),
        { search: '%Web%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('trainer.specialization ILIKE :search'),
        { search: '%Web%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'trainer.status = :status',
        { status: TrainerStatus.ACTIVE },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'trainer.employmentType = :employmentType',
        { employmentType: TrainerEmploymentType.FULL_TIME },
      );
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
    });

    it('restricts an OWN scope to the actor trainer profile', async () => {
      const qb = createQueryBuilder();
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await service.findAll({} as QueryTrainerDto, ACTOR_ID);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'trainer.userId = :actorUserId',
        { actorUserId: ACTOR_ID },
      );
      expect(dataScopeService.requireScope).toHaveBeenCalledWith(
        ACTOR_ID,
        'trainers.read',
      );
    });

    it('denies the ASSIGNED scope until batches exist', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      await expect(
        service.findAll({} as QueryTrainerDto, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(trainerRepository.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('returns a trainer for an ALL scope actor', async () => {
      const trainer = buildTrainer();
      trainerRepository.findOne.mockResolvedValue(trainer);

      await expect(service.findOne(TRAINER_ID, ACTOR_ID)).resolves.toBe(
        trainer,
      );
    });

    it('throws NotFoundException when the trainer does not exist', async () => {
      trainerRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(TRAINER_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a trainer outside the actor OWN scope', async () => {
      trainerRepository.findOne.mockResolvedValue(
        buildTrainer({ userId: USER_ID }),
      );
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(
        service.findOne(TRAINER_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows the actor own profile under OWN scope', async () => {
      const trainer = buildTrainer({ userId: ACTOR_ID });
      trainerRepository.findOne.mockResolvedValue(trainer);
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      await expect(service.findOne(TRAINER_ID, ACTOR_ID)).resolves.toBe(
        trainer,
      );
    });

    it('denies the ASSIGNED scope', async () => {
      trainerRepository.findOne.mockResolvedValue(buildTrainer());
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      await expect(
        service.findOne(TRAINER_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findMe and updateMe', () => {
    it('resolves the trainer profile from the actor user id', async () => {
      const trainer = buildTrainer({ userId: ACTOR_ID });
      trainerRepository.findOne.mockResolvedValue(trainer);

      await expect(service.findMe(ACTOR_ID)).resolves.toBe(trainer);
      expect(trainerRepository.findOne).toHaveBeenCalledWith({
        where: { userId: ACTOR_ID },
      });
    });

    it('throws NotFoundException when the actor has no trainer profile', async () => {
      trainerRepository.findOne.mockResolvedValue(null);

      await expect(service.findMe(ACTOR_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rejects status and account changes through self-service', async () => {
      await expect(
        service.updateMe(
          { status: TrainerStatus.SUSPENDED },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.updateMe(
          { userId: USER_ID },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(trainerRepository.findOne).not.toHaveBeenCalled();
    });

    it('updates the actor own profile through the shared update flow', async () => {
      const trainer = buildTrainer({ userId: ACTOR_ID });
      trainerRepository.findOne.mockResolvedValue(trainer);
      txTrainerRepository.findOne.mockResolvedValue(trainer);
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      const result = await service.updateMe(
        { specialization: 'Full Stack Development' },
        ACTOR_ID,
      );

      expect(result.specialization).toBe('Full Stack Development');
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_UPDATED',
          entityId: TRAINER_ID,
        }),
        manager,
      );
    });
  });

  describe('update', () => {
    it('updates only provided fields and records before-and-after audit values', async () => {
      const trainer = buildTrainer();
      txTrainerRepository.findOne.mockResolvedValue(trainer);

      const result = await service.update(
        TRAINER_ID,
        {
          specialization: 'Full Stack Development',
          firstName: undefined as unknown as string,
        },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.specialization).toBe('Full Stack Development');
      expect(result.firstName).toBe('Dara');
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'TRAINER_UPDATED',
          entityType: 'TRAINER',
          entityId: TRAINER_ID,
          description: 'Trainer information updated.',
          oldValues: expect.objectContaining({
            specialization: 'Web Development',
          }),
          newValues: expect.objectContaining({
            specialization: 'Full Stack Development',
          }),
          requestId: 'request-2',
        }),
        manager,
      );

      const auditInput = auditLogsService.record.mock.calls[0][0] as {
        oldValues: Record<string, unknown>;
        newValues: Record<string, unknown>;
      };
      expect(auditInput.oldValues).not.toHaveProperty('address');
      expect(auditInput.oldValues).not.toHaveProperty('bio');
      expect(auditInput.oldValues).not.toHaveProperty('notes');
    });

    it('links a free user account and records an account-linked audit event', async () => {
      txTrainerRepository.findOne
        .mockResolvedValueOnce(buildTrainer())
        .mockResolvedValueOnce(null);
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });

      const result = await service.update(
        TRAINER_ID,
        { userId: USER_ID },
        ACTOR_ID,
      );

      expect(result.userId).toBe(USER_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_ACCOUNT_LINKED',
          entityId: TRAINER_ID,
          oldValues: { userId: null },
          newValues: { userId: USER_ID },
        }),
        manager,
      );
    });

    it('rejects linking a user account already used by another trainer', async () => {
      txTrainerRepository.findOne
        .mockResolvedValueOnce(buildTrainer())
        .mockResolvedValueOnce(
          buildTrainer({ id: OTHER_TRAINER_ID, userId: USER_ID }),
        );
      txUserRepository.findOne.mockResolvedValue({ id: USER_ID });

      await expect(
        service.update(TRAINER_ID, { userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(txTrainerRepository.save).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });

    it('rejects linking a missing user account', async () => {
      txTrainerRepository.findOne.mockResolvedValue(buildTrainer());
      txUserRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(TRAINER_ID, { userId: USER_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('allows unlinking a user account with null', async () => {
      txTrainerRepository.findOne.mockResolvedValue(
        buildTrainer({ userId: USER_ID }),
      );

      const result = await service.update(
        TRAINER_ID,
        { userId: null as unknown as string },
        ACTOR_ID,
      );

      expect(result.userId).toBeNull();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_ACCOUNT_LINKED',
          description: 'User account unlinked from trainer.',
        }),
        manager,
      );
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txTrainerRepository.findOne.mockResolvedValue(buildTrainer());
      txTrainerRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(
          TRAINER_ID,
          { firstName: 'Dara' },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('deactivate', () => {
    it('sets the status to inactive and records an audit event', async () => {
      txTrainerRepository.findOne.mockResolvedValue(buildTrainer());

      const result = await service.deactivate(TRAINER_ID, ACTOR_ID);

      expect(result.status).toBe(TrainerStatus.INACTIVE);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_DEACTIVATED',
          entityType: 'TRAINER',
          entityId: TRAINER_ID,
          newValues: expect.objectContaining({
            status: TrainerStatus.INACTIVE,
          }),
        }),
        manager,
      );
    });
  });

  describe('remove', () => {
    it('soft-removes the trainer and records an audit event', async () => {
      const trainer = buildTrainer();
      txTrainerRepository.findOne.mockResolvedValue(trainer);

      await expect(
        service.remove(TRAINER_ID, ACTOR_ID),
      ).resolves.toBeUndefined();

      expect(txTrainerRepository.softRemove).toHaveBeenCalledWith(trainer);
      expect(trainer.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_DELETED',
          entityType: 'TRAINER',
          entityId: TRAINER_ID,
        }),
        manager,
      );
    });
  });

  describe('restore', () => {
    it('restores a soft-deleted trainer and records an audit event', async () => {
      const deletedTrainer = buildTrainer({
        deletedAt: new Date('2026-12-17T00:00:00.000Z'),
      });
      const restoredTrainer = buildTrainer();
      txTrainerRepository.findOne
        .mockResolvedValueOnce(deletedTrainer)
        .mockResolvedValueOnce(restoredTrainer);

      const result = await service.restore(TRAINER_ID, ACTOR_ID);

      expect(txTrainerRepository.restore).toHaveBeenCalledWith(TRAINER_ID);
      expect(result.updatedBy).toBe(ACTOR_ID);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TRAINER_RESTORED',
          entityType: 'TRAINER',
          entityId: TRAINER_ID,
        }),
        manager,
      );
    });

    it('rejects restoring a trainer that is not deleted', async () => {
      txTrainerRepository.findOne.mockResolvedValue(buildTrainer());

      await expect(
        service.restore(TRAINER_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txTrainerRepository.restore).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the trainer record is missing', async () => {
      txTrainerRepository.findOne.mockResolvedValue(null);

      await expect(
        service.restore(TRAINER_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
