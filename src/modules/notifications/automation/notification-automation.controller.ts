import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';

import { NotificationAutomationService } from './notification-automation.service.js';
import { CreateAutomationRuleDto } from './dto/create-automation-rule.dto.js';
import { UpdateAutomationRuleDto } from './dto/update-automation-rule.dto.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    email: string;
  };
}

@Controller('admin/notifications/automation-rules')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationAutomationController {
  constructor(
    private readonly automationService: NotificationAutomationService,
  ) {}

  @Get()
  @RequirePermissions('notifications.automation.view')
  listRules() {
    return this.automationService.findAll();
  }

  @Post()
  @RequirePermissions('notifications.automation.create')
  createRule(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateAutomationRuleDto,
  ) {
    return this.automationService.createRule({
      ...dto,
      createdBy: req.user.id,
    });
  }

  @Get(':id')
  @RequirePermissions('notifications.automation.view')
  getRule(@Param('id', ParseUUIDPipe) id: string) {
    return this.automationService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('notifications.automation.update')
  updateRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAutomationRuleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.automationService.updateRule(id, {
      ...dto,
      updatedBy: req.user.id,
    });
  }

  @Patch(':id/activate')
  @RequirePermissions('notifications.automation.manage')
  activateRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.automationService.activate(id, req.user.id);
  }

  @Patch(':id/deactivate')
  @RequirePermissions('notifications.automation.manage')
  deactivateRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.automationService.deactivate(id, req.user.id);
  }
}
