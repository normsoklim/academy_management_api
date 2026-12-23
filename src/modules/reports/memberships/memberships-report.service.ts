import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { MembershipReportFilterDto } from './dto/membership-report-filter.dto.js';
import {
  MembershipOverview,
  MembershipTypeDistribution,
  MembershipTrend,
  MembershipGrowthReport,
  MembershipRenewalReport,
  MembershipExpirationReport,
  UpcomingMembershipExpiration,
  MembershipRevenueReport,
} from './interfaces/membership-report.interface.js';

const DATE_BOUND = `
  ($1::date IS NULL OR start_date >= $1::date)
  AND ($2::date IS NULL OR start_date < ($2::date + INTERVAL '1 day'))
`;

@Injectable()
export class MembershipsReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      expired: string;
      pending: string;
      cancelled: string;
      distinct_members: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE status = 'expired')::int AS expired,
        COUNT(*) FILTER (WHERE status = 'pending_payment')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
        COUNT(DISTINCT student_id)::int AS distinct_members
      FROM vw_report_membership_summary
      WHERE ${DATE_BOUND}
        AND ($3::uuid IS NULL OR plan_id = $3)
        AND ($4::uuid IS NULL OR student_id = $4)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    return {
      totalMemberships: Number(row?.total ?? 0),
      activeMemberships: Number(row?.active ?? 0),
      expiredMemberships: Number(row?.expired ?? 0),
      pendingMemberships: Number(row?.pending ?? 0),
      cancelledMemberships: Number(row?.cancelled ?? 0),
      distinctMembers: Number(row?.distinct_members ?? 0),
    };
  }

  async getTypeDistribution(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipTypeDistribution[]> {
    const rows = await this.dataSource.query<{
      id: string;
      name: string;
      total: string;
      active: string;
    }[]>(
      `
      SELECT
        sm.plan_id AS id,
        mp.name AS name,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE sm.status = 'active')::int AS active
      FROM student_memberships sm
      LEFT JOIN membership_plans mp
        ON mp.id = sm.plan_id AND mp.deleted_at IS NULL
      WHERE sm.deleted_at IS NULL
        AND ($1::date IS NULL OR sm.start_date >= $1::date)
        AND ($2::date IS NULL OR sm.start_date < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR sm.plan_id = $3)
        AND ($4::uuid IS NULL OR sm.student_id = $4)
      GROUP BY sm.plan_id, mp.name
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    return rows.map((row) => ({
      membershipTypeId: row.id,
      membershipTypeName: row.name ?? 'Unknown',
      totalMemberships: Number(row.total ?? 0),
      activeMemberships: Number(row.active ?? 0),
    }));
  }

  async getTrends(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipTrend[]> {
    const format =
      filters.groupBy === 'DAY'
        ? "'YYYY-MM-DD'"
        : filters.groupBy === 'WEEK'
          ? "'IYYY-IW'"
          : "'YYYY-MM'";

    const rows = await this.dataSource.query<{ period: string; total: string }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', start_date), ${format}) AS period,
        COUNT(*)::int AS total
      FROM student_memberships
      WHERE deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR plan_id = $3)
        AND ($4::uuid IS NULL OR student_id = $4)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      totalMemberships: Number(row.total ?? 0),
    }));
  }

  async getStatusDistribution(
    filters: MembershipReportFilterDto,
  ): Promise<{ status: string; totalMemberships: number }[]> {
    const rows = await this.dataSource.query<{ status: string; total: string }[]>(
      `
      SELECT
        status,
        COUNT(*)::int AS total
      FROM vw_report_membership_summary
      WHERE ${DATE_BOUND}
        AND ($3::uuid IS NULL OR plan_id = $3)
        AND ($4::uuid IS NULL OR student_id = $4)
      GROUP BY status
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    return rows.map((row) => ({
      status: row.status,
      totalMemberships: Number(row.total ?? 0),
    }));
  }

  async getGrowth(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipGrowthReport> {
    const periods = this.getPeriods(filters);
    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM student_memberships
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR start_date >= $1::date)
        AND ($2::date IS NULL OR start_date < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR plan_id = $3)
        AND ($4::uuid IS NULL OR student_id = $4)
    `,
      [
        periods.currentStart,
        periods.currentEnd,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM student_memberships
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR start_date >= $1::date)
        AND ($2::date IS NULL OR start_date < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR plan_id = $3)
        AND ($4::uuid IS NULL OR student_id = $4)
    `,
      [
        periods.previousStart,
        periods.previousEnd,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    const currentPeriod = Number(currentRow?.total ?? 0);
    const previousPeriod = Number(previousRow?.total ?? 0);
    const growth = currentPeriod - previousPeriod;
    const growthPercentage =
      previousPeriod > 0 ? Math.round((growth / previousPeriod) * 100) : null;

    return {
      currentPeriod,
      previousPeriod,
      growthPercentage,
    };
  }

  async getRenewals(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipRenewalReport> {
    const [row] = await this.dataSource.query<{
      renewals: string;
      eligible: string;
    }[]>(
      `
      SELECT
        COUNT(*) FILTER (
          WHERE sm.status = 'active'
            AND EXISTS (
              SELECT 1 FROM student_memberships sm2
              WHERE sm2.deleted_at IS NULL
                AND sm2.student_id = sm.student_id
                AND sm2.id <> sm.id
                AND sm2.status = 'expired'
            )
        )::int AS renewals,
        COUNT(*) FILTER (
          WHERE sm.status = 'active'
            AND sm.end_date IS NOT NULL
            AND sm.end_date < now()
        )::int AS eligible
      FROM student_memberships sm
      WHERE sm.deleted_at IS NULL
        AND ${DATE_BOUND.replace('start_date', 'sm.start_date')}
        AND ($3::uuid IS NULL OR sm.plan_id = $3)
        AND ($4::uuid IS NULL OR sm.student_id = $4)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.membershipTypeId ?? null,
        filters.memberId ?? null,
      ],
    );

    const totalRenewals = Number(row?.renewals ?? 0);
    const eligibleMemberships = Number(row?.eligible ?? 0);
    const renewalRate =
      eligibleMemberships > 0
        ? Math.round((totalRenewals / eligibleMemberships) * 100)
        : null;

    return {
      totalRenewals,
      eligibleMemberships,
      renewalRate,
    };
  }

  async getExpirations(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipExpirationReport> {
    const [expiredRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM student_memberships
      WHERE deleted_at IS NULL
        AND status = 'expired'
        AND ($1::date IS NULL OR end_date >= $1::date)
        AND ($2::date IS NULL OR end_date < ($2::date + INTERVAL '1 day'))
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    const trends = await this.getTrends({
      startDate: filters.startDate,
      endDate: filters.endDate,
      membershipTypeId: filters.membershipTypeId,
      memberId: filters.memberId,
      groupBy: filters.groupBy ?? 'MONTH',
      limit: filters.limit,
    });

    return {
      expiredMemberships: Number(expiredRow?.total ?? 0),
      upcomingExpirations: 0,
      expirationTrends: trends,
    };
  }

  async getUpcomingExpirations(
    filters: MembershipReportFilterDto,
  ): Promise<UpcomingMembershipExpiration[]> {
    const days = filters.limit ?? 30;
    const rows = await this.dataSource.query<{
      id: string;
      student_id: string;
      plan_name: string;
      end_date: Date;
      days_until: string;
    }[]>(
      `
      SELECT
        sm.id AS id,
        sm.student_id AS student_id,
        sm.plan_name AS plan_name,
        sm.end_date AS end_date,
        (sm.end_date - CURRENT_DATE) AS days_until
      FROM student_memberships sm
      LEFT JOIN membership_plans mp
        ON mp.id = sm.plan_id AND mp.deleted_at IS NULL
      WHERE sm.deleted_at IS NULL
        AND sm.status = 'active'
        AND sm.end_date IS NOT NULL
        AND sm.end_date > CURRENT_DATE
        AND sm.end_date <= CURRENT_DATE + INTERVAL '${days} days'
        AND ($1::uuid IS NULL OR sm.plan_id = $1)
        AND ($2::uuid IS NULL OR sm.student_id = $2)
      ORDER BY sm.end_date ASC
    `,
      [filters.membershipTypeId ?? null, filters.memberId ?? null],
    );

    return rows.map((row) => ({
      membershipId: row.id,
      memberId: row.student_id,
      membershipTypeName: row.plan_name,
      expiresAt: row.end_date,
      daysUntilExpiration: Number(row.days_until ?? 0),
    }));
  }

  async getRevenue(
    filters: MembershipReportFilterDto,
  ): Promise<MembershipRevenueReport[]> {
    const rows = await this.dataSource.query<{
      currency: string;
      gross: string;
      refunds: string;
      net: string;
    }[]>(
      `
      SELECT
        p.currency AS currency,
        COALESCE(SUM(p.amount), 0)::numeric AS gross,
        COALESCE(SUM(r.amount), 0)::numeric AS refunds,
        (COALESCE(SUM(p.amount), 0) - COALESCE(SUM(r.amount), 0))::numeric AS net
      FROM payments p
      JOIN invoices i ON i.id = p.invoice_id AND i.deleted_at IS NULL
      LEFT JOIN payment_refunds r
        ON r.payment_id = p.id AND r.status = 'succeeded' AND r.processed_at IS NOT NULL
      WHERE p.deleted_at IS NULL
        AND p.status = 'succeeded'
        AND i.student_membership_id IS NOT NULL
        AND ($1::date IS NULL OR p.paid_at >= $1::date)
        AND ($2::date IS NULL OR p.paid_at < ($2::date + INTERVAL '1 day'))
      GROUP BY p.currency
      ORDER BY p.currency
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      currency: row.currency,
      grossRevenue: Number(row.gross ?? 0),
      refunds: Number(row.refunds ?? 0),
      netRevenue: Number(row.net ?? 0),
    }));
  }

  private getPeriods(filters: MembershipReportFilterDto): {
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
