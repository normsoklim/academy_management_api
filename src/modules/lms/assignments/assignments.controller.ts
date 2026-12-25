import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { AssignmentsService } from './assignments.service.js';
import { CreateAssignmentDto } from './dto/create-assignment.dto.js';
import { UpdateAssignmentDto } from './dto/update-assignment.dto.js';
import { SubmitAssignmentDto } from './dto/submit-assignment.dto.js';
import { GradeAssignmentDto } from './dto/grade-assignment.dto.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    role?: string;
    [key: string]: unknown;
  };
}

@Controller('assignments')
@UseGuards(JwtAuthGuard)
export class AssignmentsController {
  constructor(
    private readonly assignmentsService: AssignmentsService,
  ) {}

  // --- Trainer / administrator endpoints ---

  @Post()
  create(
    @Body() dto: CreateAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.create(dto, req.user.id);
  }

  @Get()
  findAll() {
    return this.assignmentsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.assignmentsService.findOne(id);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.update(id, dto, req.user.id);
  }

  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const assignment = await this.assignmentsService.findOne(id);

    if (assignment.createdBy !== req.user.id) {
      throw new ForbiddenException(
        'You are not authorized to delete this assignment',
      );
    }

    if (assignment.status !== 'draft') {
      throw new BadRequestException(
        'Only draft assignments can be deleted',
      );
    }

    await this.assignmentsService['assignmentRepository'].remove(assignment);
    return { message: 'Assignment deleted' };
  }

  @Post(':id/publish')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.publish(id, req.user.id);
  }

  @Post(':id/close')
  close(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.close(id, req.user.id);
  }

  @Get(':id/submissions')
  getSubmissions(@Param('id', ParseUUIDPipe) id: string) {
    // TODO: Filter by trainer authorization and return submissions with student info
    return this.assignmentsService['submissionRepository'].find({
      where: { assignmentId: id },
      order: { submittedAt: 'DESC' },
    });
  }

  @Post('submissions/:submissionId/grade')
  grade(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: GradeAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.grade(submissionId, dto, req.user.id);
  }

  @Post('submissions/:submissionId/publish-grade')
  publishGrade(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assignmentsService.publishGrade(submissionId, req.user.id);
  }

  // --- Student endpoints ---

  @Get('student/my-assignments')
  getMyAssignments(@Req() req: AuthenticatedRequest) {
    // TODO: Filter by student's enrolled courses and return published assignments
    return this.assignmentsService.findAll();
  }

  @Get('student/:id')
  getStudentAssignment(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    // TODO: Verify student enrollment before returning assignment details
    return this.assignmentsService.findOne(id);
  }

  @Post(':id/submissions')
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitAssignmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    // TODO: Extract studentLmsAccessId from JWT or enrollment lookup
    const studentLmsAccessId = req.user.id;
    return this.assignmentsService.submit(id, studentLmsAccessId, dto);
  }

  @Get(':id/my-submissions')
  getMySubmissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const studentLmsAccessId = req.user.id;
    return this.assignmentsService.getMySubmissions(id, studentLmsAccessId);
  }

  @Get('submissions/:submissionId/my-grade')
  getMyGrade(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    // TODO: Verify student owns the submission before returning grade
    return this.assignmentsService['submissionRepository'].findOne({
      where: { id: submissionId },
    });
  }
}
