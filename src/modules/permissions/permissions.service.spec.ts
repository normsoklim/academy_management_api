import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { Permission } from './entities/permission.entity.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { PermissionsService } from './permissions.service.js';

describe('PermissionsService', () => {
  let service: PermissionsService;
  let permissionRepository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let rolePermissionRepository: { find: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    permissionRepository = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    rolePermissionRepository = {
      find: vi.fn(),
    };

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

  it('finds role permission assignments with their permissions', async () => {
    const rolePermissions = [{ id: 'assignment-1' }] as RolePermission[];
    rolePermissionRepository.find.mockResolvedValue(rolePermissions);

    await expect(service.findRolePermissions('role-1')).resolves.toBe(
      rolePermissions,
    );
    expect(rolePermissionRepository.find).toHaveBeenCalledWith({
      where: { roleId: 'role-1' },
      relations: { permission: true },
    });
  });
});
