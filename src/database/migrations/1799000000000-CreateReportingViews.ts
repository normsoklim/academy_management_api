import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Reporting & KPI Dashboard - Database views.
 *
 * Design decision (Step 9.15.2): do not duplicate existing business data.
 * These are read-only PostgreSQL views that aggregate directly from the
 * existing module tables. Zero new reporting business tables are created.
 *
 * All views exclude soft-deleted records (deleted_at IS NULL) and use
 * `timezone('Asia/Phnom_Penh', ...)` for reporting date boundaries so
 * dashboard totals match their detailed reports.
 */
export class CreateReportingViews1799000000000 implements MigrationInterface {
  name = 'CreateReportingViews1799000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_student_summary AS
      SELECT
        s.id AS student_id,
        (s.first_name || ' ' || s.last_name) AS student_name,
        s.status AS student_status,
        s.created_at AS registered_at,
        timezone('Asia/Phnom_Penh', s.created_at)::date AS created_month
      FROM students s
      WHERE s.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_enrollment_summary AS
      SELECT
        e.id AS enrollment_id,
        e.student_id,
        b.course_id,
        e.batch_id,
        e.status AS enrollment_status,
        e.enrolled_at,
        e.confirmed_at AS completed_at
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      WHERE e.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_revenue_summary AS
      SELECT
        p.id AS transaction_id,
        p.student_id,
        p.enrollment_id,
        p.invoice_id,
        p.method AS payment_method,
        p.provider,
        CASE WHEN p.status = 'succeeded' THEN p.amount ELSE 0 END AS gross_amount,
        COALESCE(r.refunded_amount, 0) AS refunded_amount,
        CASE WHEN p.status = 'succeeded' THEN p.amount ELSE 0 END
          - COALESCE(r.refunded_amount, 0) AS net_amount,
        p.currency,
        p.status AS payment_status,
        COALESCE(p.verified_at, p.received_at, p.created_at) AS paid_at
      FROM payments p
      LEFT JOIN (
        SELECT payment_id, SUM(amount) AS refunded_amount
        FROM payment_refunds
        WHERE status = 'succeeded'
        GROUP BY payment_id
      ) r ON r.payment_id = p.id
      WHERE p.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_course_summary AS
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        c.status AS course_status,
        COALESCE(es.total_enrollments, 0) AS total_enrollments,
        COALESCE(es.active_enrollments, 0) AS active_enrollments,
        COALESCE(es.completed_enrollments, 0) AS completed_enrollments,
        COALESCE(rs.total_revenue, 0) AS total_revenue
      FROM courses c
      LEFT JOIN (
        SELECT
          b.course_id,
          COUNT(e.id) AS total_enrollments,
          COUNT(e.id) FILTER (WHERE e.status = 'active') AS active_enrollments,
          COUNT(e.id) FILTER (WHERE e.status = 'completed') AS completed_enrollments
        FROM batches b
        JOIN enrollments e ON e.batch_id = b.id AND e.deleted_at IS NULL
        WHERE b.deleted_at IS NULL
        GROUP BY b.course_id
      ) es ON es.course_id = c.id
      LEFT JOIN (
        SELECT
          b.course_id,
          SUM(CASE WHEN p.status = 'succeeded' THEN p.amount ELSE 0 END) AS total_revenue
        FROM batches b
        JOIN enrollments e ON e.batch_id = b.id AND e.deleted_at IS NULL
        JOIN payments p ON p.enrollment_id = e.id AND p.deleted_at IS NULL
        WHERE b.deleted_at IS NULL
        GROUP BY b.course_id
      ) rs ON rs.course_id = c.id
      WHERE c.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_membership_summary AS
      SELECT
        sm.id AS membership_id,
        sm.student_id AS member_id,
        sm.plan_id AS membership_type_id,
        sm.status AS membership_status,
        sm.activated_at AS started_at,
        sm.end_date AS expires_at
      FROM student_memberships sm
      WHERE sm.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_certificate_summary AS
      SELECT
        c.id AS certificate_id,
        c.student_id,
        c.course_id,
        c.batch_id,
        c.status AS certificate_status,
        c.issued_at
      FROM certificates c
      WHERE c.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_lms_summary AS
      SELECT
        sla.student_id,
        lm.id AS module_id,
        COUNT(l.id) AS total_lessons,
        COUNT(lp.id) FILTER (WHERE lp.status = 'completed') AS completed_lessons,
        COUNT(lp.id) FILTER (WHERE lp.status = 'in_progress') AS in_progress_lessons,
        CASE
          WHEN COUNT(l.id) = 0 THEN 0
          ELSE ROUND(
            100.0 * COUNT(lp.id) FILTER (WHERE lp.status = 'completed')
            / COUNT(l.id), 2
          )
        END AS progress_percentage,
        MAX(lp.last_accessed_at) AS last_activity_at
      FROM student_lms_access sla
      JOIN batches b ON b.id = sla.batch_id AND b.deleted_at IS NULL
      JOIN learning_modules lm ON lm.course_id = b.course_id AND lm.deleted_at IS NULL
      JOIN lessons l ON l.module_id = lm.id AND l.deleted_at IS NULL
      LEFT JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.lesson_id = l.id
      WHERE sla.status = 'active'
      GROUP BY sla.student_id, lm.id;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_event_summary AS
      SELECT
        e.id AS event_id,
        e.category_id,
        e.status AS event_status,
        e.event_type,
        e.event_start_at,
        e.capacity,
        COALESCE(r.total_registrations, 0) AS total_registrations,
        COALESCE(r.approved_registrations, 0) AS approved_registrations,
        COALESCE(r.waitlisted_registrations, 0) AS waitlisted_registrations
      FROM events e
      LEFT JOIN (
        SELECT
          event_id,
          COUNT(id) AS total_registrations,
          COUNT(id) FILTER (WHERE status = 'APPROVED') AS approved_registrations,
          COUNT(id) FILTER (WHERE status = 'WAITLISTED') AS waitlisted_registrations
        FROM event_registrations
        WHERE deleted_at IS NULL
        GROUP BY event_id
      ) r ON r.event_id = e.id
      WHERE e.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_staff_trainer_summary AS
      SELECT
        t.id AS trainer_id,
        t.user_id AS user_id,
        'trainer' AS staff_or_trainer_type,
        NULL::uuid AS department_id,
        t.status AS employment_status,
        COALESCE(bt.assigned_batches, 0) AS assigned_batches,
        COALESCE(bt.assigned_courses, 0) AS assigned_courses
      FROM trainers t
      LEFT JOIN (
        SELECT
          bt.trainer_id,
          COUNT(DISTINCT bt.batch_id) AS assigned_batches,
          COUNT(DISTINCT b.course_id) AS assigned_courses
        FROM batch_trainers bt
        JOIN batches b ON b.id = bt.batch_id AND b.deleted_at IS NULL
        GROUP BY bt.trainer_id
      ) bt ON bt.trainer_id = t.id
      WHERE t.deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE VIEW vw_report_business_summary AS
      WITH student_stats AS (
        SELECT
          COUNT(*) AS total_students,
          COUNT(*) FILTER (WHERE status = 'active') AS active_students
        FROM students
        WHERE deleted_at IS NULL
      ),
      enrollment_stats AS (
        SELECT
          COUNT(*) AS total_enrollments,
          COUNT(*) FILTER (WHERE status = 'active') AS active_enrollments,
          COUNT(*) FILTER (WHERE status = 'completed') AS completed_enrollments
        FROM enrollments
        WHERE deleted_at IS NULL
      ),
      course_stats AS (
        SELECT
          COUNT(*) AS total_courses,
          COUNT(*) FILTER (WHERE status = 'published') AS active_courses
        FROM courses
        WHERE deleted_at IS NULL
      ),
      revenue_stats AS (
        SELECT
          SUM(CASE WHEN status = 'succeeded' THEN amount ELSE 0 END) AS gross_revenue,
          SUM(CASE WHEN status = 'succeeded' THEN amount ELSE 0 END)
            - COALESCE((
              SELECT SUM(amount)
              FROM payment_refunds
              WHERE status = 'succeeded'
            ), 0) AS net_revenue
        FROM payments
        WHERE deleted_at IS NULL
      ),
      outstanding_stats AS (
        SELECT COALESCE(SUM(i.total_amount) - COALESCE(SUM(p.succeeded_amount), 0), 0)
          AS outstanding_balance
        FROM invoices i
        LEFT JOIN (
          SELECT invoice_id,
            SUM(CASE WHEN status = 'succeeded' THEN amount ELSE 0 END) AS succeeded_amount
          FROM payments
          WHERE deleted_at IS NULL AND invoice_id IS NOT NULL
          GROUP BY invoice_id
        ) p ON p.invoice_id = i.id
        WHERE i.deleted_at IS NULL
          AND i.status NOT IN ('draft', 'void')
      ),
      membership_stats AS (
        SELECT
          COUNT(*) AS total_memberships,
          COUNT(*) FILTER (WHERE status = 'active') AS active_memberships
        FROM student_memberships
        WHERE deleted_at IS NULL
      ),
      certificate_stats AS (
        SELECT COUNT(*) AS total_certificates
        FROM certificates
        WHERE deleted_at IS NULL AND status = 'issued'
      ),
      event_stats AS (
        SELECT
          COUNT(*) AS total_events,
          COUNT(*) FILTER (WHERE status = 'PUBLISHED') AS published_events
        FROM events
        WHERE deleted_at IS NULL
      ),
      event_reg_stats AS (
        SELECT COUNT(*) FILTER (WHERE status = 'APPROVED') AS approved_event_registrations
        FROM event_registrations
        WHERE deleted_at IS NULL
      ),
      trainer_stats AS (
        SELECT COUNT(*) AS active_trainers
        FROM trainers
        WHERE deleted_at IS NULL AND status = 'active'
      )
      SELECT
        s.total_students,
        s.active_students,
        e.total_enrollments,
        e.active_enrollments,
        c.total_courses,
        c.active_courses,
        r.gross_revenue AS total_revenue,
        o.outstanding_balance,
        m.total_memberships,
        m.active_memberships,
        cert.total_certificates,
        ev.total_events,
        er.approved_event_registrations,
        tr.active_trainers
      FROM student_stats s
      CROSS JOIN enrollment_stats e
      CROSS JOIN course_stats c
      CROSS JOIN revenue_stats r
      CROSS JOIN outstanding_stats o
      CROSS JOIN membership_stats m
      CROSS JOIN certificate_stats cert
      CROSS JOIN event_stats ev
      CROSS JOIN event_reg_stats er
      CROSS JOIN trainer_stats tr;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_business_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_staff_trainer_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_event_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_lms_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_certificate_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_membership_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_course_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_revenue_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_enrollment_summary`);
    await queryRunner.query(`DROP VIEW IF EXISTS vw_report_student_summary`);
  }
}
