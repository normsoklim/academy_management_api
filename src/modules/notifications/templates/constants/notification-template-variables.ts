export const NOTIFICATION_TEMPLATE_VARIABLES: Record<string, string[]> = {
  PAYMENT_SUCCESS: [
    'studentName',
    'amount',
    'currency',
    'invoiceNumber',
    'academyName',
  ],

  PAYMENT_FAILED: [
    'studentName',
    'amount',
    'currency',
    'invoiceNumber',
    'academyName',
  ],

  PASSWORD_RESET: ['userName', 'resetLink', 'academyName'],

  EMAIL_VERIFICATION: ['userName', 'verificationLink', 'academyName'],

  ENROLLMENT_APPROVED: [
    'studentName',
    'courseName',
    'batchName',
    'academyName',
  ],

  ENROLLMENT_REJECTED: [
    'studentName',
    'courseName',
    'reason',
    'academyName',
  ],

  MEMBERSHIP_CREATED: [
    'studentName',
    'membershipName',
    'startDate',
    'endDate',
    'academyName',
  ],

  MEMBERSHIP_EXPIRING: [
    'studentName',
    'membershipName',
    'endDate',
    'academyName',
  ],

  CERTIFICATE_ISSUED: [
    'studentName',
    'certificateName',
    'certificateNumber',
    'academyName',
  ],

  LMS_NEW_LESSON: [
    'studentName',
    'lessonTitle',
    'courseName',
    'academyName',
  ],

  LMS_LESSON_REMINDER: [
    'studentName',
    'lessonTitle',
    'dueDate',
    'academyName',
  ],

  EVENT_PUBLISHED: [
    'studentName',
    'eventName',
    'eventDate',
    'eventLocation',
    'academyName',
  ],

  EVENT_REGISTRATION_APPROVED: [
    'studentName',
    'eventName',
    'eventDate',
    'academyName',
  ],

  ACCOUNT_CREATED: ['userName', 'academyName'],

  SYSTEM_ANNOUNCEMENT: [
    'userName',
    'announcementTitle',
    'announcementMessage',
    'academyName',
  ],
};
