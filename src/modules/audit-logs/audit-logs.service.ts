import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { AuditLog } from './entities/audit-log.entity.js';

export interface CreateAuditLogInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

const REDACTED_VALUE = '[REDACTED]';

/**
 * Keys whose values must never be written to the audit trail. Matching is
 * performed on a normalized key (lowercased, punctuation removed) so variants
 * like `password_hash`, `accessToken` and `otpCode` are all caught.
 */
const SENSITIVE_KEY_FRAGMENTS = [
  'password',
  'passwd',
  'secret',
  'token',
  'otp',
  'verificationcode',
  'authorization',
  'apikey',
  'credential',
  'cardnumber',
  'cardnum',
  'creditcard',
  'debitcard',
  'cardcvv',
  'cardcvc',
  'cvv',
  'cvc',
  'securitycode',
  'iban',
  'bankaccount',
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');

  return SENSITIVE_KEY_FRAGMENTS.some((fragment) =>
    normalized.includes(fragment),
  );
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (value instanceof Date) {
    return value;
  }

  if (value && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};

    for (const [key, nestedValue] of Object.entries(
      value as Record<string, unknown>,
    )) {
      sanitized[key] = isSensitiveKey(key)
        ? REDACTED_VALUE
        : sanitizeValue(nestedValue);
    }

    return sanitized;
  }

  return value;
}

/**
 * Returns a sanitized copy of an audit JSON object. The input object is not
 * mutated.
 */
function sanitizeRecord(
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!value) {
    return null;
  }

  return sanitizeValue(value) as Record<string, unknown>;
}

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async record(
    input: CreateAuditLogInput,
    manager?: EntityManager,
  ): Promise<AuditLog> {
    const repository = manager
      ? manager.getRepository(AuditLog)
      : this.auditLogRepository;

    const auditLog = repository.create({
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      description: input.description ?? null,
      oldValues: sanitizeRecord(input.oldValues),
      newValues: sanitizeRecord(input.newValues),
      metadata: sanitizeRecord(input.metadata),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      requestId: input.requestId ?? null,
    });

    return repository.save(auditLog);
  }

  async findAll(filters: {
    page: number;
    limit: number;
    actorUserId?: string;
    action?: string;
    entityType?: string;
    entityId?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const {
      page,
      limit,
      actorUserId,
      action,
      entityType,
      entityId,
      startDate,
      endDate,
    } = filters;

    const query = this.auditLogRepository
      .createQueryBuilder('audit')
      .leftJoin('audit.actor', 'actor')
      .addSelect([
        'actor.id',
        'actor.firstName',
        'actor.lastName',
        'actor.email',
      ]);

    if (actorUserId) {
      query.andWhere('audit.actorUserId = :actorUserId', {
        actorUserId,
      });
    }

    if (action) {
      query.andWhere('audit.action = :action', { action });
    }

    if (entityType) {
      query.andWhere('audit.entityType = :entityType', {
        entityType,
      });
    }

    if (entityId) {
      query.andWhere('audit.entityId = :entityId', {
        entityId,
      });
    }

    if (startDate) {
      query.andWhere('audit.createdAt >= :startDate', {
        startDate: new Date(startDate),
      });
    }

    if (endDate) {
      query.andWhere('audit.createdAt < :endDate', {
        endDate: new Date(endDate),
      });
    }

    const [data, total] = await query
      .orderBy('audit.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string): Promise<AuditLog | null> {
    return this.auditLogRepository.findOne({
      where: { id },
      relations: {
        actor: true,
      },
    });
  }
}
