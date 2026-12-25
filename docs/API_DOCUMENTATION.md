# A&A Academy Management System — API Documentation

**Version:** 1.0  
**Base URL:** `http://localhost:4000/api/v1` (configurable via `API_PREFIX` and `PORT` env vars)  
**Swagger UI:** `http://localhost:4000/api/v1/docs`  
**Protocol:** HTTPS in production, HTTP in development  
**Content-Type:** `application/json` (except file uploads and PDF downloads)  
**Date format:** ISO 8601 (e.g. `2026-12-24T01:52:00.000Z`)  
**Numeric precision:** Monetary values are PostgreSQL `NUMERIC` and are transmitted as **strings** to preserve decimal precision.

---

## 1. System Overview

The A&A Academy Management System (A&A-AMS) is a NestJS-based backend platform for managing an educational academy. It handles the full student lifecycle: user accounts, authentication, roles/permissions, students, trainers, courses, batches, enrollments, payments, invoices, receipts, memberships, subscriptions, promotions, certificates, LMS (learning management), events, attendance, audit logging, and reporting.

### Architecture

- **Framework:** NestJS (ESM, TypeScript)
- **Database:** PostgreSQL via TypeORM
- **Cache/Queue:** Redis + BullMQ
- **Authentication:** JWT access tokens + refresh tokens (hashed, rotated on use)
- **Authorization:** Role-based access control (RBAC) with fine-grained permissions (`module.action` codes)
- **API Style:** REST with Swagger/OpenAPI annotations
- **Global prefix:** `api/v1` (set in `src/main.ts`)
- **Validation:** `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`
- **Response format:** Wrapped by `ResponseInterceptor` (success envelope)
- **Error handling:** `HttpExceptionFilter` for consistent error responses

### Modules (23 total)

| Module | Responsibility |
|--------|---------------|
| `users` | Core user accounts (authentication identity) |
| `auth` | Registration, login, email verification, password reset, OAuth (Google, Microsoft), token refresh |
| `roles` | Role management and user-role assignment |
| `permissions` | Atomic permission codes (`module.action`) and role-permission mapping |
| `audit-logs` | Immutable audit trail of create/update/delete actions |
| `students` | Student profiles linked to users |
| `trainers` | Trainer profiles linked to users |
| `courses` | Course catalog (course categories, courses) |
| `batches` | Batch (class group) management, schedules, trainer assignments |
| `enrollments` | Student enrollment in batches, status transitions |
| `payments` | Payment transactions, verification, rejection |
| `refunds` | Refund requests, approval, processing, completion |
| `invoices` | Invoice generation, PDF download, voiding |
| `receipts` | Receipt generation and PDF download |
| `memberships` | Student membership purchases, cancellation, renewal |
| `subscriptions` | Recurring subscription plans, billing cycles, pause/resume |
| `promotions` | Discount promotions, usage tracking, preview |
| `certificates` | Certificate templates, issuance requests, verification |
| `public` | Public course catalog, guest enrollment, guest verification |
| `lms` | Learning modules, lessons, materials, videos, progress tracking |
| `notifications` | Notification preferences |
| `events` | Event management, registrations, invitations, schedules, announcements |
| `attendance` | Attendance sessions, marking, excuses, reports |
| `reports` | Read-only reporting and KPI dashboards |

---

## 2. Authentication & Authorization

### 2.1 Authentication Schemes

| Scheme | Header | Description |
|--------|--------|-------------|
| **Bearer JWT** | `Authorization: Bearer <access_token>` | Required on most endpoints. Access tokens are short-lived. |
| **Public** | None | Endpoints marked `@Public()` are accessible without authentication (e.g. public course catalog, guest enrollment). |

### 2.2 Token Lifecycle

1. **Register** → account created, email unverified, verification code sent
2. **Verify email** → returns access + refresh token pair
3. **Login** → returns access + refresh token pair
4. **Refresh** → exchange refresh token for a new access + refresh token pair (rotation)
5. **Logout** → revoke refresh token
6. **Forgot/Reset password** → OTP-based reset flow

### 2.3 Authorization (RBAC)

Permissions use the `module.action` format (e.g. `students.create`, `payments.verify`). Users inherit permissions through their assigned roles. Guards used:

- `JwtAuthGuard` — validates JWT access token
- `PermissionsGuard` — checks `@RequirePermissions('code')` decorator
- `RateLimitGuard` — enforces rate limits via `@RateLimit({ points, duration })`

### 2.4 Rate Limiting

Rate limits are applied per-endpoint via the `@RateLimit()` decorator. Public endpoints have stricter limits.

| Endpoint | Limit | Window |
|----------|-------|--------|
| `GET /public/courses` | 60 | 60s |
| `POST /public/enrollments/guest` | 5 | 300s |
| `POST /public/guest-enrollments/verify/request` | 5 | 300s |
| `POST /public/guest-enrollments/verify/confirm` | 10 | 300s |
| `GET /public/guest-enrollments/me` | 30 | 60s |
| `POST /public/guest-enrollments/payment` | 5 | 300s |

---

## 3. Entity Reference

Each entity below lists its attributes with TypeScript type, database column type, nullability, constraints, and relationships.

### 3.1 Core Identity

#### User (`users`)

**File:** [`src/modules/users/entities/user.entity.ts`](src/modules/users/entities/user.entity.ts:21)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `firstName` | `string` (varchar 150) | No | — | User's first name |
| `lastName` | `string` (varchar 150) | No | — | User's last name |
| `email` | `string` (varchar 255) | No | unique | Email address (unique index) |
| `passwordHash` | `string` (varchar 255) | Yes | — | bcrypt hash, `select: false` |
| `phone` | `string` (varchar 30) | Yes | — | Phone number |
| `status` | `UserStatus` enum | No | `ACTIVE` | `ACTIVE` \| `INACTIVE` \| `SUSPENDED` |
| `isEmailVerified` | `boolean` | No | `false` | Email verification flag |
| `mustChangePassword` | `boolean` | No | `false` | Force password change on next login |
| `lastLoginAt` | `timestamptz` | Yes | — | Last successful login timestamp |
| `emailVerificationCodeHash` | `string` (varchar 255) | Yes | `select: false` | Hashed verification code |
| `emailVerificationExpiresAt` | `timestamptz` | Yes | — | Verification code expiry |
| `emailVerificationAttempts` | `int` | No | `0` | Verification attempt counter |
| `emailVerificationSentAt` | `timestamptz` | Yes | — | Last verification email sent |
| `passwordResetCodeHash` | `string` (varchar 255) | Yes | `select: false` | Hashed reset code |
| `passwordResetExpiresAt` | `timestamptz` | Yes | — | Reset code expiry |
| `passwordResetAttempts` | `int` | No | `0` | Reset attempt counter |
| `passwordResetSentAt` | `timestamptz` | Yes | — | Last reset email sent |
| `googleId` | `string` (varchar 255) | Yes | `select: false` | Google OAuth subject ID (unique index) |
| `microsoftId` | `string` (varchar 255) | Yes | `select: false` | Microsoft OAuth subject ID (unique index) |
| `createdAt` | `timestamptz` | No | auto | Creation timestamp |
| `updatedAt` | `timestamptz` | No | auto | Last update timestamp |
| `deletedAt` | `timestamptz` | Yes | — | Soft-delete timestamp |

**Relationships:**
- `userRoles` → `UserRole[]` (one-to-many)

**Indexes:** `UQ_users_email` (unique), `UQ_users_google_id` (unique), `UQ_users_microsoft_id` (unique)

---

#### RefreshToken (`refresh_tokens`)

**File:** [`src/modules/auth/entities/refresh-token.entity.ts`](src/modules/auth/entities/refresh-token.entity.ts:21)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `userId` | `string` (UUID) | No | FK → `users.id` |
| `tokenHash` | `string` (varchar 255) | No | SHA-256 hash of the refresh token (`select: false`) |
| `expiresAt` | `timestamptz` | No | Token expiry |
| `revokedAt` | `timestamptz` | Yes | Revocation timestamp |
| `replacedByTokenId` | `string` (UUID) | Yes | FK → next token in rotation chain |
| `userAgent` | `string` (varchar 500) | Yes | Client user agent |
| `ipAddress` | `string` (varchar 100) | Yes | Client IP address |
| `createdAt` | `timestamptz` | No | Creation timestamp |

**Relationships:**
- `user` → `User` (many-to-one)

**Indexes:** `UQ_refresh_tokens_token_hash` (unique), `IDX_refresh_tokens_user_id`

---

### 3.2 Access Control

#### Role (`roles`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `name` | `string` | No | Role display name |
| `code` | `string` | No | Unique role code |
| `description` | `string` | Yes | Role description |
| `isActive` | `boolean` | No | Whether role is active |
| `createdAt` / `updatedAt` | `timestamptz` | No | Timestamps |

**Relationships:**
- `userRoles` → `UserRole[]`
- `rolePermissions` → `RolePermission[]`

---

#### Permission (`permissions`)

**File:** [`src/modules/permissions/entities/permission.entity.ts`](src/modules/permissions/entities/permission.entity.ts:21)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `name` | `string` (varchar 150) | No | Permission display name |
| `code` | `string` (varchar 150) | No | Unique code used in `@RequirePermissions()` (e.g. `students.create`) |
| `module` | `string` (varchar 100) | No | Module namespace |
| `description` | `string` (text) | Yes | Human-readable description |
| `createdAt` / `updatedAt` | `timestamptz` | No | Timestamps |

**Relationships:**
- `rolePermissions` → `RolePermission[]`

**Indexes:** `UQ_permissions_code` (unique)

---

#### UserRole (`user_roles`)

Join entity linking users to roles. Attributes: `id`, `userId`, `roleId`, `createdAt`, `updatedAt`.

---

#### RolePermission (`role_permissions`)

Join entity linking roles to permissions. Attributes: `id`, `roleId`, `permissionId`, `createdAt`.

---

### 3.3 Audit

#### AuditLog (`audit_logs`)

**File:** [`src/modules/audit-logs/entities/audit-log.entity.ts`](src/modules/audit-logs/entities/audit-log.entity.ts:14)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `actorUserId` | `string` (UUID) | Yes | User who performed the action |
| `action` | `string` (varchar 100) | No | Action name (e.g. `CREATE_USER`) |
| `entityType` | `string` (varchar 100) | No | Type of entity affected |
| `entityId` | `string` (UUID) | Yes | ID of affected entity |
| `description` | `string` (text) | Yes | Human-readable description |
| `oldValues` | `jsonb` | Yes | Previous values snapshot |
| `newValues` | `jsonb` | Yes | New values snapshot |
| `metadata` | `jsonb` | Yes | Additional context |
| `ipAddress` | `string` (varchar 45) | Yes | Actor IP |
| `userAgent` | `string` (text) | Yes | Actor user agent |
| `requestId` | `string` (varchar 100) | Yes | Correlation request ID |
| `createdAt` | `timestamptz` | No | Creation timestamp |

**Relationships:**
- `actor` → `User` (many-to-one, nullable)

**Indexes:** `IDX_audit_logs_actor_user_id`, `IDX_audit_logs_entity`, `IDX_audit_logs_action`, `IDX_audit_logs_created_at`

---

### 3.4 Students & Trainers

#### Student (`students`)

**File:** [`src/modules/students/entities/student.entity.ts`](src/modules/students/entities/student.entity.ts:28)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `studentCode` | `string` (varchar 30) | No | unique | Student code |
| `userId` | `string` (UUID) | Yes | unique | FK → `users.id` (zero-or-one link) |
| `firstName` | `string` (varchar 100) | No | — | First name |
| `lastName` | `string` (varchar 100) | No | — | Last name |
| `gender` | `StudentGender` enum | Yes | — | Gender |
| `dateOfBirth` | `date` | Yes | — | Date of birth |
| `email` | `string` (varchar 255) | Yes | — | Student email |
| `phone` | `string` (varchar 30) | Yes | — | Phone |
| `address` | `string` (text) | Yes | — | Address |
| `organization` | `string` (varchar 200) | Yes | — | Organization |
| `position` | `string` (varchar 200) | Yes | — | Job position |
| `registrationSource` | `StudentRegistrationSource` enum | No | `ADMIN` | Source of registration |
| `isGuest` | `boolean` | No | `false` | Guest registration flag |
| `guardianName` | `string` (varchar 200) | Yes | — | Guardian name |
| `guardianPhone` | `string` (varchar 30) | Yes | — | Guardian phone |
| `guardianRelationship` | `string` (varchar 50) | Yes | — | Guardian relationship |
| `status` | `StudentStatus` enum | No | `ACTIVE` | `ACTIVE` \| `INACTIVE` \| `SUSPENDED` |
| `notes` | `string` (text) | Yes | — | Notes |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `user` → `User` (one-to-one)

**Indexes:** `UQ_students_student_code` (unique), `UQ_students_user_id` (unique), `IDX_students_status`, `IDX_students_name`

---

#### Trainer (`trainers`)

Trainer profile entity (similar structure to Student). Attributes include: `id`, `trainerCode`, `userId`, `firstName`, `lastName`, `gender`, `dateOfBirth`, `email`, `phone`, `address`, `organization`, `position`, `specialization`, `bio`, `status`, `notes`, `createdBy`, `updatedBy`, timestamps.

---

### 3.5 Courses

#### CourseCategory (`courses`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `name` | `string` | No | Category name |
| `code` | `string` | No | Unique code |
| `description` | `string` | Yes | Description |
| `isActive` | `boolean` | No | Active flag |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | Timestamps |

---

#### Course (`courses`)

**File:** [`src/modules/courses/entities/course.entity.ts`](src/modules/courses/entities/course.entity.ts:29)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `courseCode` | `string` (varchar 30) | No | unique | Course code |
| `categoryId` | `string` (UUID) | No | FK → `course_categories.id` |
| `title` | `string` (varchar 200) | No | — | Course title |
| `slug` | `string` (varchar 220) | No | unique | URL slug |
| `shortDescription` | `string` (varchar 500) | Yes | — | Short description |
| `description` | `string` (text) | Yes | — | Full description |
| `learningObjectives` | `string[]` (jsonb) | Yes | — | Learning objectives array |
| `level` | `CourseLevel` enum | No | `BEGINNER` | `BEGINNER` \| `INTERMEDIATE` \| `ADVANCED` |
| `learningMode` | `LearningMode` enum | Yes | — | Delivery mode |
| `durationHours` | `smallint` | No | — | Duration in hours |
| `price` | `string` (numeric 12,2) | No | `0` | Standard price (string for precision) |
| `currency` | `string` (varchar 3) | No | `USD` | ISO currency code |
| `thumbnailUrl` | `string` (text) | Yes | — | Thumbnail image URL |
| `status` | `CourseStatus` enum | No | `DRAFT` | `DRAFT` \| `PUBLISHED` \| `ARCHIVED` |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `category` → `CourseCategory` (many-to-one)

**Indexes:** `UQ_courses_course_code` (unique), `UQ_courses_slug` (unique), `IDX_courses_category_id`, `IDX_courses_status`, `IDX_courses_level`

---

### 3.6 Batches

#### Batch (`batches`)

**File:** [`src/modules/batches/entities/batch.entity.ts`](src/modules/batches/entities/batch.entity.ts:29)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `batchCode` | `string` (varchar 40) | No | unique | Batch code |
| `courseId` | `string` (UUID) | No | FK → `courses.id` |
| `name` | `string` (varchar 150) | No | — | Batch name |
| `description` | `string` (text) | Yes | — | Description |
| `startDate` | `date` | No | — | Batch start date |
| `endDate` | `date` | No | — | Batch end date |
| `enrollmentStartDate` | `date` | No | — | Enrollment opens |
| `enrollmentEndDate` | `date` | No | — | Enrollment closes |
| `capacity` | `smallint` | No | — | Max students |
| `price` | `string` (numeric 12,2) | Yes | — | Batch-specific price override |
| `currency` | `string` (varchar 3) | No | `USD` | Currency |
| `status` | `BatchStatus` enum | No | `DRAFT` | `DRAFT` \| `ONGOING` \| `COMPLETED` \| `CANCELLED` |
| `isPubliclyAvailable` | `boolean` | No | `true` | Visible in public catalog |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `course` → `Course` (many-to-one)
- `creator` / `updater` → `User` (many-to-one)
- `trainers` → `BatchTrainer[]` (one-to-many)
- `schedules` → `BatchSchedule[]` (one-to-many)
- `statusHistory` → `BatchStatusHistory[]` (one-to-many)

**Indexes:** `UQ_batches_batch_code` (unique), `IDX_batches_course_id`, `IDX_batches_status`, `IDX_batches_start_date`

---

#### BatchSchedule (`batch_schedules`)

**File:** [`src/modules/batches/entities/batch-schedule.entity.ts`](src/modules/batches/entities/batch-schedule.entity.ts:25)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `batchId` | `string` (UUID) | No | FK → `batches.id` |
| `day` | `BatchScheduleDay` enum | No | Day of week |
| `startTime` | `time` | No | Session start time |
| `endTime` | `time` | No | Session end time |
| `roomName` | `string` (varchar 100) | Yes | Room name |
| `locationNote` | `string` (varchar 255) | Yes | Location notes |
| `isActive` | `boolean` | No | `true` | Active flag |
| `createdAt` | `timestamptz` | No | Creation timestamp |

**Relationships:**
- `batch` → `Batch` (many-to-one)

**Indexes:** `IDX_batch_schedules_batch_id`

---

#### BatchTrainer (`batch_trainers`)

Join entity linking batches to trainers. Attributes: `id`, `batchId`, `trainerId`, `assignedAt`, `assignedBy`, `createdAt`.

---

#### BatchStatusHistory (`batch_status_histories`)

Audit trail for batch status changes. Attributes: `id`, `batchId`, `fromStatus`, `toStatus`, `reason`, `changedBy`, `changedAt`.

---

### 3.7 Enrollments

#### Enrollment (`enrollments`)

**File:** [`src/modules/enrollments/entities/enrollment.entity.ts`](src/modules/enrollments/entities/enrollment.entity.ts:32)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `enrollmentNumber` | `string` (varchar 50) | No | unique | Enrollment number |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `batchId` | `string` (UUID) | No | FK → `batches.id` |
| `source` | `EnrollmentSource` enum | No | `ADMIN` | Enrollment source |
| `status` | `EnrollmentStatus` enum | No | `PENDING` | `PENDING` \| `CONFIRMED` \| `ACTIVE` \| `COMPLETED` \| `CANCELLED` \| `REFUNDED` |
| `basePrice` | `string` (numeric 12,2) | No | — | Snapshot of base price |
| `discountAmount` | `string` (numeric 12,2) | No | `0.00` | Discount applied |
| `finalPrice` | `string` (numeric 12,2) | No | — | Final price (base - discount) |
| `currency` | `string` (varchar 3) | No | — | Currency |
| `publicReference` | `string` (varchar 100) | Yes | — | Secure public lookup reference |
| `enrolledAt` | `timestamptz` | No | `CURRENT_TIMESTAMP` | Enrollment timestamp |
| `confirmedAt` | `timestamptz` | Yes | — | Confirmation timestamp |
| `cancelledAt` | `timestamptz` | Yes | — | Cancellation timestamp |
| `notes` | `string` (text) | Yes | — | Notes |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `student` → `Student` (many-to-one)
- `batch` → `Batch` (many-to-one)
- `creator` / `updater` → `User` (many-to-one)
- `statusHistory` → `EnrollmentStatusHistory[]` (one-to-many)

**Indexes:** `UQ_enrollments_enrollment_number` (unique), `IDX_enrollments_student_id`, `IDX_enrollments_batch_id`, `IDX_enrollments_status`

---

#### EnrollmentStatusHistory (`enrollment_status_histories`)

Audit trail for enrollment status changes. Attributes: `id`, `enrollmentId`, `fromStatus`, `toStatus`, `reason`, `changedBy`, `changedAt`.

---

### 3.8 Payments

#### Payment (`payments`)

**File:** [`src/modules/payments/entities/payment.entity.ts`](src/modules/payments/entities/payment.entity.ts:37)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `paymentNumber` | `string` (varchar 50) | No | unique | Payment number |
| `receiptNumber` | `string` (varchar 50) | Yes | — | Legacy receipt number (deprecated) |
| `enrollmentId` | `string` (UUID) | Yes | FK → `enrollments.id` |
| `studentId` | `string` (UUID) | Yes | FK → `students.id` |
| `invoiceId` | `string` (UUID) | Yes | FK → `invoices.id` |
| `amount` | `string` (numeric 12,2) | No | — | Payment amount |
| `currency` | `string` (varchar 3) | No | — | Currency |
| `method` | `PaymentMethod` enum | No | — | Payment method |
| `provider` | `PaymentProvider` enum | No | `MANUAL` | `aba_payway` \| `bakong` \| `manual` |
| `status` | `PaymentStatus` enum | No | `PENDING` | `PENDING` \| `PROCESSING` \| `SUCCEEDED` \| `FAILED` \| `REFUNDED` \| `CANCELLED` |
| `transactionReference` | `string` (varchar 150) | Yes | — | Provider transaction reference |
| `proofUrl` | `string` (text) | Yes | — | Payment proof image URL |
| `notes` | `string` (text) | Yes | — | Notes |
| `idempotencyKey` | `string` (varchar 100) | Yes | — | Idempotency key |
| `receivedAt` | `timestamptz` | Yes | — | Payment received timestamp |
| `verifiedAt` | `timestamptz` | Yes | — | Verification timestamp |
| `verifiedBy` | `string` (UUID) | Yes | FK → `users.id` |
| `createdBy` | `string` (UUID) | Yes | — | Audit user ID |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `enrollment` → `Enrollment` (many-to-one)
- `student` → `Student` (many-to-one)
- `invoice` → `Invoice` (many-to-one)
- `verifier` / `creator` → `User` (many-to-one)
- `statusHistory` → `PaymentStatusHistory[]` (one-to-many)
- `refunds` → `PaymentRefund[]` (one-to-many)

**Indexes:** `UQ_payments_payment_number` (unique), `UQ_payments_receipt_number` (unique), `IDX_payments_enrollment_id`, `IDX_payments_student_id`, `IDX_payments_invoice_id`, `IDX_payments_status`, `IDX_payments_created_at`

---

#### PaymentRefund (`payment_refunds`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `paymentId` | `string` (UUID) | No | FK → `payments.id` |
| `refundNumber` | `string` (varchar 50) | No | unique |
| `amount` | `string` (numeric 12,2) | No | Refund amount |
| `currency` | `string` (varchar 3) | No | Currency |
| `reason` | `string` (text) | Yes | Refund reason |
| `status` | `RefundStatus` enum | No | `PENDING` \| `APPROVED` \| `PROCESSING` \| `SUCCEEDED` \| `REJECTED` |
| `requestedBy` | `string` (UUID) | No | User who requested |
| `approvedBy` | `string` (UUID) | Yes | User who approved |
| `processedBy` | `string` (UUID) | Yes | User who processed |
| `completedAt` | `timestamptz` | Yes | Completion timestamp |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

**Relationships:**
- `payment` → `Payment` (many-to-one)

---

#### PaymentStatusHistory (`payment_status_histories`)

Audit trail for payment status changes. Attributes: `id`, `paymentId`, `fromStatus`, `toStatus`, `reason`, `changedBy`, `changedAt`.

---

### 3.9 Invoices & Receipts

#### Invoice (`invoices`)

**File:** [`src/modules/invoices/entities/invoice.entity.ts`](src/modules/invoices/entities/invoice.entity.ts:37)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `invoiceNumber` | `string` (varchar 50) | No | unique | Invoice number |
| `enrollmentId` | `string` (UUID) | Yes | FK → `enrollments.id` |
| `studentId` | `string` (UUID) | Yes | FK → `students.id` |
| `studentMembershipId` | `string` (UUID) | Yes | FK → `student_memberships.id` |
| `subscriptionId` | `string` (UUID) | Yes | FK → `subscriptions.id` |
| `billingPeriodStart` | `timestamptz` | Yes | — | Billing period start |
| `billingPeriodEnd` | `timestamptz` | Yes | — | Billing period end |
| `billingPurpose` | `string` (varchar 50) | No | `enrollment_fee` | Purpose of billing |
| `status` | `InvoiceStatus` enum | No | `DRAFT` | `DRAFT` \| `ISSUED` \| `PAID` \| `PARTIALLY_PAID` \| `VOID` \| `OVERDUE` |
| `billToName` | `string` (varchar 200) | No | — | Billed party name |
| `billToEmail` | `string` (varchar 255) | Yes | — | Billed party email |
| `billToPhone` | `string` (varchar 30) | Yes | — | Billed party phone |
| `invoiceDate` | `date` | No | — | Invoice date |
| `dueDate` | `date` | Yes | — | Due date |
| `currency` | `string` (varchar 3) | No | `USD` | Currency |
| `subtotal` | `string` (numeric 12,2) | No | `0` | Subtotal |
| `discountAmount` | `string` (numeric 12,2) | No | `0` | Discount |
| `taxAmount` | `string` (numeric 12,2) | No | `0` | Tax |
| `totalAmount` | `string` (numeric 12,2) | No | — | Total |
| `notes` | `string` (text) | Yes | — | Notes |
| `createdBy` | `string` (UUID) | Yes | — | Audit user ID |
| `issuedAt` | `timestamptz` | Yes | — | Issue timestamp |
| `voidedAt` / `voidedBy` / `voidReason` | — | Yes | — | Void audit fields |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `enrollment` → `Enrollment` (many-to-one)
- `student` → `Student` (many-to-one)
- `studentMembership` → `StudentMembership` (many-to-one)
- `subscription` → `Subscription` (many-to-one)
- `creator` → `User` (many-to-one)
- `items` → `InvoiceItem[]` (one-to-many)
- `statusHistory` → `InvoiceStatusHistory[]` (one-to-many)

**Check constraint:** `CHK_invoice_billing_subject` — exactly one of enrollment_id, student_membership_id, subscription_id must be set.

**Indexes:** `UQ_invoices_invoice_number` (unique), plus partial unique indexes per subject type.

---

#### InvoiceItem (`invoice_items`)

Line items on an invoice. Attributes: `id`, `invoiceId`, `description`, `quantity`, `unitPrice`, `amount`, `createdAt`.

---

#### InvoiceStatusHistory (`invoice_status_histories`)

Audit trail for invoice status changes.

---

#### Receipt (`receipts`)

Receipt entity linked to payments. Attributes: `id`, `receiptNumber`, `paymentId`, `studentId`, `amount`, `currency`, `issuedAt`, `pdfUrl`, `createdAt`.

---

### 3.10 Memberships & Subscriptions

#### StudentMembership (`student_memberships`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `membershipPlanId` | `string` (UUID) | No | FK → plan |
| `status` | enum | No | `PENDING` \| `ACTIVE` \| `EXPIRED` \| `CANCELLED` |
| `startDate` | `date` | No | — |
| `endDate` | `date` | No | — |
| `price` | `string` (numeric 12,2) | No | — |
| `currency` | `string` (varchar 3) | No | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### Subscription (`subscriptions`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `planId` | `string` (UUID) | No | FK → plan |
| `status` | enum | No | `PENDING` \| `ACTIVE` \| `PAUSED` \| `CANCELLED` \| `EXPIRED` |
| `currentPeriodStart` | `timestamptz` | No | — |
| `currentPeriodEnd` | `timestamptz` | No | — |
| `cancelAtPeriodEnd` | `boolean` | No | `false` |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

### 3.11 Promotions

#### Promotion (`promotions`)

**File:** [`src/modules/promotions/entities/promotion.entity.ts`](src/modules/promotions/entities/promotion.entity.ts:48)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `name` | `string` (varchar 150) | No | — | Promotion name |
| `code` | `string` (varchar 50) | Yes | unique | Promo code |
| `description` | `string` (text) | Yes | — | Description |
| `type` | `PromotionType` enum | No | — | `PERCENTAGE` \| `FIXED` \| `BOGO` \| `GROUP` \| `EARLY_BIRD` |
| `discountType` | `DiscountType` enum | No | — | `PERCENTAGE` \| `FIXED` |
| `discountValue` | `string` (numeric 12,2) | Yes | — | Discount value |
| `currency` | `string` (varchar 3) | No | `USD` | Currency |
| `startAt` | `timestamptz` | No | — | Validity start |
| `endAt` | `timestamptz` | No | — | Validity end |
| `minQuantity` | `int` | Yes | — | Minimum quantity |
| `minOrderAmount` | `string` (numeric 12,2) | Yes | — | Minimum order amount |
| `maxDiscountAmount` | `string` (numeric 12,2) | Yes | — | Maximum discount cap |
| `usageLimit` | `int` | Yes | — | Total usage limit |
| `usageLimitPerUser` | `int` | Yes | — | Per-user limit |
| `buyQuantity` | `int` | Yes | — | BOGO: buy quantity |
| `freeQuantity` | `int` | Yes | — | BOGO: free quantity |
| `priority` | `int` | No | `0` | Promotion priority |
| `status` | `PromotionStatus` enum | No | `DRAFT` | `DRAFT` \| `ACTIVE` \| `DISABLED` |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `courses` → `PromotionCourse[]`
- `categories` → `PromotionCategory[]`
- `batches` → `PromotionBatch[]`
- `groupTiers` → `PromotionGroupTier[]`
- `usages` → `PromotionUsage[]`
- `snapshots` → `EnrollmentDiscountSnapshot[]`

**Check constraints:** `CHK_promotions_discount_value`, `CHK_promotions_validity`, `CHK_promotions_usage_limits`, `CHK_promotions_bogo_quantities`

**Indexes:** `UQ_promotions_code` (unique), `IDX_promotions_status`, `IDX_promotions_validity`

---

#### PromotionUsage (`promotion_usages`)

Redemption history. Attributes: `id`, `promotionId`, `enrollmentId`, `studentId`, `discountAmount`, `usedAt`.

---

#### EnrollmentDiscountSnapshot (`enrollment_discount_snapshots`)

Snapshot of discount applied to an enrollment. Attributes: `id`, `promotionId`, `enrollmentId`, `studentId`, `discountAmount`, `finalPrice`, `createdAt`.

---

### 3.12 Certificates

#### Certificate (`certificates`)

**File:** [`src/modules/certificates/entities/certificate.entity.ts`](src/modules/certificates/entities/certificate.entity.ts:26)

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | `string` (UUID) | No | auto | Primary key |
| `certificateNumber` | `string` (varchar 50) | No | unique | Certificate number |
| `verificationCode` | `string` (varchar 100) | No | unique | Public verification code |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `enrollmentId` | `string` (UUID) | Yes | FK → `enrollments.id` |
| `courseId` | `string` (UUID) | Yes | FK → `courses.id` |
| `batchId` | `string` (UUID) | Yes | FK → `batches.id` |
| `templateId` | `string` (UUID) | No | FK → `certificate_templates.id` |
| `templateVersion` | `int` | No | `1` | Template version at issuance |
| `templateSnapshot` | `jsonb` | Yes | — | Template data snapshot |
| `certificateType` | `CertificateType` enum | No | — | Type of certificate |
| `studentNameSnapshot` | `string` (varchar 200) | No | — | Student name at issuance |
| `courseTitleSnapshot` | `string` (varchar 200) | No | — | Course title at issuance |
| `batchCodeSnapshot` | `string` (varchar 100) | Yes | — | Batch code at issuance |
| `completionDate` | `date` | No | — | Completion date |
| `issuedAt` | `timestamptz` | No | — | Issuance timestamp |
| `issuedBy` | `string` (UUID) | No | FK → `users.id` |
| `status` | `CertificateStatus` enum | No | `ISSUED` | `ISSUED` \| `REVOKED` \| `EXPIRED` |
| `pdfUrl` | `string` (text) | Yes | — | PDF storage URL |
| `expiresAt` | `timestamptz` | Yes | — | Expiration timestamp |
| `revokedAt` / `revokedBy` / `revocationReason` | — | Yes | — | Revocation audit fields |
| `createdBy` / `updatedBy` | `string` (UUID) | Yes | — | Audit user IDs |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | — | Timestamps |

**Relationships:**
- `student` → `Student` (many-to-one)
- `enrollment` → `Enrollment` (many-to-one)
- `course` → `Course` (many-to-one)
- `batch` → `Batch` (many-to-one)
- `template` → `CertificateTemplate` (many-to-one)

**Indexes:** `UQ_certificates_certificate_number` (unique), `UQ_certificates_verification_code` (unique), `UQ_certificates_enrollment_id` (unique, partial), plus status/date indexes.

---

#### CertificateTemplate (`certificate_templates`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `name` | `string` | No | Template name |
| `code` | `string` | No | Unique code |
| `description` | `string` | Yes | Description |
| `content` | `jsonb` | No | Template content |
| `isActive` | `boolean` | No | Active flag |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### CertificateIssuanceRequest (`certificate_issuance_requests`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `courseId` | `string` (UUID) | No | FK → `courses.id` |
| `templateId` | `string` (UUID) | No | FK → `certificate_templates.id` |
| `status` | `CertificateIssuanceRequestStatus` enum | No | `PENDING` \| `APPROVED` \| `REJECTED` |
| `requestedAt` | `timestamptz` | No | — |
| `reviewedAt` | `timestamptz` | Yes | — |
| `reviewedBy` | `string` (UUID) | Yes | — |
| `reviewNotes` | `string` (text) | Yes | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

### 3.13 LMS (Learning Management System)

#### LearningModule (`learning_modules`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `courseId` | `string` (UUID) | No | FK → `courses.id` |
| `title` | `string` | No | Module title |
| `description` | `string` | Yes | Description |
| `displayOrder` | `int` | No | Order within course |
| `isPublished` | `boolean` | No | Published flag |
| `isArchived` | `boolean` | No | Archived flag |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### Lesson (`lessons`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `learningModuleId` | `string` (UUID) | No | FK → `learning_modules.id` |
| `title` | `string` | No | Lesson title |
| `description` | `string` | Yes | Description |
| `displayOrder` | `int` | No | Order within module |
| `isPublished` | `boolean` | No | Published flag |
| `isArchived` | `boolean` | No | Archived flag |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### LearningMaterial (`learning_materials`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `lessonId` | `string` (UUID) | No | FK → `lessons.id` |
| `title` | `string` | No | Material title |
| `description` | `string` | Yes | Description |
| `type` | enum | No | `FILE` \| `LINK` |
| `fileUrl` | `string` | Yes | File storage URL |
| `linkUrl` | `string` | Yes | External link URL |
| `displayOrder` | `int` | No | Order within lesson |
| `fileSize` | `int` | Yes | File size in bytes |
| `mimeType` | `string` | Yes | MIME type |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### LessonProgress (`lesson_progress`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `lessonId` | `string` (UUID) | No | FK → `lessons.id` |
| `isCompleted` | `boolean` | No | `false` |
| `completedAt` | `timestamptz` | Yes | — |
| `timeSpentSeconds` | `int` | No | `0` |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### Assignment (`assignments`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `lessonId` | `string` (UUID) | No | FK → `lessons.id` |
| `title` | `string` | No | Assignment title |
| `description` | `string` | Yes | Description |
| `dueDate` | `timestamptz` | Yes | Due date |
| `maxScore` | `int` | No | Maximum score |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### AssignmentSubmission (`assignment_submissions`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `assignmentId` | `string` (UUID) | No | FK → `assignments.id` |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `submissionText` | `string` | Yes | Text submission |
| `score` | `int` | Yes | Score awarded |
| `feedback` | `string` | Yes | Instructor feedback |
| `submittedAt` | `timestamptz` | No | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

### 3.14 Events

#### Event (`events`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `title` | `string` | No | Event title |
| `slug` | `string` | No | Unique slug |
| `description` | `string` | Yes | Description |
| `type` | `EventType` enum | No | Event type |
| `status` | `EventStatus` enum | No | `DRAFT` \| `PUBLISHED` \| `COMPLETED` \| `CANCELLED` |
| `visibility` | `EventVisibility` enum | No | Visibility |
| `startDate` | `timestamptz` | No | Start date |
| `endDate` | `timestamptz` | No | End date |
| `location` | `string` | Yes | Location |
| `isOnline` | `boolean` | No | Online flag |
| `meetingUrl` | `string` | Yes | Meeting URL |
| `capacity` | `int` | Yes | Capacity |
| `createdBy` | `string` (UUID) | No | Creator |
| `createdAt` / `updatedAt` / `deletedAt` | `timestamptz` | — | Timestamps |

---

#### EventRegistration (`event_registrations`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `eventId` | `string` (UUID) | No | FK → `events.id` |
| `studentId` | `string` (UUID) | Yes | FK → `students.id` |
| `guestName` | `string` | Yes | Guest name (for non-students) |
| `guestEmail` | `string` | Yes | Guest email |
| `status` | `EventRegistrationStatus` enum | No | `PENDING` \| `APPROVED` \| `REJECTED` \| `CANCELLED` |
| `registeredAt` | `timestamptz` | No | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### EventInvitation (`event_invitations`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `eventId` | `string` (UUID) | No | FK → `events.id` |
| `email` | `string` | No | Invitee email |
| `status` | `EventInvitationStatus` enum | No | `PENDING` \| `ACCEPTED` \| `DECLINED` |
| `invitedAt` | `timestamptz` | No | — |
| `respondedAt` | `timestamptz` | Yes | — |

---

#### EventSchedule (`event_schedules`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `eventId` | `string` (UUID) | No | FK → `events.id` |
| `title` | `string` | No | Schedule item title |
| `startTime` | `timestamptz` | No | Start time |
| `endTime` | `timestamptz` | No | End time |
| `location` | `string` | Yes | Location |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### EventCategory (`event_categories`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `name` | `string` | No | Category name |
| `code` | `string` | No | Unique code |
| `description` | `string` | Yes | Description |
| `isActive` | `boolean` | No | Active flag |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### EventAnnouncement (`event_announcements`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `eventId` | `string` (UUID) | No | FK → `events.id` |
| `title` | `string` | No | Announcement title |
| `content` | `string` | No | Content |
| `audience` | `EventAnnouncementAudience` enum | No | Audience |
| `status` | `EventAnnouncementStatus` enum | No | `DRAFT` \| `PUBLISHED` \| `ARCHIVED` |
| `publishedAt` | `timestamptz` | Yes | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

### 3.15 Attendance

#### AttendanceSession (`attendance_sessions`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `batchId` | `string` (UUID) | No | FK → `batches.id` |
| `title` | `string` | No | Session title |
| `sessionDate` | `date` | No | Session date |
| `status` | `AttendanceSessionStatus` enum | No | `DRAFT` \| `SUBMITTED` \| `LOCKED` |
| `startTime` | `time` | No | Start time |
| `endTime` | `time` | No | End time |
| `createdBy` | `string` (UUID) | No | Creator |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### AttendanceRecord (`attendance_records`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `sessionId` | `string` (UUID) | No | FK → `attendance_sessions.id` |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `status` | `AttendanceStatus` enum | No | `PRESENT` \| `ABSENT` \| `LATE` \| `EXCUSED` |
| `markedBy` | `string` (UUID) | Yes | Marker |
| `markedAt` | `timestamptz` | No | — |
| `remarks` | `string` | Yes | Remarks |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### AttendanceExcuse (`attendance_excuses`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `studentId` | `string` (UUID) | No | FK → `students.id` |
| `sessionId` | `string` (UUID) | No | FK → `attendance_sessions.id` |
| `reason` | `string` | No | Excuse reason |
| `status` | `ExcuseStatus` enum | No | `PENDING` \| `APPROVED` \| `REJECTED` |
| `requestedAt` | `timestamptz` | No | — |
| `reviewedAt` | `timestamptz` | Yes | — |
| `reviewedBy` | `string` (UUID) | Yes | — |
| `reviewNotes` | `string` | Yes | — |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

#### AttendanceStatusHistory (`attendance_status_histories`)

Audit trail for attendance record status changes.

---

### 3.16 Notifications

#### NotificationPreference (`notification_preferences`)

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | `string` (UUID) | No | Primary key |
| `userId` | `string` (UUID) | No | FK → `users.id` |
| `emailEnabled` | `boolean` | No | `true` |
| `smsEnabled` | `boolean` | No | `false` |
| `pushEnabled` | `boolean` | No | `true` |
| `createdAt` / `updatedAt` | `timestamptz` | — | Timestamps |

---

## 4. Endpoint Catalog

All paths are relative to the base URL `http://localhost:4000/api/v1`.

### 4.1 Authentication (`/auth`)

| Method | Path | Description | Auth | Rate Limit |
|--------|------|-------------|------|------------|
| `POST` | `/auth/register` | Register a new account | Public | — |
| `POST` | `/auth/verify-email` | Verify email with OTP code | Public | — |
| `POST` | `/auth/resend-verification` | Request new verification code | Public | — |
| `POST` | `/auth/forgot-password` | Request password reset OTP | Public | — |
| `POST` | `/auth/reset-password` | Reset password with OTP | Public | — |
| `POST` | `/auth/login` | Login with email + password | Public | — |
| `POST` | `/auth/change-password` | Change password (authenticated) | Bearer JWT | — |
| `POST` | `/auth/refresh` | Refresh access token | Public | — |
| `POST` | `/auth/logout` | Revoke refresh token | Public | — |
| `GET` | `/auth/me` | Get current user profile | Bearer JWT | — |
| `GET` | `/auth/google` | Start Google OAuth | Public | — |
| `GET` | `/auth/google/callback` | Google OAuth callback | Public | — |
| `GET` | `/auth/microsoft` | Start Microsoft OAuth | Public | — |
| `GET` | `/auth/microsoft/callback` | Microsoft OAuth callback | Public | — |

> **Microsoft OAuth paths:** `/auth/microsoft` and `/auth/microsoft/callback`
> are mounted at the server root (`http://localhost:4000/auth/microsoft...`),
> without the `/api/v1` prefix, so the callback matches `MICROSOFT_CALLBACK_URL`
> as registered in Entra ID. Both redirect to `${FRONTEND_URL}/auth/callback`
> with `token`, `expiresIn`, `refreshToken`, `refreshExpiresIn`, or `error`.

**Request: Register**
```json
POST /auth/register
{
  "firstName": "John",
  "lastName": "Doe",
  "email": "john.doe@example.com",
  "password": "securePassword123",
  "phone": "+85512345678"
}
```

**Response: Login / Verify Email**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 3600,
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshExpiresIn": 604800,
  "user": {
    "id": "uuid",
    "email": "john.doe@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "isEmailVerified": true,
    "mustChangePassword": false
  }
}
```

---

### 4.2 Users (`/users`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/users` | Create user (Super Admin) | Bearer JWT | — |
| `GET` | `/users` | List all users | Bearer JWT | — |
| `GET` | `/users/:id` | Get user by ID | Bearer JWT | — |
| `PATCH` | `/users/:id` | Update user | Bearer JWT | — |
| `DELETE` | `/users/:id` | Soft-delete user | Bearer JWT | — |

---

### 4.3 Roles (`/roles`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `GET` | `/roles` | List all roles | Bearer JWT | — |
| `GET` | `/roles/:id` | Get role by ID | Bearer JWT | — |
| `POST` | `/roles` | Create role | Bearer JWT | — |
| `PATCH` | `/roles/:id` | Update role | Bearer JWT | — |
| `DELETE` | `/roles/:id` | Deactivate role | Bearer JWT | — |
| `POST` | `/users/:userId/roles` | Assign role to user | Bearer JWT | — |
| `GET` | `/users/:userId/roles` | Get user roles | Bearer JWT | — |
| `DELETE` | `/users/:userId/roles/:roleId` | Remove role from user | Bearer JWT | — |

---

### 4.4 Permissions (`/permissions`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `GET` | `/permissions` | List all permissions | Bearer JWT | `permissions.read` |
| `GET` | `/permissions/modules` | List permission modules | Bearer JWT | `permissions.read` |
| `GET` | `/permissions/roles/:roleId` | Get role permissions | Bearer JWT | `permissions.read` |
| `POST` | `/permissions/roles/:roleId` | Assign permissions to role | Bearer JWT | `permissions.assign` |
| `DELETE` | `/permissions/roles/:roleId/:permissionId` | Remove permission from role | Bearer JWT | `permissions.assign` |

---

### 4.5 Audit Logs (`/audit-logs`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `GET` | `/audit-logs` | List audit logs with filters | Bearer JWT | `audit_logs.read` |
| `GET` | `/audit-logs/:id` | Get audit log by ID | Bearer JWT | `audit_logs.read` |

**Query parameters:** `page`, `limit`, `actorUserId`, `action`, `entityType`, `entityId`, `startDate`, `endDate`

---

### 4.6 Students (`/students`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/students` | Create student | Bearer JWT | `students.create` |
| `GET` | `/students` | List students | Bearer JWT | `students.read` |
| `GET` | `/students/:id` | Get student by ID | Bearer JWT | `students.read` |
| `PATCH` | `/students/:id` | Update student | Bearer JWT | `students.update` |
| `PATCH` | `/students/:id/deactivate` | Deactivate student | Bearer JWT | `students.update` |
| `DELETE` | `/students/:id` | Soft-delete student | Bearer JWT | `students.delete` |
| `PATCH` | `/students/:id/restore` | Restore soft-deleted student | Bearer JWT | `students.update` |

**Query parameters (list):** `page`, `limit`, `search`, `status`, `registrationSource`, `isGuest`

---

### 4.7 Trainers (`/trainers`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/trainers` | Create trainer | Bearer JWT | `trainers.create` |
| `GET` | `/trainers` | List trainers | Bearer JWT | `trainers.read` |
| `GET` | `/trainers/me` | Get current trainer profile | Bearer JWT | `trainers.read` |
| `GET` | `/trainers/:id` | Get trainer by ID | Bearer JWT | `trainers.read` |
| `PATCH` | `/trainers/me` | Update current trainer profile | Bearer JWT | `trainers.update` |
| `PATCH` | `/trainers/:id` | Update trainer | Bearer JWT | `trainers.update` |
| `PATCH` | `/trainers/:id/deactivate` | Deactivate trainer | Bearer JWT | `trainers.update` |
| `DELETE` | `/trainers/:id` | Soft-delete trainer | Bearer JWT | `trainers.delete` |
| `PATCH` | `/trainers/:id/restore` | Restore soft-deleted trainer | Bearer JWT | `trainers.update` |

---

### 4.8 Courses (`/courses`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/courses` | Create course | Bearer JWT | `courses.create` |
| `GET` | `/courses` | List courses | Bearer JWT | `courses.read` |
| `GET` | `/courses/:id` | Get course by ID | Bearer JWT | `courses.read` |
| `PATCH` | `/courses/:id` | Update course | Bearer JWT | `courses.update` |
| `PATCH` | `/courses/:id/publish` | Publish course | Bearer JWT | `courses.publish` |
| `PATCH` | `/courses/:id/archive` | Archive course | Bearer JWT | `courses.archive` |
| `DELETE` | `/courses/:id` | Soft-delete course | Bearer JWT | `courses.delete` |

**Query parameters (list):** `page`, `limit`, `search`, `categoryId`, `level`, `status`, `learningMode`

---

### 4.9 Course Categories (`/course-categories`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/course-categories` | Create category | Bearer JWT | `course_categories.create` |
| `GET` | `/course-categories` | List categories | Bearer JWT | `course_categories.read` |
| `GET` | `/course-categories/:id` | Get category by ID | Bearer JWT | `course_categories.read` |
| `PATCH` | `/course-categories/:id` | Update category | Bearer JWT | `course_categories.update` |

---

### 4.10 Batches (`/batches`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/batches` | Create batch | Bearer JWT | `batches.create` |
| `GET` | `/batches` | List batches | Bearer JWT | `batches.read` |
| `GET` | `/batches/:id` | Get batch by ID | Bearer JWT | `batches.read` |
| `PATCH` | `/batches/:id` | Update batch | Bearer JWT | `batches.update` |
| `PATCH` | `/batches/:id/status` | Change batch status | Bearer JWT | `batches.change_status` |
| `DELETE` | `/batches/:id` | Soft-delete batch | Bearer JWT | `batches.delete` |

---

### 4.11 Batch Schedules (`/batches/:id/schedules`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/batches/:id/schedules` | Add weekly session | Bearer JWT | `batches.manage_schedules` |
| `GET` | `/batches/:id/schedules` | List sessions | Bearer JWT | `batches.read` |
| `PATCH` | `/batches/:id/schedules/:scheduleId` | Update session | Bearer JWT | `batches.manage_schedules` |
| `DELETE` | `/batches/:id/schedules/:scheduleId` | Remove session | Bearer JWT | `batches.manage_schedules` |

---

### 4.12 Batch Trainers (`/batches/:id/trainers`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/batches/:id/trainers` | Assign trainer | Bearer JWT | `batches.assign_trainers` |
| `GET` | `/batches/:id/trainers` | List trainers | Bearer JWT | `batches.read` |
| `DELETE` | `/batches/:id/trainers/:trainerId` | Remove trainer | Bearer JWT | `batches.assign_trainers` |

---

### 4.13 Enrollments (`/enrollments`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/enrollments` | Create enrollment | Bearer JWT | `enrollments.create` |
| `GET` | `/enrollments` | List enrollments | Bearer JWT | `enrollments.read` |
| `GET` | `/enrollments/:id` | Get enrollment by ID | Bearer JWT | `enrollments.read` |
| `PATCH` | `/enrollments/:id` | Update enrollment notes | Bearer JWT | `enrollments.update` |
| `PATCH` | `/enrollments/:id/status` | Change enrollment status | Bearer JWT | `enrollments.change_status` |
| `DELETE` | `/enrollments/:id` | Soft-delete cancelled enrollment | Bearer JWT | `enrollments.delete` |

**Request: Create Enrollment**
```json
POST /enrollments
{
  "studentId": "uuid",
  "batchId": "uuid",
  "promoCode": "SUMMER20",
  "notes": "Student enrolled via admin"
}
```

---

### 4.14 Public Enrollments (`/public/enrollments`)

| Method | Path | Description | Auth | Rate Limit |
|--------|------|-------------|------|------------|
| `POST` | `/public/enrollments` | Guest enrollment (no account) | Public | 5 / 300s |
| `GET` | `/public/enrollments/:reference` | Check status by public reference | Public | 10 / 60s |

---

### 4.15 Payments (`/payments`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/payments` | Record payment | Bearer JWT | `payments.create` |
| `GET` | `/payments` | List payments | Bearer JWT | `payments.read` |
| `GET` | `/payments/balance/:enrollmentId` | Get enrollment balance | Bearer JWT | `payments.read` |
| `GET` | `/payments/:id` | Get payment by ID | Bearer JWT | `payments.read` |
| `PATCH` | `/payments/:id/verify` | Verify payment | Bearer JWT | `payments.verify` |
| `PATCH` | `/payments/:id/reject` | Reject payment | Bearer JWT | `payments.verify` |

**Request: Create Payment**
```json
POST /payments
{
  "enrollmentId": "uuid",
  "amount": "150.00",
  "currency": "USD",
  "method": "cash",
  "provider": "manual",
  "transactionReference": "TXN-12345",
  "proofUrl": "https://example.com/proof.jpg",
  "notes": "Cash payment at office",
  "idempotencyKey": "unique-key-123"
}
```

---

### 4.16 PayWay (`/payments/payway`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/payments/payway/initiate` | Start ABA PayWay checkout | Bearer JWT | `payments.create` |
| `POST` | `/payments/payway/callback` | PayWay server callback | Public (HMAC verified) | — |
| `GET` | `/payments/payway/:id/status` | Get payment status | Bearer JWT | `payments.read` |
| `POST` | `/payments/payway/:id/verify` | Verify with PayWay | Bearer JWT | `payments.verify` |

**Request: Initiate PayWay**
```json
POST /payments/payway/initiate
{
  "enrollmentId": "uuid",
  "amount": "150.00"
}
```

---

### 4.17 Webhooks (`/webhooks`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `POST` | `/webhooks/:provider` | Provider webhook (Bakong, etc.) | Public (HMAC verified) |

**Headers:** `x-webhook-signature` (or `x-signature`, `x-payway-signature`, `signature`)

---

### 4.18 Refunds (`/payments/:paymentId/refunds`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/payments/:paymentId/refunds` | Create refund request | Bearer JWT | `refunds.create` |
| `PATCH` | `/payments/refunds/:refundId/approve` | Approve refund | Bearer JWT | `refunds.approve` |
| `PATCH` | `/payments/refunds/:refundId/reject` | Reject refund | Bearer JWT | `refunds.approve` |
| `PATCH` | `/payments/refunds/:refundId/process` | Mark processing | Bearer JWT | `refunds.process` |
| `PATCH` | `/payments/refunds/:refundId/complete` | Complete refund | Bearer JWT | `refunds.process` |

**Request: Create Refund**
```json
POST /payments/:paymentId/refunds
{
  "amount": "50.00",
  "reason": "Student withdrew from course"
}
```

---

### 4.19 Invoices (`/invoices`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/invoices` | Create invoice | Bearer JWT | `invoices.create` |
| `GET` | `/invoices` | List invoices | Bearer JWT | `invoices.read` |
| `GET` | `/invoices/:id/pdf` | Download invoice PDF | Bearer JWT | `invoices.read` |
| `GET` | `/invoices/:id` | Get invoice by ID | Bearer JWT | `invoices.read` |
| `POST` | `/invoices/:id/void` | Void invoice | Bearer JWT | `invoices.void` |

---

### 4.20 Receipts (`/receipts`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `GET` | `/receipts/payment/:paymentId` | Get receipt by payment | Bearer JWT | `receipts.read` |
| `GET` | `/receipts/:id/pdf` | Download receipt PDF | Bearer JWT | `receipts.read` |
| `GET` | `/receipts/:id` | Get receipt by ID | Bearer JWT | `receipts.read` |

---

### 4.21 Memberships (`/memberships`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/memberships/purchase` | Purchase membership (self) | Bearer JWT | `memberships.purchase` |
| `POST` | `/memberships/admin/purchase` | Purchase membership (admin) | Bearer JWT | `memberships.purchase` |
| `GET` | `/memberships` | List memberships | Bearer JWT | `memberships.read` |
| `GET` | `/memberships/:id` | Get membership by ID | Bearer JWT | `memberships.read` |
| `PATCH` | `/memberships/:id/cancel` | Cancel membership | Bearer JWT | `memberships.cancel` |
| `POST` | `/memberships/:id/renew` | Renew membership | Bearer JWT | `memberships.renew` |

---

### 4.22 Subscriptions (`/subscriptions`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/subscriptions/subscribe` | Subscribe (self) | Bearer JWT | `subscriptions.create` |
| `POST` | `/subscriptions/admin/subscribe` | Subscribe (admin) | Bearer JWT | `subscriptions.create` |
| `GET` | `/subscriptions` | List subscriptions | Bearer JWT | `subscriptions.read` |
| `GET` | `/subscriptions/:id` | Get subscription by ID | Bearer JWT | `subscriptions.read` |
| `GET` | `/subscriptions/:id/billing-cycles` | List billing cycles | Bearer JWT | `subscriptions.read` |
| `PATCH` | `/subscriptions/:id/cancel` | Cancel subscription | Bearer JWT | `subscriptions.cancel` |
| `POST` | `/subscriptions/:id/retry-payment` | Retry payment | Bearer JWT | `subscriptions.retry_payment` |
| `PATCH` | `/subscriptions/:id/pause` | Pause subscription | Bearer JWT | `subscriptions.manage` |
| `PATCH` | `/subscriptions/:id/resume` | Resume subscription | Bearer JWT | `subscriptions.manage` |

---

### 4.23 Promotions (`/promotions`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/promotions/preview` | Preview discount | Bearer JWT | `enrollments.create` |
| `POST` | `/promotions` | Create promotion | Bearer JWT | `promotions.create` |
| `GET` | `/promotions` | List promotions | Bearer JWT | `promotions.read` |
| `GET` | `/promotions/usage-overview` | Usage statistics | Bearer JWT | `promotions.reports.read` |
| `GET` | `/promotions/:id` | Get promotion by ID | Bearer JWT | `promotions.read` |
| `GET` | `/promotions/:id/usage-summary` | Usage summary | Bearer JWT | `promotions.usage.read` |
| `GET` | `/promotions/:id/usages` | Redemption history | Bearer JWT | `promotions.usage.read` |
| `GET` | `/promotions/:id/remaining-capacity` | Remaining capacity | Bearer JWT | `promotions.usage.read` |
| `GET` | `/promotions/:id/export` | Export CSV | Bearer JWT | `promotions.usage.export` |
| `PATCH` | `/promotions/:id` | Update promotion | Bearer JWT | `promotions.update` |
| `POST` | `/promotions/:id/activate` | Activate promotion | Bearer JWT | `promotions.activate` |
| `POST` | `/promotions/:id/disable` | Disable promotion | Bearer JWT | `promotions.disable` |

**Request: Preview Discount**
```json
POST /promotions/preview
{
  "batchId": "uuid",
  "promoCode": "SUMMER20",
  "groupParticipantCount": 5
}
```

---

### 4.24 Public Course Catalog (`/public`)

| Method | Path | Description | Auth | Rate Limit |
|--------|------|-------------|------|------------|
| `GET` | `/public/courses` | List public courses | Public (JWT optional) | 60 / 60s |
| `GET` | `/public/courses/:slug` | Get course by slug | Public (JWT optional) | 60 / 60s |
| `GET` | `/public/courses/:slug/batches` | Get course batches | Public (JWT optional) | 60 / 60s |

---

### 4.25 Guest Verification (`/public/guest-enrollments`)

| Method | Path | Description | Auth | Rate Limit |
|--------|------|-------------|------|------------|
| `POST` | `/public/guest-enrollments/verify/request` | Request verification code | Public | 5 / 300s |
| `POST` | `/public/guest-enrollments/verify/confirm` | Confirm verification | Public | 10 / 300s |
| `GET` | `/public/guest-enrollments/me` | Get guest registration | Guest token | 30 / 60s |
| `POST` | `/public/guest-enrollments/payment` | Initiate guest payment | Guest token | 5 / 300s |
| `GET` | `/public/guest-enrollments/payment/status` | Get payment status | Guest token | 30 / 60s |

---

### 4.26 Certificates

#### Certificate Templates (`/certificates/templates`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/certificates/templates` | Create template | Bearer JWT | `certificates.create` |
| `GET` | `/certificates/templates` | List templates | Bearer JWT | `certificates.templates.read` |
| `GET` | `/certificates/templates/:id` | Get template | Bearer JWT | `certificates.templates.read` |
| `PATCH` | `/certificates/templates/:id` | Update template | Bearer JWT | `certificates.update` |
| `PATCH` | `/certificates/templates/:id/deactivate` | Deactivate template | Bearer JWT | `certificates.delete` |

#### Certificate Issuance Requests (`/certificates/issuance-requests`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/certificates/issuance-requests` | Submit request | Bearer JWT | `certificates.requests.create` |
| `GET` | `/certificates/issuance-requests` | List requests | Bearer JWT | `certificates.requests.read` |
| `GET` | `/certificates/issuance-requests/:id` | Get request | Bearer JWT | `certificates.requests.read` |
| `PATCH` | `/certificates/issuance-requests/:id/approve` | Approve request | Bearer JWT | `certificates.requests.approve` |
| `PATCH` | `/certificates/issuance-requests/:id/reject` | Reject request | Bearer JWT | `certificates.requests.reject` |
| `PATCH` | `/certificates/issuance-requests/:id/issue` | Issue certificate | Bearer JWT | `certificates.issue` |

#### Student Certificates (`/certificates/my-certificates`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `GET` | `/certificates/my-certificates` | List my certificates | Bearer JWT | `certificates.read.own` |
| `GET` | `/certificates/my-certificates/:id` | Get certificate detail | Bearer JWT | `certificates.read.own` |
| `GET` | `/certificates/my-certificates/:id/download` | Download PDF | Bearer JWT | `certificates.download.own` |

#### Public Certificate Verification (`/public/certificates`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/public/certificates/verify/:verificationCode` | Verify certificate | Public |

---

### 4.27 LMS

#### Learning Modules (`/courses/:courseId/learning-modules`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/courses/:courseId/learning-modules` | Create module | Bearer JWT | `lms.module.create` |
| `GET` | `/courses/:courseId/learning-modules` | List modules | Bearer JWT | `lms.module.read` |
| `GET` | `/learning-modules/:id` | Get module | Bearer JWT | `lms.module.read` |
| `PATCH` | `/learning-modules/:id` | Update module | Bearer JWT | `lms.module.update` |
| `PATCH` | `/courses/:courseId/learning-modules/reorder` | Reorder modules | Bearer JWT | `lms.module.reorder` |
| `PATCH` | `/learning-modules/:id/publish` | Publish module | Bearer JWT | `lms.module.publish` |
| `PATCH` | `/learning-modules/:id/archive` | Archive module | Bearer JWT | `lms.module.archive` |

#### Lessons (`/learning-modules/:moduleId/lessons`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/learning-modules/:moduleId/lessons` | Create lesson | Bearer JWT | `lms.lesson.create` |
| `GET` | `/learning-modules/:moduleId/lessons` | List lessons | Bearer JWT | `lms.lesson.read` |
| `GET` | `/lessons/:id` | Get lesson | Bearer JWT | `lms.lesson.read` |
| `PATCH` | `/lessons/:id` | Update lesson | Bearer JWT | `lms.lesson.update` |
| `PATCH` | `/learning-modules/:moduleId/lessons/reorder` | Reorder lessons | Bearer JWT | `lms.lesson.reorder` |
| `PATCH` | `/lessons/:id/publish` | Publish lesson | Bearer JWT | `lms.lesson.publish` |
| `PATCH` | `/lessons/:id/archive` | Archive lesson | Bearer JWT | `lms.lesson.archive` |

#### Learning Materials (`/lessons/:lessonId/materials`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/lessons/:lessonId/materials/upload` | Upload file | Bearer JWT | `lms.material.create` |
| `POST` | `/lessons/:lessonId/materials/link` | Create link | Bearer JWT | `lms.material.create` |
| `GET` | `/lessons/:lessonId/materials` | List materials | Bearer JWT | `lms.material.read` |
| `PATCH` | `/learning-materials/:id` | Update material | Bearer JWT | `lms.material.update` |
| `GET` | `/learning-materials/:id/download` | Get download URL | Bearer JWT | `lms.material.download` |

---

### 4.28 Events

#### Events (`/events`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events` | Create event | Bearer JWT | `events.create` |
| `GET` | `/events` | List events | Bearer JWT | `events.read` |
| `GET` | `/events/:id` | Get event | Bearer JWT | `events.read` |
| `PATCH` | `/events/:id` | Update event | Bearer JWT | `events.update` |
| `PATCH` | `/events/:id/publish` | Publish event | Bearer JWT | `events.publish` |
| `PATCH` | `/events/:id/complete` | Complete event | Bearer JWT | `events.complete` |
| `PATCH` | `/events/:id/cancel` | Cancel event | Bearer JWT | `events.cancel` |
| `DELETE` | `/events/:id` | Soft-delete event | Bearer JWT | `events.delete` |

#### Event Registrations (`/events/:eventId/register`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events/:eventId/register` | Register (authenticated) | Bearer JWT | `events.registrations.create` |
| `POST` | `/events/:eventId/register-guest` | Register (guest) | Bearer JWT | — |
| `GET` | `/events/my-registrations` | My registrations | Bearer JWT | `events.registrations.read` |
| `GET` | `/events/:eventId/registrations` | List registrations | Bearer JWT | `events.registrations.read` |
| `GET` | `/events/registrations/:id` | Get registration | Bearer JWT | `events.registrations.read` |
| `POST` | `/events/registrations/:id/approve` | Approve | Bearer JWT | `events.registrations.approve` |
| `POST` | `/events/registrations/:id/reject` | Reject | Bearer JWT | `events.registrations.reject` |
| `POST` | `/events/registrations/:id/cancel` | Cancel | Bearer JWT | `events.registrations.cancel` |
| `GET` | `/events/:eventId/waitlist` | Waitlist | Bearer JWT | `events.registrations.read` |

#### Event Schedules (`/events/schedules`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events/schedules` | Create schedule | Bearer JWT | — |
| `GET` | `/events/schedules` | List schedules | Bearer JWT | — |
| `PATCH` | `/events/schedules/:id` | Update schedule | Bearer JWT | — |
| `DELETE` | `/events/schedules/:id` | Delete schedule | Bearer JWT | — |

#### Event Invitations (`/events/invitations`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events/invitations` | Create invitation | Bearer JWT | — |
| `GET` | `/events/invitations` | List invitations | Bearer JWT | — |
| `PATCH` | `/events/invitations/:id` | Update invitation | Bearer JWT | — |
| `POST` | `/events/invitations/:id/respond` | Respond to invitation | Bearer JWT | — |

#### Event Categories (`/events/categories`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events/categories` | Create category | Bearer JWT | — |
| `GET` | `/events/categories` | List categories | Bearer JWT | — |
| `GET` | `/events/categories/:id` | Get category | Bearer JWT | — |
| `PATCH` | `/events/categories/:id` | Update category | Bearer JWT | — |

#### Event Announcements (`/events/announcements`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/events/announcements` | Create announcement | Bearer JWT | — |
| `GET` | `/events/announcements` | List announcements | Bearer JWT | — |
| `PATCH` | `/events/announcements/:id` | Update announcement | Bearer JWT | — |

---

### 4.29 Attendance (`/attendance`)

| Method | Path | Description | Auth | Permission |
|--------|------|-------------|------|------------|
| `POST` | `/attendance/sessions` | Create session | Bearer JWT | `attendance.create` |
| `GET` | `/attendance/sessions` | List sessions | Bearer JWT | `attendance.read` |
| `GET` | `/attendance/sessions/:id` | Get session | Bearer JWT | `attendance.read` |
| `GET` | `/attendance/sessions/:id/review` | Review before submission | Bearer JWT | `attendance.read` |
| `GET` | `/attendance/sessions/:id/records` | Get session records | Bearer JWT | `attendance.read` |
| `POST` | `/attendance/sessions/:id/mark` | Mark attendance | Bearer JWT | `attendance.update` |
| `POST` | `/attendance/sessions/:id/mark-all-present` | Mark all present | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/mark-all-present` | Mark all present (with remarks) | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/records/:recordId` | Update record | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/submit` | Submit session | Bearer JWT | `attendance.submit` |
| `POST` | `/attendance/sessions/:id/lock` | Lock session | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/:id` | Update session | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/:id/cancel` | Cancel session | Bearer JWT | `attendance.update` |
| `PATCH` | `/attendance/records/:id/correct` | Correct record | Bearer JWT | `attendance.correct` |
| `POST` | `/attendance/excuses` | Request excuse | Bearer JWT | `attendance.excuse.request` |
| `PATCH` | `/attendance/excuses/:id/approve` | Approve/reject excuse | Bearer JWT | `attendance.excuse.approve` |
| `GET` | `/attendance/excuses/my` | My excuses | Bearer JWT | `attendance.excuses.view_own` |
| `GET` | `/attendance/admin/excuses` | List excuses (staff) | Bearer JWT | `attendance.excuses.view` |
| `GET` | `/attendance/admin/excuses/:id` | Get excuse (staff) | Bearer JWT | `attendance.excuses.view` |
| `PATCH` | `/attendance/admin/excuses/:id/reject` | Reject excuse (staff) | Bearer JWT | `attendance.excuses.review` |
| `GET` | `/attendance/students/me/records` | My attendance history | Bearer JWT | `attendance.read` |
| `GET` | `/attendance/reports` | Attendance report | Bearer JWT | `attendance.reports.read` |

---

### 4.30 Reports (`/reports`)

The Reports module is read-only and provides aggregated data via PostgreSQL views. Endpoints include:

| Controller | Path Pattern | Description |
|------------|-------------|-------------|
| `students-report.controller` | `/reports/students` | Student reports |
| `enrollments-report.controller` | `/reports/enrollments` | Enrollment reports |
| `revenue-report.controller` | `/reports/revenue` | Revenue reports |
| `courses-report.controller` | `/reports/courses` | Course reports |
| `memberships-report.controller` | `/reports/memberships` | Membership reports |
| `certificates-report.controller` | `/reports/certificates` | Certificate reports |
| `lms-report.controller` | `/reports/lms` | LMS reports |
| `events-report.controller` | `/reports/events` | Event reports |
| `staff-trainers-report.controller` | `/reports/staff-trainers` | Staff/trainer reports |
| `business-performance.controller` | `/reports/business-performance` | Business performance KPIs |

All report endpoints accept date range filters and pagination parameters.

---

## 5. Entity Relationship Diagram (Text Description)

```
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│    User     │      │    Role      │      │ Permission  │
│  (users)    │      │   (roles)    │      │ (permissions)│
└──────┬──────┘      └──────┬──────┘      └──────┬──────┘
       │                   │                      │
       │ userRoles         │ rolePermissions      │ rolePermissions
       ▼                   ▼                      ▼
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│  UserRole   │      │ RolePermission│     │             │
│(user_roles) │      │(role_permissions)│   │             │
└─────────────┘      └──────────────┘      └─────────────┘

┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│   Student   │      │   Trainer    │      │   Course    │
│  (students) │      │  (trainers)  │      │  (courses)  │
└──────┬──────┘      └──────┬──────┘      └──────┬──────┘
       │ userId (1:1)      │ userId (1:1)       │ categoryId
       ▼                    ▼                    ▼
    ┌──────────┐      ┌──────────┐      ┌──────────────┐
    │   User   │      │   User   │      │ CourseCategory│
    └──────────┘      └──────────┘      └──────────────┘

┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│   Batch     │      │ Enrollment   │      │  Payment    │
│  (batches)  │      │(enrollments) │      │ (payments)  │
└──────┬──────┘      └──────┬──────┘      └──────┬──────┘
       │ courseId          │ studentId          │ enrollmentId
       │                   │ batchId            │ studentId
       ▼                   ▼                    ▼
    ┌──────────┐      ┌──────────┐      ┌──────────────┐
    │  Course  │      │ Student  │      │   Student    │
    └──────────┘      └──────────┘      └──────────────┘

       │
       │ batchId
       ▼
┌─────────────┐      ┌──────────────┐
│BatchSchedule│      │ BatchTrainer │
│(batch_schedules)│   │(batch_trainers)│
└─────────────┘      └──────────────┘

┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│  Promotion  │      │Certificate   │      │Certificate  │
│ (promotions)│      │ (certificates)│     │Template     │
│             │      │              │     │(certificate_  │
└──────┬──────┘      └──────┬──────┘      │_templates)  │
       │                   │             └───────────────┘
       │                   │ studentId
       │                   ▼
       │              ┌─────────────┐
       │              │   Student   │
       │              └─────────────┘
       │
       ▼
┌─────────────┐
│PromotionUsage│
│(promotion_usages)│
└─────────────┘

┌─────────────┐      ┌──────────────┐
│  Invoice    │      │   Receipt    │
│ (invoices)  │      │  (receipts)  │
└──────┬──────┘      └──────┬──────┘
       │ enrollmentId      │ paymentId
       │ studentId         │ studentId
       ▼                   ▼
    ┌──────────┐      ┌──────────┐
    │ Enrollment│     │  Payment │
    └──────────┘      └──────────┘

┌─────────────┐      ┌──────────────┐
│ Attendance  │      │ Attendance   │
│  Session    │      │   Record     │
│(attendance_ │      │(attendance_  │
│ _sessions)  │      │ _records)    │
└──────┬──────┘      └──────┬──────┘
       │ batchId           │ sessionId
       │                   │ studentId
       ▼                   ▼
    ┌──────────┐      ┌──────────┐
    │  Batch   │      │ Student  │
    └──────────┘      └──────────┘

┌─────────────┐      ┌──────────────┐
│   Event     │      │EventRegistration│
│  (events)   │      │(event_registrations)│
└──────┬──────┘      └───────────────────┘
       │ eventId
       ▼
┌─────────────┐
│   Student   │
└─────────────┘
```

---

## 6. Error Code Reference

The API uses standard HTTP status codes with a consistent error envelope:

```json
{
  "message": "Validation failed.",
  "details": [
    {
      "field": "email",
      "messages": ["email must be an email address"]
    }
  ]
}
```

| Status | Meaning | Common Causes |
|--------|---------|---------------|
| `400` | Bad Request | Validation failed, invalid status transition, missing required fields |
| `401` | Unauthorized | Missing or invalid JWT token, expired token, invalid OAuth code |
| `403` | Forbidden | Insufficient permissions, caller cannot verify own payment/refund |
| `404` | Not Found | Resource does not exist or has been soft-deleted |
| `409` | Conflict | Duplicate email/slug/code, batch full, duplicate enrollment, email already registered |
| `429` | Too Many Requests | Rate limit exceeded |

**Authentication errors:**
- `401` — "Missing or invalid token"
- `401` — "Invalid email or password"
- `401` — "Invalid, expired, or revoked token"

**Authorization errors:**
- `403` — "Only Super Admin can create users"
- `403` — "Caller cannot verify their own payment"
- `403` — "Caller cannot approve their own refund request"

**Business logic errors:**
- `400` — "Invalid status transition"
- `400` — "Enrollment is not billable or pricing is invalid"
- `400` — "Refund amount exceeds the remaining refundable amount"
- `409` — "Batch full or duplicate enrollment"
- `409` — "Email is already registered"
- `409` — "Course code or slug conflict"

---

## 7. Developer Quick-Start Examples

### 7.1 Register and Verify Email

```bash
# 1. Register
curl -X POST http://localhost:4000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Jane",
    "lastName": "Smith",
    "email": "jane.smith@example.com",
    "password": "securePass123"
  }'

# 2. Verify email (check email for OTP code, then)
curl -X POST http://localhost:4000/api/v1/auth/verify-email \
  -H "Content-Type: application/json" \
  -d '{
    "email": "jane.smith@example.com",
    "code": "123456"
  }'
```

### 7.2 Login and Get Token

```bash
curl -X POST http://localhost:4000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "jane.smith@example.com",
    "password": "securePass123"
  }'

# Response includes accessToken and refreshToken
```

### 7.3 Create a Course (Authenticated)

```bash
curl -X POST http://localhost:4000/api/v1/courses \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "courseCode": "WEB101",
    "categoryId": "<category-uuid>",
    "title": "Web Development 101",
    "slug": "web-development-101",
    "description": "Introduction to web development",
    "level": "BEGINNER",
    "durationHours": 40,
    "price": "500.00",
    "currency": "USD",
    "status": "DRAFT"
  }'
```

### 7.4 Create a Batch

```bash
curl -X POST http://localhost:4000/api/v1/batches \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "batchCode": "WEB101-A",
    "courseId": "<course-uuid>",
    "name": "Web Dev Batch A",
    "startDate": "2027-01-15",
    "endDate": "2027-03-15",
    "enrollmentStartDate": "2026-12-01",
    "enrollmentEndDate": "2027-01-10",
    "capacity": 30,
    "price": "500.00",
    "currency": "USD",
    "status": "DRAFT",
    "isPubliclyAvailable": true
  }'
```

### 7.5 Enroll a Student

```bash
curl -X POST http://localhost:4000/api/v1/enrollments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "studentId": "<student-uuid>",
    "batchId": "<batch-uuid>",
    "promoCode": "SUMMER20"
  }'
```

### 7.6 Record a Payment

```bash
curl -X POST http://localhost:4000/api/v1/payments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "enrollmentId": "<enrollment-uuid>",
    "amount": "400.00",
    "currency": "USD",
    "method": "cash",
    "provider": "manual",
    "transactionReference": "TXN-001",
    "idempotencyKey": "payment-001"
  }'
```

### 7.7 Verify a Payment

```bash
curl -X PATCH http://localhost:4000/api/v1/payments/<payment-id>/verify \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <access_token>" \
  -d '{
    "reason": "Payment confirmed via bank receipt"
  }'
```

### 7.8 Public Course Catalog (No Auth Required)

```bash
curl -X GET "http://localhost:4000/api/v1/public/courses?page=1&limit=10"
```

### 7.9 Guest Enrollment (No Account Required)

```bash
curl -X POST http://localhost:4000/api/v1/public/enrollments \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Guest",
    "lastName": "User",
    "email": "guest@example.com",
    "phone": "+85512345678",
    "batchId": "<batch-uuid>"
  }'
```

### 7.10 Refresh Token

```bash
curl -X POST http://localhost:4000/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "<refresh_token_from_login>"
  }'
```

---

## 8. Environment Configuration

Key environment variables (see `.env.example`):

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `4000` | Server port |
| `API_PREFIX` | `api/v1` | API route prefix |
| `FRONTEND_URL` | — | Frontend URL for OAuth redirects |
| `DATABASE_URL` | — | PostgreSQL connection string |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `JWT_SECRET` | — | JWT signing secret |
| `JWT_EXPIRATION` | `3600` | Access token expiry (seconds) |
| `REFRESH_TOKEN_SECRET` | — | Refresh token secret |
| `REFRESH_TOKEN_EXPIRATION` | `604800` | Refresh token expiry (seconds) |
| `GOOGLE_CALLBACK_URL` | — | Google OAuth callback (`/api/v1/auth/google/callback`) |
| `MICROSOFT_CLIENT_ID` | — | Microsoft Entra ID application (client) ID |
| `MICROSOFT_CLIENT_SECRET` | — | Microsoft Entra ID client secret |
| `MICROSOFT_CALLBACK_URL` | — | Microsoft OAuth callback (`/auth/microsoft/callback`) |
| `MICROSOFT_TENANT_ID` | `common` | Microsoft tenant ID restricting sign-in (e.g. Microsoft Teams organization) |
| `ABA_PAYWAY_RSA_PUBLIC_KEY` | — | PayWay RSA public key |
| `BAKONG_WEBHOOK_SECRET` | — | Bakong webhook HMAC secret |
| `PAYMENT_WEBHOOK_SECRET` | — | Generic webhook secret |

---

## 9. Response Format

All successful responses are wrapped by the `ResponseInterceptor`:

```json
{
  "statusCode": 200,
  "message": "Operation completed successfully.",
  "data": { ... },
  "timestamp": "2026-12-24T01:52:00.000Z",
  "path": "/api/v1/courses"
}
```

List responses include pagination metadata:

```json
{
  "statusCode": 200,
  "message": "List of courses",
  "data": [...],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 45,
    "totalPages": 5
  },
  "timestamp": "2026-12-24T01:52:00.000Z",
  "path": "/api/v1/courses"
}
```

Error responses follow the `HttpExceptionFilter` format:

```json
{
  "statusCode": 400,
  "message": "Validation failed.",
  "details": [
    {
      "field": "email",
      "messages": ["email must be an email address"]
    }
  ],
  "timestamp": "2026-12-24T01:52:00.000Z",
  "path": "/api/v1/auth/register"
}
```

---

## 10. Swagger UI

Interactive API documentation is available at:

```
http://localhost:4000/api/v1/docs
```

This includes all endpoints with request/response schemas, authentication (Bearer token), and "Try it out" functionality.

---

*Documentation generated from source code analysis of the A&A Academy Management System (NestJS backend).*