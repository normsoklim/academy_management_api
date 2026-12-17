import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvoiceAndReceiptTables1797521256474
  implements MigrationInterface
{
  name = 'CreateInvoiceAndReceiptTables1797521256474';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."invoices_status_enum" AS ENUM('draft', 'issued', 'partially_paid', 'paid', 'void')`,
    );

    await queryRunner.query(`
      CREATE TABLE "invoices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "invoice_number" character varying(50) NOT NULL,
        "enrollment_id" uuid NOT NULL,
        "billing_purpose" character varying(50) NOT NULL DEFAULT 'enrollment_fee',
        "status" "public"."invoices_status_enum" NOT NULL DEFAULT 'draft',
        "bill_to_name" character varying(200) NOT NULL,
        "bill_to_email" character varying(255),
        "bill_to_phone" character varying(30),
        "invoice_date" date NOT NULL,
        "due_date" date,
        "currency" character varying(3) NOT NULL DEFAULT 'USD',
        "subtotal" numeric(12,2) NOT NULL DEFAULT '0',
        "discount_amount" numeric(12,2) NOT NULL DEFAULT '0',
        "tax_amount" numeric(12,2) NOT NULL DEFAULT '0',
        "total_amount" numeric(12,2) NOT NULL,
        "notes" text,
        "created_by" uuid,
        "issued_at" TIMESTAMP WITH TIME ZONE,
        "voided_at" TIMESTAMP WITH TIME ZONE,
        "voided_by" uuid,
        "void_reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_invoices" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoices_invoice_number" ON "invoices" ("invoice_number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoices_enrollment_billing_purpose" ON "invoices" ("enrollment_id", "billing_purpose")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_enrollment_id" ON "invoices" ("enrollment_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_status" ON "invoices" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_due_date" ON "invoices" ("due_date")`,
    );

    await queryRunner.query(`
      CREATE TABLE "invoice_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "invoice_id" uuid NOT NULL,
        "description" character varying(255) NOT NULL,
        "quantity" numeric(12,2) NOT NULL,
        "unit_price" numeric(12,2) NOT NULL,
        "discount_amount" numeric(12,2) NOT NULL DEFAULT '0',
        "tax_amount" numeric(12,2) NOT NULL DEFAULT '0',
        "line_total" numeric(12,2) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_invoice_items" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_invoice_items_invoice_id" ON "invoice_items" ("invoice_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "invoice_status_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "invoice_id" uuid NOT NULL,
        "old_status" "public"."invoices_status_enum",
        "new_status" "public"."invoices_status_enum" NOT NULL,
        "changed_by" uuid,
        "reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_invoice_status_history" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_invoice_status_history_invoice_id" ON "invoice_status_history" ("invoice_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "payment_receipts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "receipt_number" character varying(50) NOT NULL,
        "payment_id" uuid NOT NULL,
        "payer_name" character varying(200) NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "payment_method" character varying(30) NOT NULL,
        "transaction_reference" character varying(255),
        "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "pdf_url" text,
        "voided_at" TIMESTAMP WITH TIME ZONE,
        "void_reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "REL_payment_receipts_payment_id" UNIQUE ("payment_id"),
        CONSTRAINT "PK_payment_receipts" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payment_receipts_receipt_number" ON "payment_receipts" ("receipt_number")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payment_receipts_payment_id" ON "payment_receipts" ("payment_id")`,
    );

    await queryRunner.query(`ALTER TABLE "payments" ADD "invoice_id" uuid`);
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_invoice_id" ON "payments" ("invoice_id")`,
    );

    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "FK_invoices_enrollment"
      FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "FK_invoices_created_by"
      FOREIGN KEY ("created_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "invoice_items"
      ADD CONSTRAINT "FK_invoice_items_invoice"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "invoice_status_history"
      ADD CONSTRAINT "FK_invoice_status_history_invoice"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "invoice_status_history"
      ADD CONSTRAINT "FK_invoice_status_history_changed_by"
      FOREIGN KEY ("changed_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD CONSTRAINT "FK_payments_invoice"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "payment_receipts"
      ADD CONSTRAINT "FK_payment_receipts_payment"
      FOREIGN KEY ("payment_id") REFERENCES "payments"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    // receipt_number_seq already exists from CreatePaymentTables on databases
    // upgraded from earlier steps; ensure it exists for fresh/manual setups.
    await queryRunner.query(
      `CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 1`,
    );
    await queryRunner.query(
      `CREATE SEQUENCE IF NOT EXISTS receipt_number_seq START WITH 1`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payment_receipts" DROP CONSTRAINT "FK_payment_receipts_payment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_invoice"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoice_status_history" DROP CONSTRAINT "FK_invoice_status_history_changed_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoice_status_history" DROP CONSTRAINT "FK_invoice_status_history_invoice"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoice_items" DROP CONSTRAINT "FK_invoice_items_invoice"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_created_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_enrollment"`,
    );

    await queryRunner.query(`DROP INDEX "public"."IDX_payments_invoice_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "invoice_id"`);

    await queryRunner.query(
      `DROP INDEX "public"."UQ_payment_receipts_payment_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_payment_receipts_receipt_number"`,
    );
    await queryRunner.query(`DROP TABLE "payment_receipts"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoice_status_history_invoice_id"`,
    );
    await queryRunner.query(`DROP TABLE "invoice_status_history"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoice_items_invoice_id"`,
    );
    await queryRunner.query(`DROP TABLE "invoice_items"`);

    await queryRunner.query(`DROP INDEX "public"."IDX_invoices_due_date"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_invoices_status"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoices_enrollment_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoices_enrollment_billing_purpose"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoices_invoice_number"`,
    );
    await queryRunner.query(`DROP TABLE "invoices"`);
    await queryRunner.query(`DROP TYPE "public"."invoices_status_enum"`);

    // receipt_number_seq is owned by CreatePaymentTables and intentionally
    // left in place; only the sequence introduced here is removed.
    await queryRunner.query(`DROP SEQUENCE IF EXISTS invoice_number_seq`);
  }
}
