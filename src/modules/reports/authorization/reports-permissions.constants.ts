export const REPORTS_PERMISSIONS = {
  dashboardView: 'reports.dashboard.view',
  studentsView: 'reports.students.view',
  enrollmentsView: 'reports.enrollments.view',
  revenueView: 'reports.revenue.view',
  coursesView: 'reports.courses.view',
  membershipsView: 'reports.memberships.view',
  certificatesView: 'reports.certificates.view',
  lmsView: 'reports.lms.view',
  eventsView: 'reports.events.view',
  staffTrainersView: 'reports.staff_trainers.view',
  businessPerformanceView: 'reports.business_performance.view',
  exportsCreate: 'reports.exports.create',
  revenueExport: 'reports.revenue.export',
  studentsExport: 'reports.students.export',
  staffTrainersExport: 'reports.staff_trainers.export',
} as const;

export type ReportsPermission = (typeof REPORTS_PERMISSIONS)[keyof typeof REPORTS_PERMISSIONS];
