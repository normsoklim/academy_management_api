import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { AttendanceService } from './attendance.service.js';
import { CreateAttendanceSessionDto } from './dto/create-attendance-session.dto.js';
import { MarkAllPresentDto } from './dto/mark-all-present.dto.js';
import { MarkAttendanceDto } from './dto/mark-attendance.dto.js';
import { SubmitAttendanceSessionDto } from './dto/submit-attendance-session.dto.js';
import { UpdateAttendanceRecordDto } from './dto/update-attendance-record.dto.js';
import { UpdateAttendanceSessionDto } from './dto/update-attendance-session.dto.js';
import { CorrectAttendanceDto } from './dto/submit-attendance-session.dto.js';
import { RequestAttendanceExcuseDto } from './dto/attendance-excuse.dto.js';
import { ApproveAttendanceExcuseDto } from './dto/attendance-excuse.dto.js';
import { QueryAttendanceSessionsDto } from './dto/query-attendance-sessions.dto.js';
import { QueryAttendanceRecordsDto } from './dto/query-attendance-records.dto.js';
import { QueryAttendanceReportDto } from './dto/query-attendance-report.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('attendance')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Post('sessions')
  @RequirePermissions('attendance.create')
  @ResponseMessage('Attendance session created.')
  @ApiOperation({ summary: 'Open an attendance session for a batch' })
  @ApiResponse({ status: 201, description: 'Session created' })
  @ApiResponse({ status: 409, description: 'Session already exists' })
  createSession(
    @Body() dto: CreateAttendanceSessionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.createSession(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('sessions')
  @RequirePermissions('attendance.read')
  @ResponseMessage('Attendance sessions retrieved.')
  @ApiOperation({ summary: 'List attendance sessions with filters' })
  @ApiResponse({ status: 200, description: 'List of attendance sessions' })
  findSessions(
    @Query() query: QueryAttendanceSessionsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.findSessions(query, request.user.id);
  }

  @Get('sessions/:id')
  @RequirePermissions('attendance.read')
  @ResponseMessage('Attendance session retrieved.')
  @ApiOperation({ summary: 'Get an attendance session by id' })
  @ApiResponse({ status: 200, description: 'Session found' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  findSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.findOne(id, request.user.id);
  }

  @Get('sessions/:id/review')
  @RequirePermissions('attendance.read')
  @ResponseMessage('Attendance review retrieved.')
  @ApiOperation({ summary: 'Review attendance before submission' })
  @ApiResponse({ status: 200, description: 'Review summary' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  getReview(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.getReview(id, request.user.id);
  }

  @Get('sessions/:id/records')
  @RequirePermissions('attendance.read')
  @ResponseMessage('Attendance records retrieved.')
  @ApiOperation({ summary: 'Get the student attendance list for a session' })
  @ApiResponse({ status: 200, description: 'Attendance records' })
  getSessionRecords(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryAttendanceRecordsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.getSessionRecords(id, request.user.id, query);
  }

  @Post('sessions/:id/mark')
  @RequirePermissions('attendance.update')
  @ResponseMessage('Attendance marked.')
  @ApiOperation({ summary: 'Mark individual student attendance in a session' })
  @ApiResponse({ status: 200, description: 'Attendance marked' })
  @ApiResponse({ status: 400, description: 'Session already submitted' })
  markAttendance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkAttendanceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.markAttendance(
      { ...dto, sessionId: id },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('sessions/:id/mark-all-present')
  @RequirePermissions('attendance.update')
  @ResponseMessage('All students marked present.')
  @ApiOperation({ summary: 'Mark all unmarked students in a session as present' })
  @ApiResponse({ status: 200, description: 'All students marked present' })
  markAllPresent(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.markAllPresent(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('sessions/:id/mark-all-present')
  @RequirePermissions('attendance.update')
  @ResponseMessage('All unmarked students marked present.')
  @ApiOperation({ summary: 'Mark all unmarked students present with optional remarks' })
  @ApiResponse({ status: 200, description: 'Unmarked students marked present' })
  @ApiResponse({ status: 400, description: 'Session not draft' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  patchMarkAllPresent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkAllPresentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.markAllPresent(
      id,
      request.user.id,
      getRequestInfo(request),
      dto,
    );
  }

  @Patch('sessions/:id/records/:recordId')
  @RequirePermissions('attendance.update')
  @ResponseMessage('Attendance record updated.')
  @ApiOperation({ summary: 'Update a single student\'s attendance record' })
  @ApiResponse({ status: 200, description: 'Record updated' })
  @ApiResponse({ status: 400, description: 'Session not draft or invalid time' })
  @ApiResponse({ status: 404, description: 'Session or record not found' })
  updateAttendanceRecord(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Body() dto: UpdateAttendanceRecordDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.updateAttendanceRecord(
      id,
      recordId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('sessions/:id/submit')
  @RequirePermissions('attendance.submit')
  @ResponseMessage('Attendance session submitted.')
  @ApiOperation({ summary: 'Submit a draft attendance session' })
  @ApiResponse({ status: 200, description: 'Session submitted' })
  @ApiResponse({ status: 400, description: 'Incomplete or already submitted' })
  submitSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitAttendanceSessionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.submitSession(
      { ...dto, sessionId: id },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('sessions/:id/lock')
  @RequirePermissions('attendance.update')
  @ResponseMessage('Attendance session locked.')
  @ApiOperation({ summary: 'Lock a submitted attendance session' })
  @ApiResponse({ status: 200, description: 'Session locked' })
  @ApiResponse({ status: 400, description: 'Session not submitted' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  lockSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.lockSession(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id')
  @RequirePermissions('attendance.update')
  @ResponseMessage('Attendance session updated.')
  @ApiOperation({ summary: 'Update a draft attendance session' })
  @ApiResponse({ status: 200, description: 'Session updated' })
  @ApiResponse({ status: 400, description: 'Session not draft' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  updateSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAttendanceSessionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.updateSession(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/cancel')
  @RequirePermissions('attendance.update')
  @ResponseMessage('Attendance session cancelled.')
  @ApiOperation({ summary: 'Cancel a draft attendance session' })
  @ApiResponse({ status: 200, description: 'Session cancelled' })
  @ApiResponse({ status: 400, description: 'Session not draft' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  cancelSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.cancelSession(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('records/:id/correct')
  @RequirePermissions('attendance.correct')
  @ResponseMessage('Attendance corrected.')
  @ApiOperation({ summary: 'Correct an already submitted attendance record' })
  @ApiResponse({ status: 200, description: 'Record corrected' })
  correctAttendance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectAttendanceDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.correctAttendance(
      { ...dto, recordId: id },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('excuses')
  @RequirePermissions('attendance.excuse.request')
  @ResponseMessage('Absence excuse requested.')
  @ApiOperation({ summary: 'Request an excuse for an absence' })
  @ApiResponse({ status: 201, description: 'Excuse requested' })
  requestExcuse(
    @Body() dto: RequestAttendanceExcuseDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.requestExcuse(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('excuses/:id/approve')
  @RequirePermissions('attendance.excuse.approve')
  @ResponseMessage('Absence excuse reviewed.')
  @ApiOperation({ summary: 'Approve or reject an absence excuse' })
  @ApiResponse({ status: 200, description: 'Excuse reviewed' })
  approveExcuse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveAttendanceExcuseDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.approveExcuse(
      { ...dto, excuseId: id },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get('students/me/records')
  @RequirePermissions('attendance.read')
  @ResponseMessage('Student attendance history retrieved.')
  @ApiOperation({ summary: 'Get the authenticated student\'s own attendance history' })
  @ApiResponse({ status: 200, description: 'Student attendance history' })
  getMyRecords(
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.getMyRecords(request.user.id);
  }

  @Get('reports')
  @RequirePermissions('attendance.reports.read')
  @ResponseMessage('Attendance report retrieved.')
  @ApiOperation({ summary: 'Get attendance report with filters' })
  @ApiResponse({ status: 200, description: 'Attendance report' })
  getReport(
    @Query() query: QueryAttendanceReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attendanceService.getReport(query, request.user.id);
  }
}
