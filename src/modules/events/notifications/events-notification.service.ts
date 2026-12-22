import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { Event } from '../entities/event.entity.js';
import { EventRegistration } from '../entities/event-registration.entity.js';
import { EventInvitation } from '../entities/event-invitation.entity.js';
import { EventAnnouncement } from '../entities/event-announcement.entity.js';
import { NotificationService } from '../../notifications/services/notification.service.js';
import {
  NotificationChannel,
  NotificationPriority,
  NotificationType,
} from '../../notifications/enums/notification-enums.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import {
  EVENT_NOTIFICATION_TEMPLATES,
  EVENT_NOTIFICATION_TYPES,
  IDEMPOTENCY_KEYS,
} from './events-notification.constants.js';

@Injectable()
export class EventsNotificationService {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async notifyEventPublished(
    event: Event,
    publishedBy: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    const recipients = [event.createdBy, event.organizerId].filter(
      (id): id is string => id !== null && id !== undefined,
    );

    for (const recipientId of recipients) {
      await this.notificationService.create(
        {
          recipientId,
          type: NotificationType.SYSTEM,
          title: 'Event Published',
          message: `Event "${event.title}" has been published.`,
          channel: NotificationChannel.IN_APP,
          priority: NotificationPriority.NORMAL,
          entityType: 'EVENT',
          entityId: event.id,
          metadata: {
            templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_PUBLISHED,
            eventId: event.id,
            idempotencyKey: `event-published:${event.id}`,
          },
        },
        manager,
      );
    }

    await this.auditLogsService.record({
      actorUserId: publishedBy,
      action: 'EVENT_NOTIFICATION_PUBLISHED',
      entityType: 'EVENT',
      entityId: event.id,
      description: `Notification sent for published event "${event.title}"`,
      ...requestInfo,
    });
  }

  async notifyEventCancelled(
    event: Event,
    cancelledBy: string,
    reason: string | null,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    const message = reason
      ? `Event "${event.title}" has been cancelled. Reason: ${reason}`
      : `Event "${event.title}" has been cancelled.`;

    const recipients = [event.createdBy, event.organizerId].filter(
      (id): id is string => id !== null && id !== undefined,
    );

    for (const recipientId of recipients) {
      await this.notificationService.create(
        {
          recipientId,
          type: NotificationType.SYSTEM,
          title: 'Event Cancelled',
          message,
          channel: NotificationChannel.IN_APP,
          priority: NotificationPriority.HIGH,
          entityType: 'EVENT',
          entityId: event.id,
          metadata: {
            templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_CANCELLED,
            eventId: event.id,
            cancellationReason: reason,
            idempotencyKey: `event-cancelled:${event.id}`,
          },
        },
        manager,
      );
    }

    await this.auditLogsService.record({
      actorUserId: cancelledBy,
      action: 'EVENT_NOTIFICATION_CANCELLED',
      entityType: 'EVENT',
      entityId: event.id,
      description: `Cancellation notification sent for event "${event.title}"`,
      ...requestInfo,
    });
  }

  async notifyEventCompleted(
    event: Event,
    completedBy: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    const recipients = [event.createdBy, event.organizerId].filter(
      (id): id is string => id !== null && id !== undefined,
    );

    for (const recipientId of recipients) {
      await this.notificationService.create(
        {
          recipientId,
          type: NotificationType.SYSTEM,
          title: 'Event Completed',
          message: `Event "${event.title}" has been marked as completed.`,
          channel: NotificationChannel.IN_APP,
          priority: NotificationPriority.NORMAL,
          entityType: 'EVENT',
          entityId: event.id,
          metadata: {
            templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_COMPLETED,
            eventId: event.id,
            idempotencyKey: `event-completed:${event.id}`,
          },
        },
        manager,
      );
    }

    await this.auditLogsService.record({
      actorUserId: completedBy,
      action: 'EVENT_NOTIFICATION_COMPLETED',
      entityType: 'EVENT',
      entityId: event.id,
      description: `Completion notification sent for event "${event.title}"`,
      ...requestInfo,
    });
  }

  async notifyRegistrationSubmitted(
    registration: EventRegistration,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Registration Submitted',
        message: `Your registration for "${registration.fullName}" has been submitted with status ${registration.status}.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_REGISTRATION_SUBMITTED,
          eventId: registration.eventId,
          idempotencyKey: `event-registration-submitted:${registration.id}`,
        },
      },
      manager,
    );
  }

  async notifyRegistrationApproved(
    registration: EventRegistration,
    approvedBy: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Registration Approved',
        message: `Your registration has been approved.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.HIGH,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_REGISTRATION_APPROVED,
          eventId: registration.eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_REGISTRATION_APPROVED(
            registration.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: approvedBy,
      action: 'EVENT_NOTIFICATION_REGISTRATION_APPROVED',
      entityType: 'EVENT_REGISTRATION',
      entityId: registration.id,
      description: `Approval notification sent for registration ${registration.id}`,
      ...requestInfo,
    });
  }

  async notifyRegistrationRejected(
    registration: EventRegistration,
    rejectedBy: string,
    reason: string | null,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    const message = reason
      ? `Your registration has been rejected. Reason: ${reason}`
      : `Your registration has been rejected.`;

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Registration Rejected',
        message,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.HIGH,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_REGISTRATION_REJECTED,
          eventId: registration.eventId,
          rejectionReason: reason,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_REGISTRATION_REJECTED(
            registration.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: rejectedBy,
      action: 'EVENT_NOTIFICATION_REGISTRATION_REJECTED',
      entityType: 'EVENT_REGISTRATION',
      entityId: registration.id,
      description: `Rejection notification sent for registration ${registration.id}`,
      ...requestInfo,
    });
  }

  async notifyRegistrationCancelled(
    registration: EventRegistration,
    cancelledBy: string,
    reason: string | null,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    const message = reason
      ? `Your registration has been cancelled. Reason: ${reason}`
      : `Your registration has been cancelled.`;

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Registration Cancelled',
        message,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_REGISTRATION_CANCELLED,
          eventId: registration.eventId,
          cancellationReason: reason,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_REGISTRATION_CANCELLED(
            registration.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: cancelledBy,
      action: 'EVENT_NOTIFICATION_REGISTRATION_CANCELLED',
      entityType: 'EVENT_REGISTRATION',
      entityId: registration.id,
      description: `Cancellation notification sent for registration ${registration.id}`,
      ...requestInfo,
    });
  }

  async notifyRegistrationWaitlisted(
    registration: EventRegistration,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Added to Waiting List',
        message: `You have been added to the waiting list.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_REGISTRATION_WAITLISTED,
          eventId: registration.eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_REGISTRATION_WAITLISTED(
            registration.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: null,
      action: 'EVENT_NOTIFICATION_REGISTRATION_WAITLISTED',
      entityType: 'EVENT_REGISTRATION',
      entityId: registration.id,
      description: `Waitlist notification sent for registration ${registration.id}`,
      ...requestInfo,
    });
  }

  async notifyWaitlistPromoted(
    registration: EventRegistration,
    promotedBy: string | null,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    if (!registration.userId) {
      return;
    }

    await this.notificationService.create(
      {
        recipientId: registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Waiting List Promotion',
        message: `You have been promoted from the waiting list.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.HIGH,
        entityType: 'EVENT_REGISTRATION',
        entityId: registration.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_WAITLIST_PROMOTED,
          eventId: registration.eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_WAITLIST_PROMOTED(
            registration.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: promotedBy,
      action: 'EVENT_NOTIFICATION_WAITLIST_PROMOTED',
      entityType: 'EVENT_REGISTRATION',
      entityId: registration.id,
      description: `Waitlist promotion notification sent for registration ${registration.id}`,
      ...requestInfo,
    });
  }

  async notifyInvitationReceived(
    invitation: EventInvitation,
    invitedBy: string,
    plainToken: string | null,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    const recipientId = invitation.userId;

    if (!recipientId) {
      return;
    }

    const tokenInfo = plainToken
      ? ` Use token: ${plainToken}`
      : '';

    await this.notificationService.create(
      {
        recipientId,
        type: NotificationType.SYSTEM,
        title: 'Event Invitation',
        message: `You have been invited to an event.${tokenInfo}`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: invitation.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_INVITATION_RECEIVED,
          eventId: invitation.eventId,
          idempotencyKey: `event-invitation-received:${invitation.id}`,
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: invitedBy,
      action: 'EVENT_NOTIFICATION_INVITATION_RECEIVED',
      entityType: 'EVENT_INVITATION',
      entityId: invitation.id,
      description: `Invitation notification sent to ${invitation.email}`,
      ...requestInfo,
    });
  }

  async notifyInvitationAccepted(
    invitation: EventInvitation,
    userId: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    await this.notificationService.create(
      {
        recipientId: userId,
        type: NotificationType.SYSTEM,
        title: 'Invitation Accepted',
        message: `An invitation has been accepted.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: invitation.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_INVITATION_ACCEPTED,
          eventId: invitation.eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_INVITATION_ACCEPTED(
            invitation.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: userId,
      action: 'EVENT_NOTIFICATION_INVITATION_ACCEPTED',
      entityType: 'EVENT_INVITATION',
      entityId: invitation.id,
      description: `Invitation acceptance notification sent`,
      ...requestInfo,
    });
  }

  async notifyInvitationDeclined(
    invitation: EventInvitation,
    userId: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    await this.notificationService.create(
      {
        recipientId: userId,
        type: NotificationType.SYSTEM,
        title: 'Invitation Declined',
        message: `An invitation has been declined.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: invitation.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_INVITATION_DECLINED,
          eventId: invitation.eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_INVITATION_DECLINED(
            invitation.id,
          ),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: userId,
      action: 'EVENT_NOTIFICATION_INVITATION_DECLINED',
      entityType: 'EVENT_INVITATION',
      entityId: invitation.id,
      description: `Invitation decline notification sent`,
      ...requestInfo,
    });
  }

  async notifyInvitationRevoked(
    invitation: EventInvitation,
    revokedBy: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    const recipientId = invitation.userId;

    if (!recipientId) {
      return;
    }

    await this.notificationService.create(
      {
        recipientId,
        type: NotificationType.SYSTEM,
        title: 'Invitation Revoked',
        message: `Your invitation has been revoked.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_INVITATION',
        entityId: invitation.id,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_INVITATION_REVOKED,
          eventId: invitation.eventId,
          idempotencyKey: `event-invitation-revoked:${invitation.id}`,
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: revokedBy,
      action: 'EVENT_NOTIFICATION_INVITATION_REVOKED',
      entityType: 'EVENT_INVITATION',
      entityId: invitation.id,
      description: `Invitation revocation notification sent`,
      ...requestInfo,
    });
  }

  async notifyAnnouncementPublished(
    announcement: EventAnnouncement,
    publishedBy: string,
    recipientCount: number,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    await this.auditLogsService.record({
      actorUserId: publishedBy,
      action: 'EVENT_NOTIFICATION_ANNOUNCEMENT_PUBLISHED',
      entityType: 'EVENT_ANNOUNCEMENT',
      entityId: announcement.id,
      description: `Announcement notification sent to ${recipientCount} recipients`,
      ...requestInfo,
    });
  }

  async notifyScheduleUpdated(
    scheduleId: string,
    eventId: string,
    updatedBy: string,
    requestInfo: AuditRequestInfo,
    manager?: EntityManager,
  ): Promise<void> {
    await this.notificationService.create(
      {
        recipientId: '',
        type: NotificationType.SYSTEM,
        title: 'Schedule Updated',
        message: `An event schedule has been updated.`,
        channel: NotificationChannel.IN_APP,
        priority: NotificationPriority.NORMAL,
        entityType: 'EVENT_SCHEDULE',
        entityId: scheduleId,
        metadata: {
          templateKey: EVENT_NOTIFICATION_TEMPLATES.EVENT_SCHEDULE_UPDATED,
          eventId,
          idempotencyKey: IDEMPOTENCY_KEYS.EVENT_SCHEDULE_UPDATED(scheduleId, 1),
        },
      },
      manager,
    );

    await this.auditLogsService.record({
      actorUserId: updatedBy,
      action: 'EVENT_NOTIFICATION_SCHEDULE_UPDATED',
      entityType: 'EVENT_SCHEDULE',
      entityId: scheduleId,
      description: `Schedule update notification sent`,
      ...requestInfo,
    });
  }
}
