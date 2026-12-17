import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { Permission } from './entities/permission.entity.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';
import { PermissionsService } from './permissions.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

describe('PermissionsService', () => {
  let service: PermissionsService;
  let permissionRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let rolePermissionRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let roleRepository: { findOne: ReturnType<typeof vi.fn> };
  let userRoleRepository: { findOne: ReturnType<typeof vi.fn> };
  let insertQueryBuilder: {
    insert: ReturnType<typeof vi.fn>;
    into: ReturnType<typeof vi.fn>;
    values: ReturnType<typeof vi.fn>;
    orIgnore: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
  };
  let transaction: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    permissionRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    rolePermissionRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
      remove: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    roleRepository = { findOne: vi.fn() };
    userRoleRepository = { findOne: vi.fn() };
    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    insertQueryBuilder = {
      insert: vi.fn(),
      into: vi.fn(),
      values: vi.fn(),
      orIgnore: vi.fn(),
      execute: vi.fn(),
    };
    insertQueryBuilder.insert.mockReturnValue(insertQueryBuilder);
    insertQueryBuilder.into.mockReturnValue(insertQueryBuilder);
    insertQueryBuilder.values.mockReturnValue(insertQueryBuilder);
    insertQueryBuilder.orIgnore.mockReturnValue(insertQueryBuilder);
    insertQueryBuilder.execute.mockResolvedValue({ identifiers: [] });
    rolePermissionRepository.createQueryBuilder.mockReturnValue(
      insertQueryBuilder,
    );

    transaction = vi.fn(async (work: (manager: unknown) => Promise<void>) =>
      work({
        getRepository: () => rolePermissionRepository,
      }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsService,
        {
          provide: getRepositoryToken(Permission),
          useValue: permissionRepository,
        },
        {
          provide: getRepositoryToken(RolePermission),
          useValue: rolePermissionRepository,
        },
        {
          provide: getRepositoryToken(Role),
          useValue: roleRepository,
        },
        {
          provide: getRepositoryToken(UserRole),
          useValue: userRoleRepository,
        },
        {
          provide: DataSource,
          useValue: { transaction },
        },
        {
          provide: AuditLogsService,
          useValue: auditLogsService,
        },
      ],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
  });

  it('lists permissions ordered by module and code', async () => {
    const permissions = [{ id: 'permission-1' }] as Permission[];
    permissionRepository.find.mockResolvedValue(permissions);

    await expect(service.findAll()).resolves.toBe(permissions);
    expect(permissionRepository.find).toHaveBeenCalledWith({
      order: { module: 'ASC', code: 'ASC' },
    });
  });

  it('finds a permission by id and by code', async () => {
    const permission = {
      id: 'permission-1',
      code: 'students.create',
    } as Permission;
    permissionRepository.findOne.mockResolvedValue(permission);

    await expect(service.findById('permission-1')).resolves.toBe(permission);
    expect(permissionRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'permission-1' },
    });

    await expect(service.findByCode('students.create')).resolves.toBe(
      permission,
    );
    expect(permissionRepository.findOne).toHaveBeenCalledWith({
      where: { code: 'students.create' },
    });
  });

  it('lists distinct permission modules ordered alphabetically', async () => {
    const queryBuilder = {
      select: vi.fn(),
      orderBy: vi.fn(),
      getRawMany: vi.fn(),
    };
    queryBuilder.select.mockReturnValue(queryBuilder);
    queryBuilder.orderBy.mockReturnValue(queryBuilder);
    queryBuilder.getRawMany.mockResolvedValue([
      { module: 'attendance' },
      { module: 'students' },
    ]);
    permissionRepository.createQueryBuilder.mockReturnValue(queryBuilder);

    await expect(service.findModules()).resolves.toEqual([
      'attendance',
      'students',
    ]);
    expect(permissionRepository.createQueryBuilder).toHaveBeenCalledWith(
      'permission',
    );
    expect(queryBuilder.select).toHaveBeenCalledWith(
      'DISTINCT permission.module',
      'module',
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'permission.module',
      'ASC',
    );
  });

  it('returns a role and its assigned permissions', async () => {
    const role = {
      id: 'role-1',
      name: 'Trainer',
      code: 'TRAINER',
    } as Role;
    const permission = {
      id: 'permission-1',
      code: 'attendance.read',
      module: 'attendance',
    } as Permission;
    roleRepository.findOne.mockResolvedValue(role);
    rolePermissionRepository.find.mockResolvedValue([
      { id: 'assignment-1', permission } as RolePermission,
    ]);

    await expect(service.findRolePermissions('role-1')).resolves.toEqual({
      role: { id: 'role-1', name: 'Trainer', code: 'TRAINER' },
      permissions: [permission],
    });
    expect(roleRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'role-1' },
    });
    expect(rolePermissionRepository.find).toHaveBeenCalledWith({
      where: { roleId: 'role-1' },
      relations: { permission: true },
      order: {
        permission: {
          module: 'ASC',
          code: 'ASC',
        },
      },
    });
  });

  it('throws NotFoundException when the role does not exist', async () => {
    roleRepository.findOne.mockResolvedValue(null);

    await expect(
      service.findRolePermissions('role-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects assignment when the actor is not a Super Admin', async () => {
    userRoleRepository.findOne.mockResolvedValue(null);

    await expect(
      service.assignPermissions('user-1', 'role-1', ['permission-1']),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects assignment to a non-existing or inactive role', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    roleRepository.findOne.mockResolvedValue(null);

    await expect(
      service.assignPermissions('user-1', 'role-1', ['permission-1']),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects assignment when a permission ID is invalid', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    roleRepository.findOne.mockResolvedValue({ id: 'role-1' } as Role);
    permissionRepository.find.mockResolvedValue([
      { id: 'permission-1' } as Permission,
    ]);

    await expect(
      service.assignPermissions('user-1', 'role-1', [
        'permission-1',
        'permission-2',
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('assigns permissions using an idempotent insert', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    permissionRepository.find.mockResolvedValue([
      { id: 'permission-1', code: 'users.read' } as Permission,
      { id: 'permission-2', code: 'users.update' } as Permission,
    ]);
    rolePermissionRepository.find.mockResolvedValue([]);
    const updatedRole = {
      id: 'role-1',
      name: 'Trainer',
      code: 'TRAINER',
    } as Role;
    roleRepository.findOne
      .mockResolvedValueOnce({
        id: 'role-1',
        code: 'TRAINER',
      } as Role)
      .mockResolvedValueOnce(updatedRole);

    await expect(
      service.assignPermissions(
        'user-1',
        'role-1',
        ['permission-1', 'permission-2'],
        {
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-123',
        },
      ),
    ).resolves.toEqual({
      role: { id: 'role-1', name: 'Trainer', code: 'TRAINER' },
      permissions: [],
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(rolePermissionRepository.find).toHaveBeenCalledWith({
      where: {
        roleId: 'role-1',
        permissionId: expect.anything(),
      },
    });
    expect(insertQueryBuilder.values).toHaveBeenCalledWith([
      { roleId: 'role-1', permissionId: 'permission-1' },
      { roleId: 'role-1', permissionId: 'permission-2' },
    ]);
    expect(insertQueryBuilder.orIgnore).toHaveBeenCalledTimes(1);
    expect(insertQueryBuilder.execute).toHaveBeenCalledTimes(1);
    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user-1',
        action: 'PERMISSIONS_ASSIGNED',
        entityType: 'ROLE',
        entityId: 'role-1',
        newValues: {
          roleId: 'role-1',
          roleCode: 'TRAINER',
          permissionIds: ['permission-1', 'permission-2'],
          permissionCodes: ['users.read', 'users.update'],
        },
        ipAddress: '127.0.0.1',
        userAgent: 'vitest-agent',
        requestId: 'request-123',
      }),
      expect.anything(),
    );
  });

  it('does not insert or audit when all requested permissions already exist', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    permissionRepository.find.mockResolvedValue([
      { id: 'permission-1', code: 'users.read' } as Permission,
    ]);
    rolePermissionRepository.find
      .mockResolvedValueOnce([
        {
          id: 'assignment-2',
          roleId: 'role-1',
          permissionId: 'permission-1',
        } as RolePermission,
      ])
      .mockResolvedValueOnce([]);
    roleRepository.findOne
      .mockResolvedValueOnce({
        id: 'role-1',
        code: 'TRAINER',
      } as Role)
      .mockResolvedValueOnce({
        id: 'role-1',
        name: 'Trainer',
        code: 'TRAINER',
      } as Role);

    await expect(
      service.assignPermissions('user-1', 'role-1', ['permission-1']),
    ).resolves.toEqual({
      role: { id: 'role-1', name: 'Trainer', code: 'TRAINER' },
      permissions: [],
    });
    expect(insertQueryBuilder.execute).not.toHaveBeenCalled();
    expect(auditLogsService.record).not.toHaveBeenCalled();
  });

  it('rejects removal when the actor is not a Super Admin', async () => {
    userRoleRepository.findOne.mockResolvedValue(null);

    await expect(
      service.removePermission('user-1', 'role-1', 'permission-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('throws NotFoundException when the permission is not assigned', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    rolePermissionRepository.findOne.mockResolvedValue(null);

    await expect(
      service.removePermission('user-1', 'role-1', 'permission-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('removes an assigned permission', async () => {
    userRoleRepository.findOne.mockResolvedValue({ id: 'assignment-1' });
    const assignment = {
      id: 'assignment-1',
      roleId: 'role-1',
      permissionId: 'permission-1',
      role: { code: 'TRAINER' },
      permission: { code: 'users.read' },
    } as RolePermission;
    rolePermissionRepository.findOne.mockResolvedValue(assignment);
    rolePermissionRepository.remove.mockResolvedValue(assignment);

    await expect(
      service.removePermission(
        'user-1',
        'role-1',
        'permission-1',
        {
          ipAddress: '127.0.0.1',
          userAgent: 'vitest-agent',
          requestId: 'request-123',
        },
      ),
    ).resolves.toEqual({
      message: 'Permission removed from role successfully.',
    });
    expect(rolePermissionRepository.findOne).toHaveBeenCalledWith({
      where: {
        roleId: 'role-1',
        permissionId: 'permission-1',
      },
      relations: {
        role: true,
        permission: true,
      },
    });
    expect(rolePermissionRepository.remove).toHaveBeenCalledWith(assignment);
    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user-1',
        action: 'PERMISSION_REMOVED',
        entityType: 'ROLE_PERMISSION',
        entityId: 'assignment-1',
        oldValues: {
          roleId: 'role-1',
          roleCode: 'TRAINER',
          permissionId: 'permission-1',
          permissionCode: 'users.read',
        },
        newValues: null,
        ipAddress: '127.0.0.1',
        userAgent: 'vitest-agent',
        requestId: 'request-123',
      }),
      expect.anything(),
    );
  });
});
