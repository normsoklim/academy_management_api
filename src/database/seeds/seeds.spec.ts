import type { EntityManager } from 'typeorm';

import { Permission } from '../../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../../modules/permissions/entities/role-permission.entity.js';
import { Role } from '../../modules/roles/entities/role.entity.js';
import { seedPermissions } from './permissions.seed.js';
import { seedRolePermissions } from './role-permissions.seed.js';
import { seedRoles } from './roles.seed.js';

type Row = { id: string };

function createRepository<T extends Row>(rows: T[], idPrefix: string) {
  return {
    find: vi.fn(async () => rows),
    findOne: vi.fn(
      async ({ where }: { where: Record<string, unknown> }) =>
        rows.find((row) =>
          Object.entries(where).every(
            ([key, value]) =>
              (row as Record<string, unknown>)[key] === value,
          ),
        ) ?? null,
    ),
    create: vi.fn(
      (input: Omit<T, 'id'>) =>
        ({
          id: `${idPrefix}-${rows.length + 1}`,
          ...input,
        }) as T,
    ),
    save: vi.fn(async (entity: T | T[]) => {
      const items = Array.isArray(entity) ? entity : [entity];
      rows.push(...items);
      return entity;
    }),
  };
}

function createManager(
  repositories: Map<unknown, ReturnType<typeof createRepository>>,
): EntityManager {
  return {
    getRepository: vi.fn((target: unknown) => {
      const repository = repositories.get(target);

      if (!repository) {
        throw new Error('Repository not mocked');
      }

      return repository;
    }),
  } as unknown as EntityManager;
}

describe('database seeds', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates the six system roles once', async () => {
    const rows: Role[] = [];
    const repository = createRepository(rows, 'role');
    const manager = createManager(new Map([[Role, repository]]));

    await seedRoles(manager);
    await seedRoles(manager);

    expect(repository.save).toHaveBeenCalledTimes(6);
    expect(rows.map((role) => role.code).sort()).toEqual([
      'ACADEMIC_MANAGER',
      'ACCOUNTANT',
      'ADMIN',
      'STUDENT',
      'SUPER_ADMIN',
      'TRAINER',
    ]);
    expect(rows.every((role) => role.isSystem)).toBe(true);
    expect(rows.every((role) => role.isActive)).toBe(true);
  });

  it('creates each permission once with a readable name', async () => {
    const rows: Permission[] = [];
    const repository = createRepository(rows, 'permission');
    const manager = createManager(new Map([[Permission, repository]]));

    await seedPermissions(manager);
    await seedPermissions(manager);

    expect(repository.save).toHaveBeenCalledTimes(65);
    expect(rows).toHaveLength(65);
    expect(new Set(rows.map((permission) => permission.code)).size).toBe(
      65,
    );

    const createStudent = rows.find(
      (permission) => permission.code === 'students.create',
    );

    expect(createStudent).toMatchObject({
      name: 'Students Create',
      module: 'students',
      description: 'Allows create access to students',
    });
  });

  it('assigns permissions by role policy without duplicates', async () => {
    const roleRows = [
      { id: 'role-super-admin', code: 'SUPER_ADMIN' },
      { id: 'role-admin', code: 'ADMIN' },
      { id: 'role-academic-manager', code: 'ACADEMIC_MANAGER' },
      { id: 'role-trainer', code: 'TRAINER' },
      { id: 'role-accountant', code: 'ACCOUNTANT' },
      { id: 'role-student', code: 'STUDENT' },
    ] as Role[];
    const permissionRows: Permission[] = [];
    const rolePermissionRows: RolePermission[] = [];

    const roleRepository = createRepository(roleRows, 'role');
    const permissionRepository = createRepository(
      permissionRows,
      'permission',
    );
    const rolePermissionRepository = createRepository(
      rolePermissionRows,
      'assignment',
    );

    const manager = createManager(
      new Map<unknown, ReturnType<typeof createRepository>>([
        [Role, roleRepository],
        [Permission, permissionRepository],
        [RolePermission, rolePermissionRepository],
      ]),
    );

    await seedPermissions(manager);
    await seedRolePermissions(manager);
    await seedRolePermissions(manager);

    expect(rolePermissionRepository.save).toHaveBeenCalledTimes(1);
    expect(rolePermissionRows).toHaveLength(192);

    const codesFor = (roleCode: string): string[] => {
      const role = roleRows.find((item) => item.code === roleCode);
      const permissionCodes = rolePermissionRows
        .filter((assignment) => assignment.roleId === role?.id)
        .map(
          (assignment) =>
            permissionRows.find(
              (permission) =>
                permission.id === assignment.permissionId,
            )?.code,
        )
        .filter((code): code is string => code !== undefined);

      return permissionCodes.sort((a, b) => a.localeCompare(b));
    };

    expect(codesFor('SUPER_ADMIN')).toHaveLength(65);
    expect(codesFor('ADMIN')).toHaveLength(58);
    expect(codesFor('ADMIN')).not.toContain('roles.read');
    expect(codesFor('ADMIN')).not.toContain('permissions.read');
    expect(codesFor('ACADEMIC_MANAGER')).toHaveLength(37);
    expect(codesFor('TRAINER')).toHaveLength(11);
    expect(codesFor('ACCOUNTANT')).toHaveLength(12);
    expect(codesFor('STUDENT')).toHaveLength(9);
  });
});
