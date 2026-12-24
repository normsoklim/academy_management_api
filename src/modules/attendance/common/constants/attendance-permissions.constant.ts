export const AttendancePermissions = {
  SESSION_CREATE: 'attendance.sessions.create',
  SESSION_VIEW: 'attendance.sessions.view',
  SESSION_UPDATE: 'attendance.sessions.update',
  SESSION_CANCEL: 'attendance.sessions.cancel',
  SESSION_LOCK: 'attendance.sessions.lock',

  RECORD_VIEW: 'attendance.records.view',
  RECORD_MARK: 'attendance.records.mark',
  RECORD_SUBMIT: 'attendance.records.submit',
  RECORD_CORRECT: 'attendance.records.correct',

  EXCUSE_CREATE: 'attendance.excuses.create',
  EXCUSE_VIEW_OWN: 'attendance.excuses.view_own',
  EXCUSE_VIEW: 'attendance.excuses.view',
  EXCUSE_REVIEW: 'attendance.excuses.review',

  REPORT_VIEW: 'attendance.reports.view',
  REPORT_VIEW_OWN: 'attendance.reports.view_own',
  REPORT_EXPORT: 'attendance.reports.export',
} as const;
