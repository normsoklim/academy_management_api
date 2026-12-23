import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNotificationAutomationTables1799100000000
  implements MigrationInterface
{
  name = 'CreateNotificationAutomationTables1799100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE notification_automation_rules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        rule_key VARCHAR(100) NOT NULL UNIQUE,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        template_key VARCHAR(100) NOT NULL,
        category VARCHAR(50) NOT NULL,
        trigger_type VARCHAR(30) NOT NULL
          CHECK (trigger_type IN ('EVENT', 'SCHEDULED')),
        trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
        channel_config JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        updated_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX idx_notification_automation_active
      ON notification_automation_rules(is_active, trigger_type);
    `);

    await queryRunner.query(`
      CREATE TABLE notification_schedules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        template_key VARCHAR(100) NOT NULL,
        category VARCHAR(50) NOT NULL,
        event_key VARCHAR(100) NOT NULL,
        channel VARCHAR(20) NOT NULL
          CHECK (channel IN ('EMAIL', 'IN_APP')),
        template_data JSONB NOT NULL DEFAULT '{}'::jsonb,
        scheduled_at TIMESTAMPTZ NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
          CHECK (
            status IN (
              'PENDING',
              'PROCESSING',
              'COMPLETED',
              'FAILED',
              'CANCELLED'
            )
          ),
        notification_id UUID NULL
          REFERENCES notifications(id) ON DELETE SET NULL,
        idempotency_key VARCHAR(255) NOT NULL UNIQUE,
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        last_error TEXT,
        processed_at TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX idx_notification_schedules_due
      ON notification_schedules(status, scheduled_at)
      WHERE status IN ('PENDING', 'FAILED');
    `);

    await queryRunner.query(`
      CREATE INDEX idx_notification_schedules_user
      ON notification_schedules(user_id, scheduled_at DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS notification_schedules`,
    );

    await queryRunner.query(
      `DROP TABLE IF EXISTS notification_automation_rules`,
    );
  }
}
