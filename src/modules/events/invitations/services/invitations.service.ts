import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import * as crypto from 'crypto';

import { EventInvitation } from '../../entities/event-invitation.entity.js';
import { EventInvitationStatus } from '../../enums/event-invitation-status.enum.js';
import { Event } from '../../entities/event.entity.js';
import { User } from '../../../users/entities/user.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';
import { NotificationService } from '../../../notifications/services/notification.service.js';
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '../../../notifications/enums/notification-enums.js';

import { CreateEventInvitationDto } from '../dto/create-event-invitation.dto.js';
import { BulkInvitationDto } from '../dto/bulk-invitation.dto.js';
import { RespondInvitationDto } from '../dto/respond-invitation.dto.js';

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class InvitationsService {
  constructor(
    @InjectRepository(EventInvitation)
    private readonly invitationRepository: Repository<EventInvitation>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationService: NotificationService,
  ) {}

  async create(
    dto: CreateEventInvitationDto,
    invitedBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    const event = await this.eventRepository.findOne({
      where: { id: dto.eventId },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    const email = dto.email.trim().toLowerCase();

    // Find user by email if provided
    let userId: string | null = null;
    const user = await this.userRepository.findOne({ where: { email } });
    if (user) {
      userId = user.id;

      const existing = await this.invitationRepository.findOne({
        where: { eventId: dto.eventId, userId },
      });
      if (existing) {
        throw new BadRequestException('An invitation already exists for this user.');
      }
    }

    const existingEmail = await this.invitationRepository.findOne({
      where: { eventId: dto.eventId, email },
    });
    if (existingEmail) {
      throw new BadRequestException('An invitation already exists for this email.');
    }

    const rawToken = generateToken();
    const tokenHash = hashToken(rawToken);

    const invitation = this.invitationRepository.create({
      ...dto,
      email,
      userId,
      invitationTokenHash: tokenHash,
      invitedBy,
      invitedAt: new Date(),
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });

    const saved = await this.invitationRepository.save(invitation);

    await this.auditLogsService.record({
      actorUserId: invitedBy,
      action: 'EVENT_INVITATION_CREATED',
      entityType: 'EVENT_INVITATION',
      entityId: saved.id,
      description: `Created invitation for ${saved.email} to event ${dto.eventId}`,
      ...requestInfo,
    });

    // Send invitation notification
    await this.notificationService.create({
      recipientId: saved.userId ?? '',
      type: NotificationType.SYSTEM,
      title: `Invitation to ${event.title}`,
      message: `You have been invited to event "${event.title}". Use the invitation link to accept.`,
      channel: NotificationChannel.IN_APP,
      priority: NotificationPriority.NORMAL,
      entityType: 'EVENT_INVITATION',
      entityId: saved.id,
      metadata: { eventId: event.id, token: rawToken },
    });

    return { ...saved, plainToken: rawToken };
  }

  async bulkCreate(
    eventId: string,
    dto: BulkInvitationDto,
    invitedBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    const event = await this.eventRepository.findOne({
      where: { id: eventId },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    const results: Array<{ email: string; success: boolean; error?: string }> = [];

    for (const item of dto.invitations) {
      const email = item.email.trim().toLowerCase();

      // Check for existing invitation
      const existing = await this.invitationRepository.findOne({
        where: { eventId, email },
      });
      if (existing) {
        results.push({
          email,
          success: false,
          error: 'Invitation already exists for this email.',
        });
        continue;
      }

      // Find user by email if exists
      const user = await this.userRepository.findOne({ where: { email } });

      const rawToken = generateToken();
      const tokenHash = hashToken(rawToken);

      const invitation = this.invitationRepository.create({
        eventId,
        userId: user?.id ?? null,
        email,
        fullName: item.fullName ?? null,
        invitationTokenHash: tokenHash,
        invitedBy,
        invitedAt: new Date(),
        expiresAt: null,
      });

      try {
        const saved = await this.invitationRepository.save(invitation);

        await this.auditLogsService.record({
          actorUserId: invitedBy,
          action: 'EVENT_INVITATION_CREATED',
          entityType: 'EVENT_INVITATION',
          entityId: saved.id,
          description: `Created bulk invitation for ${saved.email} to event ${eventId}`,
          ...requestInfo,
        });

        results.push({ email, success: true });

        // Send invitation notification
        if (user) {
          await this.notificationService.create({
            recipientId: user.id,
            type: NotificationType.SYSTEM,
            title: `Invitation to ${event.title}`,
            message: `You have been invited to event "${event.title}".`,
            channel: NotificationChannel.IN_APP,
            priority: NotificationPriority.NORMAL,
            entityType: 'EVENT_INVITATION',
            entityId: saved.id,
            metadata: { eventId: event.id, token: rawToken },
          });
        }
      } catch (error) {
        results.push({
          email,
          success: false,
          error: 'Failed to create invitation.',
        });
      }
    }

    await this.auditLogsService.record({
      actorUserId: invitedBy,
      action: 'EVENT_INVITATION_BULK_CREATED',
      entityType: 'EVENT_INVITATION',
      entityId: eventId,
      description: `Created bulk invitations for event ${eventId}`,
      ...requestInfo,
    });

    return {
      eventId,
      total: dto.invitations.length,
      successful: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  async findAll(eventId: string, query?: any) {
    const qb = this.invitationRepository
      .createQueryBuilder('invitation')
      .where('invitation.event_id = :eventId', { eventId });

    if (query?.status) {
      qb.andWhere('invitation.status = :status', { status: query.status });
    }

    if (query?.search) {
      qb.andWhere(
        '(invitation.email ILIKE :search OR invitation.full_name ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    qb.orderBy('invitation.invited_at', 'DESC');

    if (query?.page && query?.limit) {
      qb.skip((query.page - 1) * query.limit).take(query.limit);
    }

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page: query?.page ?? 1,
      limit: query?.limit ?? 10,
      totalPages: Math.ceil(total / (query?.limit ?? 10)),
    };
  }

  async findOne(id: string) {
    const invitation = await this.invitationRepository.findOne({
      where: { id },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found.');
    }

    return invitation;
  }

  async accept(id: string, dto: RespondInvitationDto, userId: string) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const invitation = await manager.findOne(EventInvitation, {
        where: { id },
      });

      if (!invitation) {
        throw new NotFoundException('Invitation not found.');
      }

      // Verify token if provided
      if (dto.token) {
        const tokenHash = hashToken(dto.token);
        if (invitation.invitationTokenHash !== tokenHash) {
          throw new BadRequestException('Invalid invitation token.');
        }
      }

      if (invitation.status !== EventInvitationStatus.PENDING) {
        throw new BadRequestException(
          `Invitation is already ${invitation.status.toLowerCase()}.`,
        );
      }

      if (invitation.expiresAt && new Date() > invitation.expiresAt) {
        invitation.status = EventInvitationStatus.EXPIRED;
        invitation.respondedAt = new Date();
        await manager.save(EventInvitation, invitation);

        await this.auditLogsService.record({
          actorUserId: userId,
          action: 'EVENT_INVITATION_EXPIRED',
          entityType: 'EVENT_INVITATION',
          entityId: invitation.id,
          description: `Invitation expired for ${invitation.email}`,
        });

        throw new BadRequestException('Invitation has expired.');
      }

      invitation.status = EventInvitationStatus.ACCEPTED;
      invitation.respondedAt = new Date();

      const saved = await manager.save(EventInvitation, invitation);

      await this.auditLogsService.record({
        actorUserId: userId,
        action: 'EVENT_INVITATION_ACCEPTED',
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        description: `Invitation accepted by ${saved.email}`,
      });

      await this.notificationService.create({
        recipientId: saved.userId ?? userId,
        type: NotificationType.SYSTEM,
        title: 'Invitation Accepted',
        message: `You have accepted the invitation to event.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        metadata: { eventId: invitation.eventId },
      });

      return saved;
    });
  }

  async decline(id: string, dto: RespondInvitationDto, userId: string) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const invitation = await manager.findOne(EventInvitation, {
        where: { id },
      });

      if (!invitation) {
        throw new NotFoundException('Invitation not found.');
      }

      if (invitation.status !== EventInvitationStatus.PENDING) {
        throw new BadRequestException(
          `Invitation is already ${invitation.status.toLowerCase()}.`,
        );
      }

      invitation.status = EventInvitationStatus.DECLINED;
      invitation.respondedAt = new Date();

      const saved = await manager.save(EventInvitation, invitation);

      await this.auditLogsService.record({
        actorUserId: userId,
        action: 'EVENT_INVITATION_DECLINED',
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        description: `Invitation declined by ${saved.email}`,
      });

      await this.notificationService.create({
        recipientId: saved.userId ?? userId,
        type: NotificationType.SYSTEM,
        title: 'Invitation Declined',
        message: `You have declined the invitation to event.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        metadata: { eventId: invitation.eventId },
      });

      return saved;
    });
  }

  async revoke(id: string, revokedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const invitation = await manager.findOne(EventInvitation, {
        where: { id },
      });

      if (!invitation) {
        throw new NotFoundException('Invitation not found.');
      }

      if (invitation.status !== EventInvitationStatus.PENDING) {
        throw new BadRequestException(
          `Only pending invitations can be revoked. Current status: ${invitation.status}.`,
        );
      }

      invitation.status = EventInvitationStatus.REVOKED;
      invitation.revokedAt = new Date();

      const saved = await manager.save(EventInvitation, invitation);

      await this.auditLogsService.record({
        actorUserId: revokedBy,
        action: 'EVENT_INVITATION_REVOKED',
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        description: `Invitation revoked for ${saved.email}`,
        ...requestInfo,
      });

      await this.notificationService.create({
        recipientId: saved.userId ?? '',
        type: NotificationType.SYSTEM,
        title: 'Invitation Revoked',
        message: `Your invitation to event has been revoked.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: saved.id,
        metadata: { eventId: invitation.eventId },
      });

      return saved;
    });
  }

  async updateExpiration(
    id: string,
    expiresAt: string,
    updatedBy: string,
    requestInfo: AuditRequestInfo,
  ) {
    const invitation = await this.invitationRepository.findOne({
      where: { id },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found.');
    }

    invitation.expiresAt = new Date(expiresAt);
    const saved = await this.invitationRepository.save(invitation);

    await this.auditLogsService.record({
      actorUserId: updatedBy,
      action: 'EVENT_INVITATION_UPDATE',
      entityType: 'EVENT_INVITATION',
      entityId: saved.id,
      description: `Updated invitation expiration for ${saved.email}`,
      ...requestInfo,
    });

    return saved;
  }
}
