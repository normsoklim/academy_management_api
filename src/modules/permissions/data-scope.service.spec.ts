import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { UserRole } from '../roles/entities/user-role.entity.js';
import { DataScopeService } from './data-scope.service.js';
import { DataScope } from './enums/data-scope.enum.js';

describe('DataScopeService', () => {
  let service: DataScopeService;
  let userRoleRepository: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let queryBuilder: {
    innerJoin: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    andWhere: ReturnType<typeof vi.fn>;
    getRawMany: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    queryBuilder = {
      innerJoin: vi.fn(),
      select: vi.fn(),
      where: vi.fn(),
      andWhere: vi.fn(),
      getRawMany: vi.fn(),
    };
    queryBuilder.innerJoin.mockReturnValue(queryBuilder);
    queryBuilder.select.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);

    userRoleRepository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DataScopeService,
        {
          provide: getRepositoryToken(UserRole),
          useValue: userRoleRepository,
        },
      ],
    }).compile();

    service = module.get<DataScopeService>(DataScopeService);
  });

  it('returns null when the user has no active role granting the permission', async () => {
    queryBuilder.getRawMany.mockResolvedValue([]);

    await expect(
      service.getEffectiveScope('user-1', 'students.read'),
    ).resolves.toBeNull();

    expect(userRoleRepository.createQueryBuilder).toHaveBeenCalledWith(
      'userRole',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      'userRole.role',
      'role',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      'role.rolePermissions',
      'rolePermission',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      'rolePermission.permission',
      'permission',
    );
    expect(queryBuilder.select).toHaveBeenCalledWith(
      'rolePermission.dataScope',
      'dataScope',
    );
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'userRole.userId = :userId',
      { userId: 'user-1' },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'role.isActive = :active',
      { active: true },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'permission.code = :permissionCode',
      { permissionCode: 'students.read' },
    );
  });

  it.each([
    [DataScope.OWN],
    [DataScope.ASSIGNED],
    [DataScope.ALL],
  ])('returns the single scope %s', async (scope) => {
    queryBuilder.getRawMany.mockResolvedValue([{ dataScope: scope }]);

    await expect(
      service.getEffectiveScope('user-1', 'students.read'),
    ).resolves.toBe(scope);
  });

  it.each([
    [
      [DataScope.OWN, DataScope.ASSIGNED],
      DataScope.ASSIGNED,
    ],
    [
      [DataScope.ASSIGNED, DataScope.OWN],
      DataScope.ASSIGNED,
    ],
    [
      [DataScope.OWN, DataScope.ASSIGNED, DataScope.ALL],
      DataScope.ALL,
    ],
    [
      [DataScope.ALL, DataScope.OWN],
      DataScope.ALL,
    ],
    [
      [DataScope.OWN, DataScope.OWN],
      DataScope.OWN,
    ],
  ])(
    'combines scopes %j into the most permissive scope %s',
    async (scopes, expected) => {
      queryBuilder.getRawMany.mockResolvedValue(
        scopes.map((dataScope) => ({ dataScope })),
      );

      await expect(
        service.getEffectiveScope('user-1', 'students.read'),
      ).resolves.toBe(expected);
    },
  );

  it('returns the effective scope from requireScope', async () => {
    queryBuilder.getRawMany.mockResolvedValue([
      { dataScope: DataScope.ASSIGNED },
    ]);

    await expect(
      service.requireScope('user-1', 'students.read'),
    ).resolves.toBe(DataScope.ASSIGNED);
  });

  it('throws ForbiddenException from requireScope when no scope exists', async () => {
    queryBuilder.getRawMany.mockResolvedValue([]);

    await expect(
      service.requireScope('user-1', 'students.read'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
