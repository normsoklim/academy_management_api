import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Assignment } from '../entities/assignment.entity.js';
import { AssignmentSubmission } from '../entities/assignment-submission.entity.js';
import { AssignmentSubmissionFile } from '../entities/assignment-submission-file.entity.js';
import { AssignmentStatus } from '../enums/assignment-status.enum.js';
import { AssignmentSubmissionStatus } from '../enums/assignment-submission-status.enum.js';
import { CreateAssignmentDto } from './dto/create-assignment.dto.js';
import { UpdateAssignmentDto } from './dto/update-assignment.dto.js';
import { SubmitAssignmentDto } from './dto/submit-assignment.dto.js';
import { GradeAssignmentDto } from './dto/grade-assignment.dto.js';

@Injectable()
export class AssignmentsService {
  constructor(
    @InjectRepository(Assignment)
    private readonly assignmentRepository: Repository<Assignment>,
    @InjectRepository(AssignmentSubmission)
    private readonly submissionRepository: Repository<AssignmentSubmission>,
    @InjectRepository(AssignmentSubmissionFile)
    private readonly submissionFileRepository: Repository<AssignmentSubmissionFile>,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    dto: CreateAssignmentDto,
    trainerId: string,
  ): Promise<Assignment> {
    const dueAt = new Date(dto.dueAt);

    if (Number.isNaN(dueAt.getTime())) {
      throw new BadRequestException('Invalid assignment deadline');
    }

    if (dueAt <= new Date()) {
      throw new BadRequestException(
        'Assignment deadline must be in the future',
      );
    }

    const assignment = this.assignmentRepository.create({
      courseId: dto.courseId,
      createdBy: trainerId,
      title: dto.title,
      description: dto.description,
      instructions: dto.instructions ?? null,
      maxScore: dto.maxScore.toFixed(2),
      dueAt,
      allowLateSubmission: dto.allowLateSubmission ?? false,
      allowResubmission: dto.allowResubmission ?? false,
      maxAttempts: dto.maxAttempts ?? 1,
      status: AssignmentStatus.DRAFT,
    });

    return this.assignmentRepository.save(assignment);
  }

  async findAll(): Promise<Assignment[]> {
    return this.assignmentRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Assignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: { id },
    });

    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }

    return assignment;
  }

  async update(
    id: string,
    dto: UpdateAssignmentDto,
    trainerId: string,
  ): Promise<Assignment> {
    const assignment = await this.findOne(id);

    if (assignment.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to update this assignment',
      );
    }

    if (assignment.status !== AssignmentStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft assignments can be updated',
      );
    }

    if (dto.dueAt !== undefined) {
      const dueAt = new Date(dto.dueAt);
      if (Number.isNaN(dueAt.getTime())) {
        throw new BadRequestException('Invalid assignment deadline');
      }
      assignment.dueAt = dueAt;
    }

    if (dto.title !== undefined) assignment.title = dto.title;
    if (dto.description !== undefined) assignment.description = dto.description;
    if (dto.instructions !== undefined)
      assignment.instructions = dto.instructions;
    if (dto.maxScore !== undefined)
      assignment.maxScore = dto.maxScore.toFixed(2);
    if (dto.allowLateSubmission !== undefined)
      assignment.allowLateSubmission = dto.allowLateSubmission;
    if (dto.allowResubmission !== undefined)
      assignment.allowResubmission = dto.allowResubmission;
    if (dto.maxAttempts !== undefined)
      assignment.maxAttempts = dto.maxAttempts;

    return this.assignmentRepository.save(assignment);
  }

  async publish(id: string, trainerId: string): Promise<Assignment> {
    const assignment = await this.findOne(id);

    if (assignment.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to publish this assignment',
      );
    }

    if (assignment.status !== AssignmentStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft assignments can be published',
      );
    }

    if (!assignment.dueAt || assignment.dueAt <= new Date()) {
      throw new BadRequestException(
        'Cannot publish an assignment with an expired or missing deadline',
      );
    }

    assignment.status = AssignmentStatus.PUBLISHED;
    assignment.publishedAt = new Date();

    return this.assignmentRepository.save(assignment);
  }

  async close(id: string, trainerId: string): Promise<Assignment> {
    const assignment = await this.findOne(id);

    if (assignment.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to close this assignment',
      );
    }

    if (assignment.status !== AssignmentStatus.PUBLISHED) {
      throw new BadRequestException(
        'Only published assignments can be closed',
      );
    }

    assignment.status = 'closed' as AssignmentStatus;

    return this.assignmentRepository.save(assignment);
  }

  async submit(
    assignmentId: string,
    studentLmsAccessId: string,
    dto: SubmitAssignmentDto,
  ): Promise<AssignmentSubmission> {
    const assignment = await this.findOne(assignmentId);

    if (assignment.status !== AssignmentStatus.PUBLISHED) {
      throw new BadRequestException(
        'Assignment is not accepting submissions',
      );
    }

    const now = new Date();
    const isLate =
      assignment.dueAt !== null && now > assignment.dueAt;

    if (isLate && !assignment.allowLateSubmission) {
      throw new BadRequestException(
        'The assignment deadline has passed and late submissions are not allowed',
      );
    }

    // Count previous attempts to determine the next attempt number
    const previousAttempts = await this.submissionRepository.count({
      where: {
        assignmentId,
        studentLmsAccessId,
      },
    });

    if (previousAttempts >= assignment.maxAttempts) {
      throw new BadRequestException(
        'Maximum submission attempts reached',
      );
    }

    if (!assignment.allowResubmission && previousAttempts > 0) {
      throw new BadRequestException(
        'Resubmission is not allowed for this assignment',
      );
    }

    const submission = this.submissionRepository.create({
      assignmentId,
      studentLmsAccessId,
      attemptNumber: previousAttempts + 1,
      answerText: dto.textContent ?? null,
      submittedAt: now,
      isLate,
      status: AssignmentSubmissionStatus.SUBMITTED,
    } as unknown as AssignmentSubmission);

    return this.submissionRepository.save(submission);
  }

  async getMySubmissions(
    assignmentId: string,
    studentLmsAccessId: string,
  ): Promise<AssignmentSubmission[]> {
    return this.submissionRepository.find({
      where: { assignmentId, studentLmsAccessId },
      order: { attemptNumber: 'DESC' },
    });
  }

  async grade(
    submissionId: string,
    dto: GradeAssignmentDto,
    trainerId: string,
  ): Promise<AssignmentSubmission> {
    const submission = await this.submissionRepository.findOne({
      where: { id: submissionId },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    const assignment = await this.findOne(submission.assignmentId);

    if (assignment.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to grade this submission',
      );
    }

    if (dto.marksObtained < 0 || dto.marksObtained > Number(assignment.maxScore)) {
      throw new BadRequestException(
        `Marks obtained must be between 0 and ${assignment.maxScore}`,
      );
    }

    submission.score = dto.marksObtained.toFixed(2);
    submission.feedback = dto.feedback ?? null;
    submission.gradedBy = trainerId;
    submission.gradedAt = new Date();
    submission.status = AssignmentSubmissionStatus.GRADED;

    return this.submissionRepository.save(submission);
  }

  async publishGrade(
    submissionId: string,
    trainerId: string,
  ): Promise<AssignmentSubmission> {
    const submission = await this.submissionRepository.findOne({
      where: { id: submissionId },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    const assignment = await this.findOne(submission.assignmentId);

    if (assignment.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to publish this grade',
      );
    }

    if (submission.status !== AssignmentSubmissionStatus.GRADED) {
      throw new BadRequestException(
        'Only graded submissions can have their grades published',
      );
    }

    submission.status = AssignmentSubmissionStatus.RETURNED;

    return this.submissionRepository.save(submission);
  }
}
