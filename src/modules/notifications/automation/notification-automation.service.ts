import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NotificationAutomationRule } from './entities/notification-automation-rule.entity.js';

export interface CreateAutomationRuleInput {
  ruleKey: string;
  name: string;
  description?: string | null;
  templateKey: string;
  category: string;
  triggerType: 'EVENT' | 'SCHEDULED';
  triggerConfig?: Record<string, unknown>;
  channelConfig?: Record<string, unknown>;
  createdBy: string;
}

export interface UpdateAutomationRuleInput {
  name?: string;
  description?: string | null;
  templateKey?: string;
  category?: string;
  triggerType?: 'EVENT' | 'SCHEDULED';
  triggerConfig?: Record<string, unknown>;
  channelConfig?: Record<string, unknown>;
  isActive?: boolean;
  updatedBy: string;
}

@Injectable()
export class NotificationAutomationService {
  constructor(
    @InjectRepository(NotificationAutomationRule)
    private readonly ruleRepository: Repository<NotificationAutomationRule>,
  ) {}

  async createRule(input: CreateAutomationRuleInput) {
    const existing = await this.ruleRepository.findOne({
      where: { ruleKey: input.ruleKey },
    });

    if (existing) {
      throw new BadRequestException('Automation rule key already exists.');
    }

    const rule = this.ruleRepository.create({
      ...input,
      triggerConfig: input.triggerConfig ?? {},
      channelConfig: input.channelConfig ?? {},
      isActive: true,
    });

    return this.ruleRepository.save(rule);
  }

  async findAll() {
    return this.ruleRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string) {
    const rule = await this.ruleRepository.findOne({ where: { id } });

    if (!rule) {
      throw new NotFoundException('Automation rule not found.');
    }

    return rule;
  }

  async updateRule(
    id: string,
    input: UpdateAutomationRuleInput,
  ) {
    const rule = await this.findOne(id);

    Object.assign(rule, input);

    return this.ruleRepository.save(rule);
  }

  async activate(id: string, actorUserId: string) {
    const rule = await this.findOne(id);
    rule.isActive = true;
    rule.updatedBy = actorUserId;
    return this.ruleRepository.save(rule);
  }

  async deactivate(id: string, actorUserId: string) {
    const rule = await this.findOne(id);
    rule.isActive = false;
    rule.updatedBy = actorUserId;
    return this.ruleRepository.save(rule);
  }
}
