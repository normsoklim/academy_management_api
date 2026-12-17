import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Request } from 'express';

import { RolesService } from './roles.service.js';

import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { AssignRoleDto } from './dto/assign-role.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { getRequestInfo } from '../../common/request-info.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
}

@Controller()
@UseGuards(JwtAuthGuard)
export class RolesController {
  constructor(
    private readonly rolesService: RolesService,
  ) {}

  // GET /api/v1/roles
  @Get('roles')
  @ResponseMessage('Roles retrieved successfully.')
  findAll() {
    return this.rolesService.findAll();
  }

  // GET /api/v1/roles/:id
  @Get('roles/:id')
  @ResponseMessage('Role retrieved successfully.')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rolesService.findById(id);
  }

  // POST /api/v1/roles
  @Post('roles')
  @ResponseMessage('Role created successfully.')
  create(
    @Body() dto: CreateRoleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rolesService.create(
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // PATCH /api/v1/roles/:id
  @Patch('roles/:id')
  @ResponseMessage('Role updated successfully.')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rolesService.update(
      id,
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // DELETE /api/v1/roles/:id
  @Delete('roles/:id')
  @ResponseMessage('Role deactivated successfully.')
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rolesService.deactivate(
      id,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // POST /api/v1/users/:userId/roles
  @Post('users/:userId/roles')
  @ResponseMessage('Role assigned successfully.')
  assignRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignRoleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rolesService.assignRole(
      userId,
      dto.roleId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // GET /api/v1/users/:userId/roles
  @Get('users/:userId/roles')
  @ResponseMessage('User roles retrieved successfully.')
  findUserRoles(
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.rolesService.findUserRoles(userId);
  }

  // DELETE /api/v1/users/:userId/roles/:roleId
  @Delete('users/:userId/roles/:roleId')
  @ResponseMessage('Role removed successfully.')
  removeRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rolesService.removeRole(
      userId,
      roleId,
      req.user.id,
      getRequestInfo(req),
    );
  }
}
