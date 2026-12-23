import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  RevenueReportFilterDto,
  RevenueGroupBy,
} from './dto/revenue-report-filter.dto.js';
import {
  RevenueOverview,
  RevenueTrend,
  PaymentStatusDistribution,
  PaymentMethodDistribution,
  OutstandingBalanceReport,
  RefundReport,
  RevenueGrowthReport,
} from './interfaces/revenue-report.interface.js';

const DATE_BOUND = `
  ($1::date IS NULL OR paid_at >= $1::date)
  AND ($2::date IS NULL OR paid_at < ($2::date + INTERVAL '1 day'))
`;

const CURRENCY_FILTER = `AND ($3::text IS NULL OR currency = $3)`;

@Injectable()
export class RevenueReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: RevenueReportFilterDto,
  ): Promise<RevenueOverview[]> {
    const revenueRows = await this.dataSource.query<{
      currency: string;
      gross: string;
      refunded: string;
      net: string;
    }[]>(
      `
      SELECT
        currency,
        COALESCE(SUM(gross_amount), 0)::numeric AS gross,
        COALESCE(SUM(refunded_amount), 0)::numeric AS refunded,
        COALESCE(SUM(net_amount), 0)::numeric AS net
      FROM vw_report_revenue_summary
      WHERE ${DATE_BOUND} ${CURRENCY_FILTER}
      GROUP BY currency
      ORDER BY currency
    `,
      [filters.startDate ?? null, filters.endDate ?? null, filters.currency ?? null],
    );

    const outstanding = await this.getOutstanding(filters);

    return revenueRows.map((row) => {
      const out = outstanding.find((o) => o.currency === row.currency);
      return {
        currency: row.currency,
        grossRevenue: Number(row.gross ?? 0),
        refundedAmount: Number(row.refunded ?? 0),
        netRevenue: Number(row.net ?? 0),
        outstandingBalance: Number(out?.totalOutstanding ?? 0),
      };
    });
  }

  async getTrends(
    filters: RevenueReportFilterDto,
  ): Promise<RevenueTrend[]> {
    const format =
      filters.groupBy === RevenueGroupBy.DAY
        ? "'YYYY-MM-DD'"
        : filters.groupBy === RevenueGroupBy.WEEK
          ? "'IYYY-IW'"
          : "'YYYY-MM'";

    const rows = await this.dataSource.query<{
      period: string;
      currency: string;
      gross: string;
      refunded: string;
      net: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', paid_at), ${format}) AS period,
        currency,
        COALESCE(SUM(gross_amount), 0)::numeric AS gross,
        COALESCE(SUM(refunded_amount), 0)::numeric AS refunded,
        COALESCE(SUM(net_amount), 0)::numeric AS net
      FROM vw_report_revenue_summary
      WHERE ${DATE_BOUND} ${CURRENCY_FILTER}
      GROUP BY period, currency
      ORDER BY period, currency
    `,
      [filters.startDate ?? null, filters.endDate ?? null, filters.currency ?? null],
    );

    return rows.map((row) => ({
      period: row.period,
      currency: row.currency,
      grossRevenue: Number(row.gross ?? 0),
      refundedAmount: Number(row.refunded ?? 0),
      netRevenue: Number(row.net ?? 0),
    }));
  }

  async getPaymentStatus(
    filters: RevenueReportFilterDto,
  ): Promise<PaymentStatusDistribution[]> {
    const rows = await this.dataSource.query<{
      status: string;
      currency: string;
      count: string;
      amount: string;
    }[]>(
      `
      SELECT
        payment_status AS status,
        currency,
        COUNT(*)::int AS count,
        COALESCE(SUM(gross_amount), 0)::numeric AS amount
      FROM vw_report_revenue_summary
      WHERE ${DATE_BOUND} ${CURRENCY_FILTER}
      GROUP BY payment_status, currency
      ORDER BY payment_status, currency
    `,
      [filters.startDate ?? null, filters.endDate ?? null, filters.currency ?? null],
    );

    return rows.map((row) => ({
      status: row.status,
      currency: row.currency,
      totalPayments: Number(row.count ?? 0),
      totalAmount: Number(row.amount ?? 0),
    }));
  }

  async getPaymentMethods(
    filters: RevenueReportFilterDto,
  ): Promise<PaymentMethodDistribution[]> {
    const rows = await this.dataSource.query<{
      method: string;
      currency: string;
      count: string;
      amount: string;
    }[]>(
      `
      SELECT
        payment_method AS method,
        currency,
        COUNT(*)::int AS count,
        COALESCE(SUM(gross_amount), 0)::numeric AS amount
      FROM vw_report_revenue_summary
      WHERE ${DATE_BOUND} ${CURRENCY_FILTER}
        AND payment_status = 'succeeded'
      GROUP BY payment_method, currency
      ORDER BY amount DESC
    `,
      [filters.startDate ?? null, filters.endDate ?? null, filters.currency ?? null],
    );

    return rows.map((row) => ({
      paymentMethod: row.method,
      currency: row.currency,
      totalPayments: Number(row.count ?? 0),
      totalRevenue: Number(row.amount ?? 0),
    }));
  }

  async getOutstanding(
    filters: RevenueReportFilterDto,
  ): Promise<OutstandingBalanceReport[]> {
    const rows = await this.dataSource.query<{
      currency: string;
      total_outstanding: string;
      unpaid_count: string;
      overdue_count: string;
    }[]>(
      `
      SELECT
        i.currency AS currency,
        COALESCE(SUM(i.total_amount) - COALESCE(SUM(p.succeeded_amount), 0), 0)
          ::numeric AS total_outstanding,
        COUNT(*) FILTER (
          WHERE i.total_amount - COALESCE(p.succeeded_amount, 0) > 0
        )::int AS unpaid_count,
        COUNT(*) FILTER (
          WHERE i.total_amount - COALESCE(p.succeeded_amount, 0) > 0
            AND i.due_date < now()
        )::int AS overdue_count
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
        AND ($1::text IS NULL OR i.currency = $1)
      GROUP BY i.currency
      ORDER BY i.currency
    `,
      [filters.currency ?? null],
    );

    return rows.map((row) => ({
      currency: row.currency,
      totalOutstanding: Number(row.total_outstanding ?? 0),
      unpaidCount: Number(row.unpaid_count ?? 0),
      overdueCount: Number(row.overdue_count ?? 0),
    }));
  }

  async getByCourse(
    filters: RevenueReportFilterDto,
  ): Promise<{
    courseId: string;
    courseName: string;
    currency: string;
    netRevenue: number;
  }[]> {
    const rows = await this.dataSource.query<{
      id: string;
      name: string;
      currency: string;
      amount: string;
    }[]>(
      `
      SELECT
        c.id AS id,
        c.title AS name,
        p.currency AS currency,
        COALESCE(SUM(p.net_amount), 0)::numeric AS amount
      FROM vw_report_revenue_summary p
      JOIN enrollments e ON e.id = p.enrollment_id AND e.deleted_at IS NULL
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      WHERE p.payment_status = 'succeeded'
        AND ($1::date IS NULL OR p.paid_at >= $1::date)
        AND ($2::date IS NULL OR p.paid_at < ($2::date + INTERVAL '1 day'))
        AND ($3::text IS NULL OR p.currency = $3)
        AND ($4::uuid IS NULL OR c.id = $4)
        AND ($5::uuid IS NULL OR b.id = $5)
      GROUP BY c.id, c.title, p.currency
      ORDER BY amount DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.currency ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    return rows.map((row) => ({
      courseId: row.id,
      courseName: row.name,
      currency: row.currency,
      netRevenue: Number(row.amount ?? 0),
    }));
  }

  async getByMembership(
    filters: RevenueReportFilterDto,
  ): Promise<{
    membershipTypeId: string;
    membershipTypeName: string;
    currency: string;
    netRevenue: number;
  }[]> {
    const rows = await this.dataSource.query<{
      id: string;
      name: string;
      currency: string;
      amount: string;
    }[]>(
      `
      SELECT
        mp.id AS id,
        mp.name AS name,
        p.currency AS currency,
        COALESCE(SUM(p.net_amount), 0)::numeric AS amount
      FROM vw_report_revenue_summary p
      JOIN student_memberships sm ON sm.student_id = p.student_id
        AND p.paid_at >= sm.activated_at
        AND p.paid_at <= COALESCE(sm.end_date, 'infinity'::timestamptz)
      JOIN membership_plans mp ON mp.id = sm.plan_id AND mp.deleted_at IS NULL
      WHERE p.payment_status = 'succeeded'
        AND ($1::date IS NULL OR p.paid_at >= $1::date)
        AND ($2::date IS NULL OR p.paid_at < ($2::date + INTERVAL '1 day'))
        AND ($3::text IS NULL OR p.currency = $3)
        AND ($4::uuid IS NULL OR sm.plan_id = $4)
      GROUP BY mp.id, mp.name, p.currency
      ORDER BY amount DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.currency ?? null,
        filters.membershipTypeId ?? null,
      ],
    );

    return rows.map((row) => ({
      membershipTypeId: row.id,
      membershipTypeName: row.name,
      currency: row.currency,
      netRevenue: Number(row.amount ?? 0),
    }));
  }

  async getRefunds(
    filters: RevenueReportFilterDto,
  ): Promise<RefundReport[]> {
    const rows = await this.dataSource.query<{
      currency: string;
      count: string;
      amount: string;
    }[]>(
      `
      SELECT
        p.currency AS currency,
        COUNT(r.id)::int AS count,
        COALESCE(SUM(r.amount), 0)::numeric AS amount
      FROM payment_refunds r
      JOIN payments p ON p.id = r.payment_id AND p.deleted_at IS NULL
      WHERE r.status = 'succeeded'
        AND r.processed_at IS NOT NULL
        AND ($1::text IS NULL OR p.currency = $1)
        AND ($2::date IS NULL OR r.processed_at >= $2::date)
        AND ($3::date IS NULL OR r.processed_at < ($3::date + INTERVAL '1 day'))
      GROUP BY p.currency
      ORDER BY p.currency
    `,
      [filters.currency ?? null, filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      totalRefunds: Number(row.count ?? 0),
      refundedAmount: Number(row.amount ?? 0),
    }));
  }

  async getGrowth(
    filters: RevenueReportFilterDto,
  ): Promise<RevenueGrowthReport[]> {
    const periods = this.getPeriods(filters);
    const currentRow = await this.dataSource.query<{ net: string }[]>(
      `
      SELECT COALESCE(SUM(net_amount), 0)::numeric AS net
      FROM vw_report_revenue_summary
      WHERE paid_at >= $1::date
        AND paid_at < ($2::date + INTERVAL '1 day')
        AND ($3::text IS NULL OR currency = $3)
    `,
      [periods.currentStart, periods.currentEnd, filters.currency ?? null],
    );

    const previousRow = await this.dataSource.query<{ net: string }[]>(
      `
      SELECT COALESCE(SUM(net_amount), 0)::numeric AS net
      FROM vw_report_revenue_summary
      WHERE paid_at >= $1::date
        AND paid_at < ($2::date + INTERVAL '1 day')
        AND ($3::text IS NULL OR currency = $3)
    `,
      [periods.previousStart, periods.previousEnd, filters.currency ?? null],
    );

    const currentPeriodRevenue = Number(currentRow?.[0]?.net ?? 0);
    const previousPeriodRevenue = Number(previousRow?.[0]?.net ?? 0);
    const growth = currentPeriodRevenue - previousPeriodRevenue;
    const growthPercentage =
      previousPeriodRevenue > 0
        ? Math.round((growth / previousPeriodRevenue) * 100)
        : null;

    return [
      {
        currentPeriodRevenue,
        previousPeriodRevenue,
        growth,
        growthPercentage,
      },
    ];
  }

  private getPeriods(filters: RevenueReportFilterDto): {
    currentStart: string | null;
    currentEnd: string | null;
    previousStart: string | null;
    previousEnd: string | null;
  } {
    const currentStart = filters.startDate ?? null;
    const currentEnd = filters.endDate ?? null;
    let previousStart: string | null = null;
    let previousEnd: string | null = null;

    if (currentStart && currentEnd) {
      const start = new Date(currentStart);
      const end = new Date(currentEnd);
      const diffMs = end.getTime() - start.getTime();
      previousStart = new Date(start.getTime() - diffMs - 86400000)
        .toISOString()
        .slice(0, 10);
      previousEnd = new Date(start.getTime() - 86400000)
        .toISOString()
        .slice(0, 10);
    }

    return { currentStart, currentEnd, previousStart, previousEnd };
  }
}
