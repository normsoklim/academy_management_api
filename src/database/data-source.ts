import 'dotenv/config';
import 'reflect-metadata';
import { DataSource } from 'typeorm';

import { User } from '../modules/users/entities/user.entity.js';
import { RefreshToken } from '../modules/auth/entities/refresh-token.entity.js';
import { Trainer } from '../modules/trainers/entities/trainer.entity.js';
import { Student } from '../modules/students/entities/student.entity.js';
import { Role } from '../modules/roles/entities/role.entity.js';
import { UserRole } from '../modules/roles/entities/user-role.entity.js';
import { Permission } from '../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../modules/permissions/entities/role-permission.entity.js';
import { AuditLog } from '../modules/audit-logs/entities/audit-log.entity.js';
import { Course } from '../modules/courses/entities/course.entity.js';
import { CourseCategory } from '../modules/courses/entities/course-category.entity.js';
import { Batch } from '../modules/batches/entities/batch.entity.js';
import { BatchTrainer } from '../modules/batches/entities/batch-trainer.entity.js';
import { BatchSchedule } from '../modules/batches/entities/batch-schedule.entity.js';
import { BatchStatusHistory } from '../modules/batches/entities/batch-status-history.entity.js';
import { Enrollment } from '../modules/enrollments/entities/enrollment.entity.js';
import { EnrollmentStatusHistory } from '../modules/enrollments/entities/enrollment-status-history.entity.js';
import { Payment } from '../modules/payments/entities/payment.entity.js';
import { PaymentStatusHistory } from '../modules/payments/entities/payment-status-history.entity.js';
import { PaymentRefund } from '../modules/payments/entities/payment-refund.entity.js';
import { PaymentRefundStatusHistory } from '../modules/payments/entities/payment-refund-status-history.entity.js';
import { Invoice } from '../modules/invoices/entities/invoice.entity.js';
import { InvoiceItem } from '../modules/invoices/entities/invoice-item.entity.js';
import { InvoiceStatusHistory } from '../modules/invoices/entities/invoice-status-history.entity.js';
import { PaymentReceipt } from '../modules/receipts/entities/payment-receipt.entity.js';
import { MembershipPlan } from '../modules/memberships/entities/membership-plan.entity.js';
import { MembershipBenefit } from '../modules/memberships/entities/membership-benefit.entity.js';
import { MembershipPlanBenefit } from '../modules/memberships/entities/membership-plan-benefit.entity.js';
import { StudentMembership } from '../modules/memberships/entities/student-membership.entity.js';
import { MembershipStatusHistory } from '../modules/memberships/entities/membership-status-history.entity.js';
import { SubscriptionPlan } from '../modules/subscriptions/entities/subscription-plan.entity.js';
import { SubscriptionPlanFeature } from '../modules/subscriptions/entities/subscription-plan-feature.entity.js';
import { Subscription } from '../modules/subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../modules/subscriptions/entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatusHistory } from '../modules/subscriptions/entities/subscription-status-history.entity.js';
import { Promotion } from '../modules/promotions/entities/promotion.entity.js';
import { PromotionGroupTier } from '../modules/promotions/entities/promotion-group-tier.entity.js';
import { PromotionUsage } from '../modules/promotions/entities/promotion-usage.entity.js';
import { PromotionCourse } from '../modules/promotions/entities/promotion-course.entity.js';
import { PromotionCategory } from '../modules/promotions/entities/promotion-category.entity.js';
import { PromotionBatch } from '../modules/promotions/entities/promotion-batch.entity.js';
import { EnrollmentDiscountSnapshot } from '../modules/promotions/entities/enrollment-discount-snapshot.entity.js';
import { Certificate } from '../modules/certificates/entities/certificate.entity.js';
import { CertificateStatusHistory } from '../modules/certificates/entities/certificate-status-history.entity.js';
import { CertificateTemplate } from '../modules/certificates/entities/certificate-template.entity.js';
import { LearningModule } from '../modules/lms/entities/learning-module.entity.js';
import { Lesson } from '../modules/lms/entities/lesson.entity.js';
import { LearningMaterial } from '../modules/lms/entities/learning-material.entity.js';
import { BatchLearningSetting } from '../modules/lms/entities/batch-learning-setting.entity.js';
import { BatchLessonAvailability } from '../modules/lms/entities/batch-lesson-availability.entity.js';
import { StudentLmsAccess } from '../modules/lms/entities/student-lms-access.entity.js';
import { LessonProgress } from '../modules/lms/entities/lesson-progress.entity.js';
import { Assignment } from '../modules/lms/entities/assignment.entity.js';
import { BatchAssignmentSetting } from '../modules/lms/entities/batch-assignment-setting.entity.js';
import { AssignmentSubmission } from '../modules/lms/entities/assignment-submission.entity.js';
import { AssignmentSubmissionFile } from '../modules/lms/entities/assignment-submission-file.entity.js';
import { AssignmentAttachment } from '../modules/lms/entities/assignment-attachment.entity.js';
import { Quiz } from '../modules/lms/entities/quiz.entity.js';
import { BatchQuizSetting } from '../modules/lms/entities/batch-quiz-setting.entity.js';
import { QuizQuestion } from '../modules/lms/entities/quiz-question.entity.js';
import { QuizQuestionOption } from '../modules/lms/entities/quiz-question-option.entity.js';
import { QuizAttempt } from '../modules/lms/entities/quiz-attempt.entity.js';
import { QuizAnswer } from '../modules/lms/entities/quiz-answer.entity.js';
import { QuizQuestionMap } from '../modules/lms/quizzes/entities/quiz-question-map.entity.js';
import { QuizAttemptQuestion } from '../modules/lms/quizzes/entities/quiz-attempt-question.entity.js';
import { QuizAttemptSelectedOption } from '../modules/lms/quizzes/entities/quiz-attempt-selected-option.entity.js';
import { QuizAnswerGradeHistory } from '../modules/lms/quizzes/entities/quiz-answer-grade-history.entity.js';
import { EventCategory } from '../modules/events/entities/event-category.entity.js';
import { Event } from '../modules/events/entities/event.entity.js';
import { EventSchedule } from '../modules/events/entities/event-schedule.entity.js';
import { EventRegistration } from '../modules/events/entities/event-registration.entity.js';
import { EventRegistrationStatusHistory } from '../modules/events/entities/event-registration-status-history.entity.js';
import { EventInvitation } from '../modules/events/entities/event-invitation.entity.js';
import { EventAnnouncement } from '../modules/events/entities/event-announcement.entity.js';
import { AttendanceSession } from '../modules/attendance/entities/attendance-session.entity.js';
import { AttendanceRecord } from '../modules/attendance/entities/attendance-record.entity.js';
import { AttendanceStatusHistory } from '../modules/attendance/entities/attendance-status-history.entity.js';
import { AttendanceExcuse } from '../modules/attendance/entities/attendance-excuse.entity.js';
import { Notification } from '../modules/notifications/entities/notification.entity.js';
import { NotificationDelivery } from '../modules/notifications/entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from '../modules/notifications/entities/notification-delivery-attempt.entity.js';
import { NotificationTemplate } from '../modules/notifications/entities/notification-template.entity.js';
import { NotificationPreference } from '../modules/notifications/entities/notification-preference.entity.js';
import { NotificationOutbox } from '../modules/notifications/entities/notification-outbox.entity.js';
import { NotificationSchedule } from '../modules/notifications/schedules/entities/notification-schedule.entity.js';
import { NotificationAutomationRule } from '../modules/notifications/automation/entities/notification-automation-rule.entity.js';
import { SystemSetting } from '../modules/settings/entities/system-setting.entity.js';
import { SystemSettingHistory } from '../modules/settings/entities/system-setting-history.entity.js';

export default new DataSource({
  type: 'postgres',

  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT ?? 5432),
  username: process.env.DATABASE_USERNAME,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,

  ssl:
    process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: true }
      : false,

  // Explicit entity list instead of a directory glob. The glob is loaded by
  // TypeORM's directory scanner, which imports the entity files eagerly and
  // trips over the circular Course <-> CourseCategory import under ts-node ESM
  // ("Cannot access 'CourseCategory' before initialization"). Explicit imports
  // let the circular lazy relations resolve before metadata is built.
  entities: [
    User,
    RefreshToken,
    Trainer,
    Student,
    Role,
    UserRole,
    Permission,
    RolePermission,
    AuditLog,
    Course,
    CourseCategory,
    Batch,
    BatchTrainer,
    BatchSchedule,
    BatchStatusHistory,
    Enrollment,
    EnrollmentStatusHistory,
    Payment,
    PaymentStatusHistory,
    PaymentRefund,
    PaymentRefundStatusHistory,
    Invoice,
    InvoiceItem,
    InvoiceStatusHistory,
    PaymentReceipt,
    MembershipPlan,
    MembershipBenefit,
    MembershipPlanBenefit,
    StudentMembership,
    MembershipStatusHistory,
    SubscriptionPlan,
    SubscriptionPlanFeature,
    Subscription,
    SubscriptionBillingCycle,
    SubscriptionStatusHistory,
    Promotion,
    PromotionGroupTier,
    PromotionUsage,
    PromotionCourse,
    PromotionCategory,
    PromotionBatch,
    EnrollmentDiscountSnapshot,
    Certificate,
    CertificateStatusHistory,
    CertificateTemplate,
    LearningModule,
    Lesson,
    LearningMaterial,
    BatchLearningSetting,
    BatchLessonAvailability,
    StudentLmsAccess,
    LessonProgress,
    Assignment,
    BatchAssignmentSetting,
    AssignmentSubmission,
    AssignmentSubmissionFile,
    AssignmentAttachment,
    Quiz,
    BatchQuizSetting,
    QuizQuestion,
    QuizQuestionOption,
    QuizAttempt,
    QuizAnswer,
    QuizQuestionMap,
    QuizAttemptQuestion,
    QuizAttemptSelectedOption,
    QuizAnswerGradeHistory,
    EventCategory,
    Event,
    EventSchedule,
    EventRegistration,
    EventRegistrationStatusHistory,
    EventInvitation,
    EventAnnouncement,
    AttendanceSession,
    AttendanceRecord,
    AttendanceStatusHistory,
    AttendanceExcuse,
    Notification,
    NotificationDelivery,
    NotificationDeliveryAttempt,
    NotificationTemplate,
    NotificationPreference,
    NotificationOutbox,
    NotificationSchedule,
    NotificationAutomationRule,
    SystemSetting,
    SystemSettingHistory,
  ],
  migrations: ['src/database/migrations/*{.ts,.js}'],

  synchronize: false,
  migrationsRun: false,
  logging: process.env.NODE_ENV === 'development',
});

