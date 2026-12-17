import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

import { AuditLogsService } from './audit-logs.service.js';
import { QueryAuditLogDto } from './dto/query-audit-log.dto.js';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@Controller('audit-logs')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @ResponseMessage('Audit logs retrieved successfully.')
  @RequirePermissions('audit_logs.read')
  @ApiOperation({ summary: 'List audit history with filters and pagination' })
  findAll(@Query() query: QueryAuditLogDto) {
    if (
      query.startDate &&
      query.endDate &&
      new Date(query.startDate) >= new Date(query.endDate)
    ) {
      throw new BadRequestException(
        'The end date must be later than the start date.',
      );
    }

    return this.auditLogsService.findAll({
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      actorUserId: query.actorUserId,
      action: query.action,
      entityType: query.entityType,
      entityId: query.entityId,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get(':id')
  @ResponseMessage('Audit log retrieved successfully.')
  @RequirePermissions('audit_logs.read')
  @ApiOperation({ summary: 'View a single audit record' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const auditLog = await this.auditLogsService.findById(id);

    if (!auditLog) {
      throw new NotFoundException('Audit log not found.');
    }

    return auditLog;
  }
}
