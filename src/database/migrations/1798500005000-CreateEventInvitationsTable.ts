import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventInvitationsTable1798500005000 implements MigrationInterface {
    name = 'CreateEventInvitationsTable1798500005000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."event_invitations_status_enum" AS ENUM('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED')`);

        await queryRunner.query(`CREATE TABLE "event_invitations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "user_id" uuid, "email" character varying(255) NOT NULL, "full_name" character varying(200), "invitation_token_hash" character varying(255), "status" "public"."event_invitations_status_enum" NOT NULL DEFAULT 'PENDING', "invited_by" uuid NOT NULL, "invited_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "expires_at" TIMESTAMP WITH TIME ZONE, "responded_at" TIMESTAMP WITH TIME ZONE, "revoked_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_event_invitations_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_invitations_status" ON "event_invitations" ("event_id", "status") `);

        await queryRunner.query(`ALTER TABLE "event_invitations" ADD CONSTRAINT "FK_event_invitations_event_id" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_invitations" ADD CONSTRAINT "FK_event_invitations_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`CREATE UNIQUE INDEX "uq_event_invitation_user" ON "event_invitations" ("event_id", "user_id") WHERE "user_id" IS NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_event_invitation_email" ON "event_invitations" ("event_id", LOWER("email"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_event_invitation_email"`);
        await queryRunner.query(`DROP INDEX "public"."uq_event_invitation_user"`);
        await queryRunner.query(`ALTER TABLE "event_invitations" DROP CONSTRAINT "FK_event_invitations_user_id"`);
        await queryRunner.query(`ALTER TABLE "event_invitations" DROP CONSTRAINT "FK_event_invitations_event_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_invitations_status"`);
        await queryRunner.query(`DROP TABLE "event_invitations"`);
        await queryRunner.query(`DROP TYPE "public"."event_invitations_status_enum"`);
    }
}
