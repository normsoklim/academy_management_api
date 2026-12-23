import {
  Injectable,
  Logger,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';

import { NotificationAutomationService } from './notification-automation.service.js';
import { NotificationSchedulerService } from '../schedules/notification-scheduler.service.js';
import { NotificationCoreService } from '../notifications/notification-core.service.js';
import {
  NotificationCategory,
  NotificationChannel,
} from '../common/enums/notification.enums.js';

export interface ScheduledNotificationCandidate {
  userId: string;
  templateKey: string;
  category: NotificationCategory;
  eventKey: string;
  channel: NotificationChannel;
  templateData: Record<string, unknown>;
  scheduledAt: Date;
  idempotencyKey: string;
}

@Injectable()
export class NotificationAutomationRunnerService {
  private readonly logger = new Logger(
    NotificationAutomationRunnerService.name,
  );

  constructor(
    private readonly automationService: NotificationAutomationService,
    private readonly schedulerService: NotificationSchedulerService,
    private readonly notificationCoreService: NotificationCoreService,
  ) {}

  @Interval(60000)
  async runScheduledRules() {
    const rules = await this.automationService.findAll();

    const scheduledRules = rules.filter(
      (rule) => rule.isActive && rule.triggerType === 'SCHEDULED',
    );

    for (const rule of scheduledRules) {
      try {
        const candidates = await this.buildCandidates(rule);

        for (const candidate of candidates) {
          await this.schedulerService.scheduleNotification(candidate);
        }
      } catch (error) {
        this.logger.error(
          `Automation rule ${rule.ruleKey} failed: ${String(
            (error as Error)?.message,
          )}`,
        );
      }
    }
  }

  private async buildCandidates(
    rule: ImportedRule,
  ): Promise<ScheduledNotificationCandidate[]> {
    // Module-specific business logic (e.g. memberships expiring in N days,
    // events starting tomorrow) is wired here per rule key. For the first
    // release this returns no candidates; individual modules register their
    // own automation handlers against their business entities.
    return [];
  }
}

interface ImportedRule {
  ruleKey: string;
  isActive: boolean;
  triggerType: string;
}
