import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';
import { User } from '../users/entities/user.entity.js';
import { RolesService } from './roles.service.js';
import { DataSource } from 'typeorm';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

describe('RolesService', () => {
  let service: RolesService;
  let dataSource: { transaction: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let roleRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let userRoleRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let userRepository: {
    findOne: ReturnType<typeof vi.fn>;
  };

  const actorId = '00000000-0000-4000-8000-000000000001';
  const userId = '00000000-0000-4000-8000-000000000002';
  const roleId = '00000000-0000-4000-8000-000000000003';

  const superAdminAssignment = {
    id: 'super-admin-assignment',
    userId: actorId,
    roleId: 'super-admin-role',
  };

  beforeEach(async () => {
    roleRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((value: Partial<Role>) => value),
      save: vi.fn((value: Partial<Role>) => Promise.resolve(value)),
    };
    userRoleRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
      count: vi.fn(),
      create: vi.fn((value: Partial<UserRole>) => value),
      save: vi.fn((value: Partial<UserRole>) => Promise.resolve(value)),
      remove: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    userRepository = {
      findOne: vi.fn(),
    };

    const repositoryByTarget = new Map<unknown, unknown>([
      [Role, roleRepository],
      [UserRole, userRoleRepository],
      [User, userRepository],
    ]);
    const manager = {
      getRepository: vi.fn((target: unknown) =>
        repositoryByTarget.get(target),
      ),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };
    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: getRepositoryToken(Role), useValue: roleRepository },
        {
          provide: getRepositoryToken(UserRole),
          useValue: userRoleRepository,
        },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<RolesService>(RolesService);
  });

  it('lists roles newest first', async () => {
    const roles = [{ id: 'role-1' }] as Role[];
    roleRepository.find.mockResolvedValue(roles);

    await expect(service.findAll()).resolves.toBe(roles);
    expect(roleRepository.find).toHaveBeenCalledWith({
      order: { createdAt: 'DESC' },
    });
  });

  it('finds a role by id and by code', async () => {
    const role = { id: 'role-1', code: 'ADMIN' } as Role;
    roleRepository.findOne.mockResolvedValue(role);

    await expect(service.findById('role-1')).resolves.toBe(role);
    expect(roleRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'role-1' },
    });

    await expect(service.findByCode('ADMIN')).resolves.toBe(role);
    expect(roleRepository.findOne).toHaveBeenCalledWith({
      where: { code: 'ADMIN' },
    });
  });

  it('throws when a role id does not exist', async () => {
    roleRepository.findOne.mockResolvedValue(null);

    await expect(service.findById(roleId)).rejects.toThrow(
      NotFoundException,
    );
  });

  describe('create', () => {
    const dto = {
      name: 'Receptionist',
      code: 'RECEPTIONIST',
      description: 'Manages reception operations',
    };

    it('rejects actors that are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.create(dto, actorId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(roleRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a duplicate role code', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({ id: roleId, code: 'RECEPTIONIST' });

      await expect(service.create(dto, actorId)).rejects.toThrow(
        ConflictException,
      );
      expect(roleRepository.save).not.toHaveBeenCalled();
    });

    it('creates a custom active role', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue(null);

      const result = await service.create(dto, actorId);

      expect(roleRepository.create).toHaveBeenCalledWith({
        name: 'Receptionist',
        code: 'RECEPTIONIST',
        description: 'Manages reception operations',
        isSystem: false,
        isActive: true,
      });
      expect(result).toMatchObject({
        name: 'Receptionist',
        code: 'RECEPTIONIST',
        isSystem: false,
        isActive: true,
      });
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: actorId,
          action: 'ROLE_CREATED',
          entityType: 'ROLE',
          description: 'Role created.',
          newValues: expect.objectContaining({
            name: 'Receptionist',
            code: 'RECEPTIONIST',
            isActive: true,
          }),
        }),
        expect.anything(),
      );
    });

    it('maps a unique-constraint race to a conflict', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue(null);
      roleRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, actorId)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('rejects actors that are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(roleId, { name: 'New name' }, actorId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('protects system roles', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'SUPER_ADMIN',
        isSystem: true,
      });

      await expect(
        service.update(roleId, { name: 'New name' }, actorId),
      ).rejects.toThrow(ForbiddenException);
      expect(roleRepository.save).not.toHaveBeenCalled();
    });

    it('rejects changing the code to an existing code', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne
        .mockResolvedValueOnce({
          id: roleId,
          code: 'RECEPTIONIST',
          isSystem: false,
        })
        .mockResolvedValueOnce({ id: 'other', code: 'ADMIN' });

      await expect(
        service.update(roleId, { code: 'ADMIN' }, actorId),
      ).rejects.toThrow(ConflictException);
    });

    it('updates a custom role', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'RECEPTIONIST',
        name: 'Receptionist',
        isSystem: false,
      });

      const result = await service.update(
        roleId,
        { name: 'Senior Receptionist' },
        actorId,
      );

      expect(result).toMatchObject({
        id: roleId,
        name: 'Senior Receptionist',
      });
      expect(roleRepository.save).toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: actorId,
          action: 'ROLE_UPDATED',
          entityType: 'ROLE',
          oldValues: expect.objectContaining({
            name: 'Receptionist',
            code: 'RECEPTIONIST',
          }),
          newValues: expect.objectContaining({
            name: 'Senior Receptionist',
            code: 'RECEPTIONIST',
          }),
        }),
        expect.anything(),
      );
    });
  });

  describe('deactivate', () => {
    it('rejects actors that are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(service.deactivate(roleId, actorId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('protects system roles', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'STUDENT',
        isSystem: true,
      });

      await expect(service.deactivate(roleId, actorId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses to deactivate a role that is still assigned', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'RECEPTIONIST',
        isSystem: false,
        isActive: true,
      });
      userRoleRepository.count.mockResolvedValue(2);

      await expect(service.deactivate(roleId, actorId)).rejects.toThrow(
        BadRequestException,
      );
      expect(roleRepository.save).not.toHaveBeenCalled();
    });

    it('deactivates an unassigned custom role', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'RECEPTIONIST',
        isSystem: false,
        isActive: true,
      });
      userRoleRepository.count.mockResolvedValue(0);

      await expect(service.deactivate(roleId, actorId)).resolves.toEqual({
        message: 'Role deactivated successfully',
      });
      expect(roleRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: actorId,
          action: 'ROLE_DEACTIVATED',
          entityType: 'ROLE',
          entityId: roleId,
          oldValues: expect.objectContaining({ isActive: true }),
          newValues: expect.objectContaining({ isActive: false }),
        }),
        expect.anything(),
      );
    });
  });

  describe('assignRole', () => {
    it('rejects actors that are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(
        service.assignRole(userId, roleId, actorId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws when the user does not exist', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.assignRole(userId, roleId, actorId),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws when the role is missing or inactive', async () => {
      userRoleRepository.findOne.mockResolvedValue(superAdminAssignment);
      userRepository.findOne.mockResolvedValue({ id: userId });
      roleRepository.findOne.mockResolvedValue(null);

      await expect(
        service.assignRole(userId, roleId, actorId),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects duplicate assignments', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce({ id: 'existing' });
      userRepository.findOne.mockResolvedValue({ id: userId });
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        isActive: true,
      });

      await expect(
        service.assignRole(userId, roleId, actorId),
      ).rejects.toThrow(ConflictException);
    });

    it('creates an assignment and records the actor', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(null);
      userRepository.findOne.mockResolvedValue({ id: userId });
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'TRAINER',
        isActive: true,
      });

      const result = await service.assignRole(userId, roleId, actorId);

      expect(userRoleRepository.create).toHaveBeenCalledWith({
        userId,
        roleId,
        assignedBy: actorId,
      });
      expect(result).toMatchObject({
        userId,
        roleId,
        assignedBy: actorId,
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: actorId,
          action: 'ROLE_ASSIGNED',
          entityType: 'USER_ROLE',
          description: 'Role assigned to user.',
          oldValues: null,
          newValues: {
            userId,
            roleId,
            roleCode: 'TRAINER',
          },
        }),
        expect.anything(),
      );
    });

    it('forwards request metadata to the audit log', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(null);
      userRepository.findOne.mockResolvedValue({ id: userId });
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        code: 'TRAINER',
        isActive: true,
      });

      await service.assignRole(userId, roleId, actorId, {
        ipAddress: '127.0.0.1',
        userAgent: 'vitest-agent',
        requestId: 'request-123',
      });

      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-123',
        }),
        expect.anything(),
      );
    });

    it('maps a unique-constraint race to a conflict', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(null);
      userRepository.findOne.mockResolvedValue({ id: userId });
      roleRepository.findOne.mockResolvedValue({
        id: roleId,
        isActive: true,
      });
      userRoleRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.assignRole(userId, roleId, actorId),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('findUserRoles', () => {
    it('throws when the user does not exist', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.findUserRoles(userId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lists active role assignments for a user', async () => {
      const userRoles = [{ id: 'assignment-1' }] as UserRole[];
      userRepository.findOne.mockResolvedValue({ id: userId });
      userRoleRepository.find.mockResolvedValue(userRoles);

      await expect(service.findUserRoles(userId)).resolves.toBe(userRoles);
      expect(userRoleRepository.find).toHaveBeenCalledWith({
        where: { userId, role: { isActive: true } },
        relations: { role: true },
        order: { assignedAt: 'DESC' },
      });
    });
  });

  describe('removeRole', () => {
    it('rejects actors that are not Super Admin', async () => {
      userRoleRepository.findOne.mockResolvedValue(null);

      await expect(
        service.removeRole(userId, roleId, actorId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws when the assignment does not exist', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(null);

      await expect(
        service.removeRole(userId, roleId, actorId),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents removing the last Super Admin', async () => {
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce({
          id: 'assignment-1',
          userId,
          roleId,
          role: { code: 'SUPER_ADMIN' },
        });
      const queryBuilder = {
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(1),
      };
      userRoleRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      await expect(
        service.removeRole(userId, roleId, actorId),
      ).rejects.toThrow(BadRequestException);
      expect(userRoleRepository.remove).not.toHaveBeenCalled();
    });

    it('removes a non-Super-Admin assignment', async () => {
      const assignment = {
        id: 'assignment-1',
        userId,
        roleId,
        role: { code: 'RECEPTIONIST' },
      };
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(assignment);

      await expect(
        service.removeRole(userId, roleId, actorId),
      ).resolves.toEqual({ message: 'Role removed successfully' });
      expect(userRoleRepository.remove).toHaveBeenCalledWith(assignment);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: actorId,
          action: 'ROLE_REMOVED',
          entityType: 'USER_ROLE',
          entityId: assignment.id,
          oldValues: {
            userId,
            roleId,
            roleCode: 'RECEPTIONIST',
          },
          newValues: null,
        }),
        expect.anything(),
      );
    });

    it('allows removing a Super Admin when another one exists', async () => {
      const assignment = {
        id: 'assignment-1',
        userId,
        roleId,
        role: { code: 'SUPER_ADMIN' },
      };
      userRoleRepository.findOne
        .mockResolvedValueOnce(superAdminAssignment)
        .mockResolvedValueOnce(assignment);
      const queryBuilder = {
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getCount: vi.fn().mockResolvedValue(2),
      };
      userRoleRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      await expect(
        service.removeRole(userId, roleId, actorId),
      ).resolves.toEqual({ message: 'Role removed successfully' });
      expect(userRoleRepository.remove).toHaveBeenCalledWith(assignment);
    });
  });
});
