import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { AuditLogsController } from './audit-logs.controller.js';
import { AuditLogsService } from './audit-logs.service.js';

describe('AuditLogsController', () => {
  const reflector = new Reflector();
  let controller: AuditLogsController;
  let auditLogsService: {
    findAll: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    auditLogsService = {
      findAll: vi.fn(),
      findById: vi.fn(),
    };
    controller = new AuditLogsController(
      auditLogsService as unknown as AuditLogsService,
    );
  });

  it('protects the controller with JWT authentication and permissions', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      AuditLogsController,
    ) as unknown[];

    expect(guards).toEqual([JwtAuthGuard, PermissionsGuard]);
  });

  it.each(['findAll', 'findOne'] as const)(
    'requires audit_logs.read for %s',
    (method) => {
      const handler = AuditLogsController.prototype[method];
      const permissions = reflector.getAllAndOverride<string[]>(
        'required_permissions',
        [handler, AuditLogsController],
      );

      expect(permissions).toEqual(['audit_logs.read']);
    },
  );

  it('exposes only read endpoints', () => {
    expect(
      Object.getOwnPropertyNames(AuditLogsController.prototype).sort(),
    ).toEqual(['constructor', 'findAll', 'findOne']);
  });

  it('forwards filters and pagination to the service', async () => {
    const response = {
      data: [{ id: 'audit-1' }],
      pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
    };
    auditLogsService.findAll.mockResolvedValue(response);

    await expect(
      controller.findAll({
        page: 2,
        limit: 10,
        actorUserId: '00000000-0000-4000-8000-000000000001',
        action: 'LOGIN_SUCCESS',
        entityType: 'AUTHENTICATION',
        entityId: '00000000-0000-4000-8000-000000000002',
        startDate: '2026-12-01T00:00:00.000Z',
        endDate: '2026-12-18T00:00:00.000Z',
      }),
    ).resolves.toBe(response);

    expect(auditLogsService.findAll).toHaveBeenCalledWith({
      page: 2,
      limit: 10,
      actorUserId: '00000000-0000-4000-8000-000000000001',
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTHENTICATION',
      entityId: '00000000-0000-4000-8000-000000000002',
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-18T00:00:00.000Z',
    });
  });

  it('defaults to page 1 and limit 20', async () => {
    auditLogsService.findAll.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    await controller.findAll({
      page: undefined as unknown as number,
      limit: undefined as unknown as number,
    });

    expect(auditLogsService.findAll).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      actorUserId: undefined,
      action: undefined,
      entityType: undefined,
      entityId: undefined,
      startDate: undefined,
      endDate: undefined,
    });
  });

  it.each([
    ['2026-12-18T00:00:00.000Z', '2026-12-18T00:00:00.000Z'],
    ['2026-12-18T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
  ])(
    'rejects start date %s that is not before end date %s',
    (startDate, endDate) => {
      expect(() =>
        controller.findAll({
          page: 1,
          limit: 20,
          startDate,
          endDate,
        }),
      ).toThrow(BadRequestException);
      expect(auditLogsService.findAll).not.toHaveBeenCalled();
    },
  );

  it('returns a single audit record', async () => {
    const auditLog = { id: 'audit-1' };
    auditLogsService.findById.mockResolvedValue(auditLog);

    await expect(controller.findOne('audit-1')).resolves.toBe(auditLog);
    expect(auditLogsService.findById).toHaveBeenCalledWith('audit-1');
  });

  it('throws NotFoundException when the audit record does not exist', async () => {
    auditLogsService.findById.mockResolvedValue(null);

    await expect(controller.findOne('audit-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
