import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsService } from './permissions.service.js';
import { AssignPermissionsDto } from './dto/assign-permissions.dto.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { RequirePermissions } from './decorators/require-permissions.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
}

@Controller('permissions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PermissionsController {
  constructor(
    private readonly permissionsService: PermissionsService,
  ) {}

  // GET /api/v1/permissions
  @Get()
  @ResponseMessage('Permissions retrieved successfully.')
  @RequirePermissions('permissions.read')
  findAll() {
    return this.permissionsService.findAll();
  }

  // GET /api/v1/permissions/modules
  @Get('modules')
  @ResponseMessage('Permission modules retrieved successfully.')
  @RequirePermissions('permissions.read')
  findModules() {
    return this.permissionsService.findModules();
  }

  // GET /api/v1/permissions/roles/:roleId
  @Get('roles/:roleId')
  @ResponseMessage('Role permissions retrieved successfully.')
  @RequirePermissions('permissions.read')
  findRolePermissions(
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.permissionsService.findRolePermissions(roleId);
  }

  // POST /api/v1/permissions/roles/:roleId
  @Post('roles/:roleId')
  @ResponseMessage('Permissions assigned successfully.')
  @RequirePermissions('permissions.assign')
  assignPermissions(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: AssignPermissionsDto,
  ) {
    return this.permissionsService.assignPermissions(
      req.user.id,
      roleId,
      dto.permissionIds,
      getRequestInfo(req),
    );
  }

  // DELETE /api/v1/permissions/roles/:roleId/:permissionId
  @Delete('roles/:roleId/:permissionId')
  @ResponseMessage('Permission removed successfully.')
  @RequirePermissions('permissions.assign')
  removePermission(
    @Req() req: AuthenticatedRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
  ) {
    return this.permissionsService.removePermission(
      req.user.id,
      roleId,
      permissionId,
      getRequestInfo(req),
    );
  }
}
