export interface MembershipOverview {
  totalMemberships: number;
  activeMemberships: number;
  expiredMemberships: number;
  pendingMemberships: number;
  cancelledMemberships: number;
  distinctMembers: number;
}

export interface MembershipTypeDistribution {
  membershipTypeId: string;
  membershipTypeName: string;
  totalMemberships: number;
  activeMemberships: number;
}

export interface MembershipTrend {
  period: string;
  totalMemberships: number;
}

export interface MembershipGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growthPercentage: number | null;
}

export interface MembershipRenewalReport {
  totalRenewals: number;
  eligibleMemberships: number;
  renewalRate: number | null;
}

export interface MembershipExpirationReport {
  expiredMemberships: number;
  upcomingExpirations: number;
  expirationTrends: MembershipTrend[];
}

export interface UpcomingMembershipExpiration {
  membershipId: string;
  memberId: string;
  membershipTypeName: string;
  expiresAt: Date;
  daysUntilExpiration: number;
}

export interface MembershipRevenueReport {
  currency: string;
  grossRevenue: number;
  refunds: number;
  netRevenue: number;
}
