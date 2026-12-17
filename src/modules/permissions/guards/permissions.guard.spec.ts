import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { UserRole } from '../../roles/entities/user-role.entity.js';
import { PermissionsGuard } from './permissions.guard.js';

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };
  let userRoleRepository: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let queryBuilder: {
    innerJoin: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    getRawMany: ReturnType<typeof vi.fn>;
  };

  const handler = () => undefined;
  const controllerClass = class {};

  function createContext(user?: { id: string }): ExecutionContext {
    return {
      getHandler: () => handler,
      getClass: () => controllerClass,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(async () => {
    reflector = {
      getAllAndOverride: vi.fn(),
    };
    queryBuilder = {
      innerJoin: vi.fn(),
      select: vi.fn(),
      where: vi.fn(),
      getRawMany: vi.fn(),
    };
    queryBuilder.innerJoin.mockReturnValue(queryBuilder);
    queryBuilder.select.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    userRoleRepository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsGuard,
        { provide: Reflector, useValue: reflector },
        {
          provide: getRepositoryToken(UserRole),
          useValue: userRoleRepository,
        },
      ],
    }).compile();

    guard = module.get<PermissionsGuard>(PermissionsGuard);
  });

  it('allows requests when no permissions are required', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(userRoleRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('allows requests when the required permission list is empty', async () => {
    reflector.getAllAndOverride.mockReturnValue([]);

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
    expect(userRoleRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('reads required permissions from the handler and controller', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    await guard.canActivate(createContext());

    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      'required_permissions',
      [handler, controllerClass],
    );
  });

  it('throws UnauthorizedException when the request has no user', async () => {
    reflector.getAllAndOverride.mockReturnValue(['students.read']);

    await expect(guard.canActivate(createContext())).rejects.toThrow(
      UnauthorizedException,
    );
    expect(userRoleRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('allows a user with every required permission', async () => {
    reflector.getAllAndOverride.mockReturnValue([
      'permissions.read',
      'permissions.assign',
    ]);
    queryBuilder.getRawMany.mockResolvedValue([
      { code: 'permissions.read' },
      { code: 'permissions.assign' },
      { code: 'users.read' },
    ]);

    await expect(
      guard.canActivate(createContext({ id: 'user-1' })),
    ).resolves.toBe(true);

    expect(userRoleRepository.createQueryBuilder).toHaveBeenCalledWith(
      'userRole',
    );
    expect(queryBuilder.innerJoin).toHaveBeenCalledWith(
      'userRole.role',
      'role',
      'role.isActive = :active',
      { active: true },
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
      'permission.code',
      'code',
    );
    expect(queryBuilder.where).toHaveBeenCalledWith(
      'userRole.userId = :userId',
      { userId: 'user-1' },
    );
  });

  it('throws ForbiddenException when the user lacks a required permission', async () => {
    reflector.getAllAndOverride.mockReturnValue(['students.read']);
    queryBuilder.getRawMany.mockResolvedValue([
      { code: 'courses.read' },
    ]);

    await expect(
      guard.canActivate(createContext({ id: 'user-1' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires all listed permissions, not just one', async () => {
    reflector.getAllAndOverride.mockReturnValue([
      'students.read',
      'students.update',
    ]);
    queryBuilder.getRawMany.mockResolvedValue([
      { code: 'students.read' },
    ]);

    await expect(
      guard.canActivate(createContext({ id: 'user-1' })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('reloads permissions from the database on every request', async () => {
    reflector.getAllAndOverride.mockReturnValue(['permissions.read']);
    queryBuilder.getRawMany
      .mockResolvedValueOnce([{ code: 'permissions.read' }])
      .mockResolvedValueOnce([]);

    await expect(
      guard.canActivate(createContext({ id: 'user-1' })),
    ).resolves.toBe(true);

    // A permission removed after the previous request takes effect
    // immediately, without requiring a new login.
    await expect(
      guard.canActivate(createContext({ id: 'user-1' })),
    ).rejects.toThrow(ForbiddenException);

    expect(userRoleRepository.createQueryBuilder).toHaveBeenCalledTimes(2);
  });
});
