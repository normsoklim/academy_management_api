export interface EventOverview {
  totalEvents: number;
  draftEvents: number;
  publishedEvents: number;
  completedEvents: number;
  cancelledEvents: number;
}

export interface EventTrend {
  period: string;
  totalEvents: number;
}

export interface EventRegistrationOverview {
  totalRegistrations: number;
  approvedRegistrations: number;
  pendingRegistrations: number;
  rejectedRegistrations: number;
  cancelledRegistrations: number;
  waitlistedRegistrations: number;
}

export interface EventRegistrationTrend {
  period: string;
  totalRegistrations: number;
  approvedRegistrations: number;
}

export interface EventCategoryDistribution {
  categoryId: string;
  categoryName: string;
  totalEvents: number;
  totalRegistrations: number;
}

export interface EventTypeDistribution {
  eventType: string;
  totalEvents: number;
}

export interface PopularEvent {
  eventId: string;
  eventTitle: string;
  categoryName: string;
  totalRegistrations: number;
  approvedRegistrations: number;
}

export interface EventCapacityUtilization {
  eventId: string;
  eventTitle: string;
  capacity: number | null;
  approvedRegistrations: number;
  utilizationPercentage: number | null;
}

export interface EventParticipantDistribution {
  participantType: string;
  totalRegistrations: number;
  approvedRegistrations: number;
}

export interface EventPerformance {
  totalEvents: number;
  totalRegistrations: number;
  averageRegistrationsPerEvent: number;
  approvalRate: number | null;
}

export interface EventGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growthPercentage: number | null;
}
