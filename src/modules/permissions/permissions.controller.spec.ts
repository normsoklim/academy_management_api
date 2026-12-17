import { Reflector } from '@nestjs/core';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsController } from './permissions.controller.js';
import { PermissionsGuard } from './guards/permissions.guard.js';

describe('PermissionsController authorization metadata', () => {
  const reflector = new Reflector();

  it('protects the controller with JWT authentication and permissions', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      PermissionsController,
    ) as unknown[];

    expect(guards).toEqual([JwtAuthGuard, PermissionsGuard]);
  });

  it.each([
    ['findAll', ['permissions.read']],
    ['findModules', ['permissions.read']],
    ['findRolePermissions', ['permissions.read']],
    ['assignPermissions', ['permissions.assign']],
    ['removePermission', ['permissions.assign']],
  ] as const)(
    'requires %s to have permissions %j',
    (method, expectedPermissions) => {
      const handler = PermissionsController.prototype[method];

      const permissions = reflector.getAllAndOverride<string[]>(
        'required_permissions',
        [handler, PermissionsController],
      );

      expect(permissions).toEqual(expectedPermissions);
    },
  );
});
