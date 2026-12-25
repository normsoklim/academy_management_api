# A&A Academy Management System - API Documentation

## Overview

**Base URL:** `http://localhost:4000/api/v1` (configurable via `API_PREFIX` env var, default `api/v1`)

**API Version:** 1.0

**Authentication:** Bearer JWT (Access Token) + Refresh Token rotation

**Swagger UI:** `GET /api/v1/docs`

**Global Middleware:**
- `RequestIdMiddleware` - adds `X-Request-Id` to all requests
- `ResponseInterceptor` - wraps all responses in `{ success, data, message }`
- `HttpExceptionFilter` - global error handling
- `ValidationPipe` - DTO validation with `whitelist` and `forbidNonWhitelisted`

---

## Table of Contents

1. [Authentication](#authentication)
2. [Users](#users)
3. [Roles & Permissions](#roles--permissions)
4. [Students](#students)
5. [Trainers](#trainers)
6. [Courses](#courses)
7. [Course Categories](#course-categories)
8. [Batches](#batches)
9. [Enrollments](#enrollments)
10. [Payments](#payments)
11. [Refunds](#refunds)
12. [Promotions](#promotions)
13. [Invoices](#invoices)
14. [Subscriptions](#subscriptions)
15. [Memberships](#memberships)
16. [LMS - Learning Modules](#lms---learning-modules)
17. [LMS - Lessons](#lms---lessons)
18. [LMS - Learning Materials](#lms---learning-materials)
19. [LMS - Quizzes](#lms---quizzes)
20. [LMS - Learning Progress](#lms---learning-progress)
21. [LMS - Assignments](#lms---assignments)
22. [LMS - Lesson Videos](#lms---lesson-videos)
23. [Certificates](#certificates)
24. [Settings](#settings)
25. [Public Endpoints](#public-endpoints)
26. [Attendance](#attendance)
27. [Events](#events)
28. [Reports](#reports)
29. [Webhooks](#webhooks)
30. [Entities & Attributes Reference](#entities--attributes-reference)

---

## Authentication

**Controller:** `src/modules/auth/auth.controller.ts`  
**Base Path:** `/auth`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/auth/register` | Register a new account (sends verification email) | Public | None |
| `POST` | `/auth/verify-email` | Verify email with OTP code | Public | None |
| `POST` | `/auth/resend-verification` | Request a new verification code | Public | None |
| `POST` | `/auth/forgot-password` | Request password reset OTP | Public | None |
| `POST` | `/auth/reset-password` | Reset password using OTP code | Public | None |
| `POST` | `/auth/login` | Log in with email and password | Public | None |
| `POST` | `/auth/change-password` | Change authenticated user's password | Bearer | None |
| `POST` | `/auth/refresh` | Exchange refresh token for new token pair | Public | None |
| `POST` | `/auth/logout` | Revoke a refresh token | Public | None |
| `GET` | `/auth/me` | Get the authenticated user profile | Bearer | None |
| `GET` | `/auth/google` | Start Google OAuth sign-in (redirects to Google) | Public | None |
| `GET` | `/auth/google/callback` | Handle Google OAuth callback | Public | None |
| `GET` | `/auth/microsoft` | Start Microsoft OAuth sign-in (redirects to Microsoft) | Public | None |
| `GET` | `/auth/microsoft/callback` | Handle Microsoft OAuth callback | Public | None |

**Auth DTOs:**
- `RegisterDto` - email, password, firstName, lastName
- `LoginDto` - email, password
- `VerifyEmailDto` - email, code
- `ResendVerificationDto` - email
- `ForgotPasswordDto` - email
- `ResetPasswordDto` - email, code, newPassword
- `ChangePasswordDto` - currentPassword, newPassword
- `RefreshTokenDto` - refreshToken

**Auth Entities:**
- `User` - see [User Entity](#user-entity)
- `RefreshToken` - id, userId, token, expiresAt, revokedAt, createdAt

---

## Users

**Controller:** `src/modules/users/users.controller.ts`  
**Base Path:** `/users`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/users` | Create a user (Super Admin only) | Bearer | None (guard only) |
| `GET` | `/users` | Get all users | Bearer | None |
| `GET` | `/users/:id` | Get a user by ID | Bearer | None |
| `PATCH` | `/users/:id` | Update a user | Bearer | None |
| `DELETE` | `/users/:id` | Soft-delete a user | Bearer | None |

**User Entity** (`src/modules/users/entities/user.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `firstName` | varchar(150) | No | - | User's first name |
| `lastName` | varchar(150) | No | - | User's last name |
| `email` | varchar(255) | No | unique | User's email address |
| `passwordHash` | varchar(255) | Yes | - | Hashed password (select: false) |
| `phone` | varchar(30) | Yes | - | Phone number |
| `status` | enum (active/inactive/suspended) | No | `active` | Account status |
| `isEmailVerified` | boolean | No | `false` | Email verification flag |
| `mustChangePassword` | boolean | No | `false` | Force password change on next login |
| `lastLoginAt` | timestamptz | Yes | - | Last login timestamp |
| `emailVerificationCodeHash` | varchar(255) | Yes | - | Hashed verification code (select: false) |
| `emailVerificationExpiresAt` | timestamptz | Yes | - | Verification code expiry |
| `emailVerificationAttempts` | int | No | `0` | Verification attempt counter |
| `emailVerificationSentAt` | timestamptz | Yes | - | Last verification email sent |
| `passwordResetCodeHash` | varchar(255) | Yes | - | Hashed reset code (select: false) |
| `passwordResetExpiresAt` | timestamptz | Yes | - | Reset code expiry |
| `passwordResetAttempts` | int | No | `0` | Reset attempt counter |
| `passwordResetSentAt` | timestamptz | Yes | - | Last reset email sent |
| `googleId` | varchar(255) | Yes | - | Google OAuth ID (select: false) |
| `microsoftId` | varchar(255) | Yes | - | Microsoft OAuth ID (select: false) |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**UserStatus enum:** `ACTIVE`, `INACTIVE`, `SUSPENDED`

---

## Roles & Permissions

### Roles

**Controller:** `src/modules/roles/roles.controller.ts`  
**Base Path:** `/roles` (mounted at root, no module prefix)

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `GET` | `/roles` | List all roles | Bearer | None |
| `GET` | `/roles/:id` | Get a role by ID | Bearer | None |
| `POST` | `/roles` | Create a role | Bearer | None |
| `PATCH` | `/roles/:id` | Update a role | Bearer | None |
| `DELETE` | `/roles/:id` | Deactivate a role | Bearer | None |
| `POST` | `/users/:userId/roles` | Assign a role to a user | Bearer | None |
| `GET` | `/users/:userId/roles` | Get user's roles | Bearer | None |
| `DELETE` | `/users/:userId/roles/:roleId` | Remove a role from a user | Bearer | None |

**Role Entity** (`src/modules/roles/entities/role.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(100) | No | - | Role display name |
| `code` | varchar(100) | No | unique | Role code (e.g., `SUPER_ADMIN`) |
| `description` | text | Yes | - | Role description |
| `isSystem` | boolean | No | `false` | Protected system role |
| `isActive` | boolean | No | `true` | Whether role is active |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**UserRole Entity** (`src/modules/roles/entities/user-role.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `userId` | UUID | No | FK to users |
| `roleId` | UUID | No | FK to roles |
| `assignedBy` | UUID | Yes | User who granted the role |
| `assignedAt` | timestamptz | No | auto | Assignment timestamp |

### Permissions

**Entity:** `src/modules/permissions/entities/permission.entity.ts`

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(150) | No | - | Permission display name |
| `code` | varchar(150) | No | unique | Permission code (e.g., `students.create`) |
| `module` | varchar(100) | No | - | Module name |
| `description` | text | Yes | - | Permission description |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**RolePermission Entity** (`src/modules/permissions/entities/role-permission.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `roleId` | UUID | No | FK to roles |
| `permissionId` | UUID | No | FK to permissions |
| `dataScope` | enum | No | `OWN` | Data scope (OWN, ALL, etc.) |
| `assignedAt` | timestamptz | No | auto | Assignment timestamp |

**DataScope enum:** `OWN`, `ALL`, `TEAM`, `DEPARTMENT`

---

## Students

**Controller:** `src/modules/students/students.controller.ts`  
**Base Path:** `/students`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/students` | Register a new student | Bearer | `students.create` |
| `GET` | `/students` | List students (paginated, searchable) | Bearer | `students.read` |
| `GET` | `/students/:id` | Get a student by ID | Bearer | `students.read` |
| `PATCH` | `/students/:id` | Update a student profile | Bearer | `students.update` |
| `PATCH` | `/students/:id/deactivate` | Deactivate a student | Bearer | `students.update` |
| `DELETE` | `/students/:id` | Soft-delete a student | Bearer | `students.delete` |
| `PATCH` | `/students/:id/restore` | Restore a soft-deleted student | Bearer | `students.update` |

**Student Entity** (`src/modules/students/entities/student.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `studentCode` | varchar(30) | No | unique | Student code |
| `userId` | UUID | Yes | unique | FK to users (zero-or-one) |
| `firstName` | varchar(100) | No | - | First name |
| `lastName` | varchar(100) | No | - | Last name |
| `gender` | enum | Yes | - | StudentGender (MALE/FEMALE/OTHER) |
| `dateOfBirth` | date | Yes | - | Date of birth |
| `email` | varchar(255) | Yes | - | Email address |
| `phone` | varchar(30) | Yes | - | Phone number |
| `address` | text | Yes | - | Address |
| `organization` | varchar(200) | Yes | - | Organization |
| `position` | varchar(200) | Yes | - | Position/title |
| `registrationSource` | enum | No | `ADMIN` | StudentRegistrationSource |
| `isGuest` | boolean | No | `false` | Guest student flag |
| `guardianName` | varchar(200) | Yes | - | Guardian name |
| `guardianPhone` | varchar(30) | Yes | - | Guardian phone |
| `guardianRelationship` | varchar(50) | Yes | - | Guardian relationship |
| `status` | enum | No | `ACTIVE` | StudentStatus (ACTIVE/INACTIVE/SUSPENDED) |
| `notes` | text | Yes | - | Notes |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**StudentRegistrationSource enum:** `ADMIN`, `SELF`, `GUEST`, `IMPORT`

---

## Trainers

**Controller:** `src/modules/trainers/trainers.controller.ts`  
**Base Path:** `/trainers`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/trainers` | Register a new trainer | Bearer | `trainers.create` |
| `GET` | `/trainers` | List trainers (paginated, searchable) | Bearer | `trainers.read` |
| `GET` | `/trainers/me` | Get current trainer profile | Bearer | `trainers.read` |
| `GET` | `/trainers/:id` | Get a trainer by ID | Bearer | `trainers.read` |
| `PATCH` | `/trainers/me` | Update current trainer profile | Bearer | `trainers.update` |
| `PATCH` | `/trainers/:id` | Update a trainer profile | Bearer | `trainers.update` |
| `PATCH` | `/trainers/:id/deactivate` | Deactivate a trainer | Bearer | `trainers.update` |
| `DELETE` | `/trainers/:id` | Soft-delete a trainer | Bearer | `trainers.delete` |
| `PATCH` | `/trainers/:id/restore` | Restore a soft-deleted trainer | Bearer | `trainers.update` |

**Trainer Entity** (`src/modules/trainers/entities/trainer.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `trainerCode` | varchar(30) | No | unique | Trainer code |
| `userId` | UUID | Yes | unique | FK to users |
| `firstName` | varchar(100) | No | - | First name |
| `lastName` | varchar(100) | No | - | Last name |
| `gender` | enum | Yes | - | StudentGender |
| `dateOfBirth` | date | Yes | - | Date of birth |
| `email` | varchar(255) | Yes | - | Email address |
| `phone` | varchar(30) | Yes | - | Phone number |
| `address` | text | Yes | - | Address |
| `qualification` | varchar(200) | Yes | - | Qualification |
| `specialization` | varchar(255) | Yes | - | Specialization |
| `experienceYears` | smallint | No | `0` | Years of experience |
| `bio` | text | Yes | - | Biography |
| `employmentType` | enum | No | `FULL_TIME` | TrainerEmploymentType |
| `hireDate` | date | Yes | - | Hire date |
| `status` | enum | No | `ACTIVE` | TrainerStatus (ACTIVE/INACTIVE/SUSPENDED) |
| `notes` | text | Yes | - | Notes |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**TrainerEmploymentType enum:** `FULL_TIME`, `PART_TIME`, `VISITING`, `CONTRACT`

---

## Courses

**Controller:** `src/modules/courses/courses.controller.ts`  
**Base Path:** `/courses`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/courses` | Create a new course | Bearer | `courses.create` |
| `GET` | `/courses` | List courses (paginated, searchable) | Bearer | `courses.read` |
| `GET` | `/courses/:id` | Get a course by ID | Bearer | `courses.read` |
| `PATCH` | `/courses/:id` | Update a course | Bearer | `courses.update` |
| `PATCH` | `/courses/:id/publish` | Publish a draft course | Bearer | `courses.publish` |
| `PATCH` | `/courses/:id/archive` | Archive a course | Bearer | `courses.archive` |
| `DELETE` | `/courses/:id` | Soft-delete a course | Bearer | `courses.delete` |

**Course Entity** (`src/modules/courses/entities/course.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `courseCode` | varchar(30) | No | unique | Course code |
| `categoryId` | UUID | No | FK to course_categories |
| `title` | varchar(200) | No | - | Course title |
| `slug` | varchar(220) | No | unique | URL slug |
| `shortDescription` | varchar(500) | Yes | - | Short description |
| `description` | text | Yes | - | Full description |
| `learningObjectives` | jsonb (string[]) | Yes | - | Learning objectives array |
| `level` | enum | No | `BEGINNER` | CourseLevel |
| `learningMode` | enum | Yes | - | LearningMode |
| `durationHours` | smallint | No | - | Duration in hours |
| `price` | numeric(12,2) | No | `0` | Standard price (string) |
| `currency` | varchar(3) | No | `USD` | CourseCurrency |
| `thumbnailUrl` | text | Yes | - | Thumbnail image URL |
| `status` | enum | No | `DRAFT` | CourseStatus (DRAFT/PUBLISHED/ARCHIVED) |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**CourseLevel enum:** `BEGINNER`, `INTERMEDIATE`, `ADVANCED`

**CourseStatus enum:** `DRAFT`, `PUBLISHED`, `ARCHIVED`

**CourseCurrency enum:** `USD`, `KHR`, `THB`

---

## Course Categories

**Controller:** `src/modules/courses/course-categories.controller.ts`  
**Base Path:** `/course-categories`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/course-categories` | Create a course category | Bearer | None |
| `GET` | `/course-categories` | List course categories | Bearer | None |
| `GET` | `/course-categories/:id` | Get a category by ID | Bearer | None |
| `PATCH` | `/course-categories/:id` | Update a category | Bearer | None |
| `DELETE` | `/course-categories/:id` | Deactivate a category | Bearer | None |

**CourseCategory Entity** (`src/modules/courses/entities/course-category.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(100) | No | unique | Category name |
| `code` | varchar(50) | No | unique | Category code |
| `description` | text | Yes | - | Description |
| `isActive` | boolean | No | `true` | Whether category is active |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

---

## Batches

**Controller:** `src/modules/batches/batches.controller.ts`  
**Base Path:** `/batches`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/batches` | Create a batch for a published course | Bearer | `batches.create` |
| `GET` | `/batches` | List batches (paginated, searchable) | Bearer | `batches.read` |
| `GET` | `/batches/:id` | Get a batch by ID | Bearer | `batches.read` |
| `PATCH` | `/batches/:id` | Update a batch | Bearer | `batches.update` |
| `PATCH` | `/batches/:id/status` | Change batch status | Bearer | `batches.change_status` |
| `DELETE` | `/batches/:id` | Soft-delete a batch | Bearer | `batches.delete` |

**Batch Entity** (`src/modules/batches/entities/batch.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `batchCode` | varchar(40) | No | unique | Batch code |
| `courseId` | UUID | No | FK to courses |
| `name` | varchar(150) | No | - | Batch name |
| `description` | text | Yes | - | Description |
| `startDate` | date | No | - | Batch start date |
| `endDate` | date | No | - | Batch end date |
| `enrollmentStartDate` | date | No | - | Enrollment window start |
| `enrollmentEndDate` | date | No | - | Enrollment window end |
| `capacity` | smallint | No | - | Maximum students |
| `price` | numeric(12,2) | Yes | - | Price override (string) |
| `currency` | varchar(3) | No | `USD` | Currency |
| `status` | enum | No | `DRAFT` | BatchStatus |
| `isPubliclyAvailable` | boolean | No | `true` | Public availability flag |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**BatchStatus enum:** `DRAFT`, `ENROLLMENT_OPEN`, `ONGOING`, `COMPLETED`, `CANCELLED`, `ARCHIVED`

**Related Batch Entities:**
- `BatchTrainer` - id, batchId, trainerId, createdAt
- `BatchSchedule` - id, batchId, dayOfWeek, startTime, endTime, room, createdAt
- `BatchStatusHistory` - id, batchId, status, reason, changedBy, changedAt

---

## Enrollments

**Controller:** `src/modules/enrollments/enrollments.controller.ts`  
**Base Path:** `/enrollments`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/enrollments` | Create an enrollment | Bearer | `enrollments.create` |
| `GET` | `/enrollments` | List enrollments (paginated, searchable) | Bearer | `enrollments.read` |
| `GET` | `/enrollments/:id` | Get an enrollment by ID | Bearer | `enrollments.read` |
| `PATCH` | `/enrollments/:id` | Update enrollment notes | Bearer | `enrollments.update` |
| `PATCH` | `/enrollments/:id/status` | Change enrollment status | Bearer | `enrollments.change_status` |
| `DELETE` | `/enrollments/:id` | Soft-delete a cancelled enrollment | Bearer | `enrollments.delete` |

**Enrollment Entity** (`src/modules/enrollments/entities/enrollment.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `enrollmentNumber` | varchar(50) | No | unique | Enrollment number |
| `studentId` | UUID | No | FK to students |
| `batchId` | UUID | No | FK to batches |
| `source` | enum | No | `ADMIN` | EnrollmentSource |
| `status` | enum | No | `PENDING` | EnrollmentStatus |
| `basePrice` | numeric(12,2) | No | - | Base price snapshot (string) |
| `discountAmount` | numeric(12,2) | No | `0.00` | Discount amount (string) |
| `finalPrice` | numeric(12,2) | No | - | Final price (string) |
| `currency` | varchar(3) | No | - | Currency code |
| `publicReference` | varchar(100) | Yes | - | Public lookup reference |
| `enrolledAt` | timestamptz | No | `CURRENT_TIMESTAMP` | Enrollment timestamp |
| `confirmedAt` | timestamptz | Yes | - | Confirmation timestamp |
| `cancelledAt` | timestamptz | Yes | - | Cancellation timestamp |
| `notes` | text | Yes | - | Notes |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**EnrollmentStatus enum:** `PENDING`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `CANCELLED`, `REFUNDED`, `EXPIRED`

**EnrollmentSource enum:** `ADMIN`, `SELF`, `GUEST`, `STAFF`

**EnrollmentStatusHistory Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `enrollmentId` | UUID | No | FK to enrollments |
| `status` | enum | No | New status |
| `reason` | text | Yes | - | Change reason |
| `changedBy` | UUID | Yes | - | User who made the change |
| `changedAt` | timestamptz | No | auto | Change timestamp |

---

## Payments

**Controller:** `src/modules/payments/payments.controller.ts`  
**Base Path:** `/payments`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/payments` | Record a payment against an enrollment | Bearer | `payments.create` |
| `GET` | `/payments` | List payments (paginated, searchable) | Bearer | `payments.read` |
| `GET` | `/payments/balance/:enrollmentId` | Calculate outstanding balance | Bearer | `payments.read` |
| `GET` | `/payments/:id` | Get a payment by ID | Bearer | `payments.read` |
| `PATCH` | `/payments/:id/verify` | Verify a pending/processing payment | Bearer | `payments.verify` |
| `PATCH` | `/payments/:id/reject` | Reject a pending/processing payment | Bearer | `payments.verify` |
| `POST` | `/payments/bakong/qr` | Generate Bakong KHQR code | Bearer | `payments.create` |
| `POST` | `/payments/bakong/simulate-webhook` | Simulate Bakong webhook (dev/test) | Bearer | `payments.create` |
| `GET` | `/payments/:id/status` | Get payment status for polling | Bearer | `payments.read` |
| `GET` | `/payments/bakong/:paymentId/check-status` | Check Bakong payment by MD5 | Bearer | `payments.read` |

**Payment Entity** (`src/modules/payments/entities/payment.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `paymentNumber` | varchar(50) | No | unique | Payment number |
| `receiptNumber` | varchar(50) | Yes | unique | Receipt number (deprecated) |
| `enrollmentId` | UUID | Yes | FK to enrollments |
| `studentId` | UUID | Yes | FK to students |
| `invoiceId` | UUID | Yes | FK to invoices |
| `amount` | numeric(12,2) | No | - | Payment amount (string) |
| `currency` | varchar(3) | No | - | Currency code |
| `method` | enum | No | - | PaymentMethod |
| `provider` | enum | No | `MANUAL` | PaymentProvider |
| `status` | enum | No | `PENDING` | PaymentStatus |
| `transactionReference` | varchar(150) | Yes | - | Provider transaction reference |
| `bakongMd5` | varchar(255) | Yes | - | Bakong MD5 hash |
| `expiresAt` | timestamptz | Yes | - | QR expiration |
| `paidAt` | timestamptz | Yes | - | Payment confirmation time |
| `transactionHash` | varchar(255) | Yes | - | Bakong transaction hash |
| `receiverAccountId` | varchar(255) | Yes | - | Bakong receiver account |
| `proofUrl` | text | Yes | - | Proof of payment URL |
| `notes` | text | Yes | - | Notes |
| `idempotencyKey` | varchar(100) | Yes | - | Idempotency key |
| `receivedAt` | timestamptz | Yes | - | Payment received time |
| `verifiedAt` | timestamptz | Yes | - | Verification time |
| `verifiedBy` | UUID | Yes | FK to users | Verifier user ID |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**PaymentMethod enum:** `CASH`, `BANK_TRANSFER`, `KHQR`, `MOBILE_BANKING`, `CARD`

**PaymentProvider enum:** `MANUAL`, `ABA_PAYWAY`, `BAKONG`

**PaymentStatus enum:** `PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `EXPIRED`, `CANCELLED`, `REFUNDED`

**PaymentStatusHistory Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `paymentId` | UUID | No | FK to payments |
| `status` | enum | No | New status |
| `reason` | text | Yes | - | Change reason |
| `changedBy` | UUID | Yes | - | User who made the change |
| `changedAt` | timestamptz | No | auto | Change timestamp |

---

## Refunds

**Controller:** `src/modules/payments/refunds.controller.ts`  
**Base Path:** `/payments` (refund routes nested under payments)

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/payments/:paymentId/refunds` | Request a partial refund | Bearer | `refunds.create` |
| `PATCH` | `/payments/refunds/:refundId/approve` | Approve a pending refund | Bearer | `refunds.approve` |
| `PATCH` | `/payments/refunds/:refundId/reject` | Reject a pending refund | Bearer | `refunds.approve` |
| `PATCH` | `/payments/refunds/:refundId/process` | Move approved refund to processing | Bearer | `refunds.process` |
| `PATCH` | `/payments/refunds/:refundId/complete` | Complete a processing refund | Bearer | `refunds.process` |

**PaymentRefund Entity** (`src/modules/payments/entities/payment-refund.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `refundNumber` | varchar(50) | No | unique | Refund number |
| `paymentId` | UUID | No | FK to payments |
| `amount` | numeric(12,2) | No | - | Refund amount (string) |
| `reason` | text | No | - | Refund reason |
| `status` | enum | No | `PENDING` | RefundStatus |
| `transactionReference` | varchar(150) | Yes | - | Provider transaction reference |
| `requestedBy` | UUID | No | FK to users | Requesting user ID |
| `approvedBy` | UUID | Yes | FK to users | Approving user ID |
| `processedAt` | timestamptz | Yes | - | Processing timestamp |
| `createdAt` | timestamptz | No | auto | Creation timestamp |

**RefundStatus enum:** `PENDING`, `APPROVED`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `REJECTED`

---

## Promotions

**Controller:** `src/modules/promotions/promotions.controller.ts`  
**Base Path:** `/promotions`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/promotions/preview` | Preview enrollment price with discount | Bearer | `enrollments.create` |
| `POST` | `/promotions` | Create a promotion | Bearer | `promotions.create` |
| `GET` | `/promotions` | List promotions (paginated, searchable) | Bearer | `promotions.read` |
| `GET` | `/promotions/usage-overview` | Get usage statistics | Bearer | `promotions.reports.read` |
| `GET` | `/promotions/:id` | Get a promotion by ID | Bearer | `promotions.read` |
| `GET` | `/promotions/:id/usage-summary` | Get usage summary for one promotion | Bearer | `promotions.usage.read` |
| `GET` | `/promotions/:id/usages` | Get paginated redemption history | Bearer | `promotions.usage.read` |
| `GET` | `/promotions/:id/remaining-capacity` | Get remaining capacity | Bearer | `promotions.usage.read` |
| `GET` | `/promotions/:id/export` | Export usage history as CSV | Bearer | `promotions.usage.export` |
| `PATCH` | `/promotions/:id` | Update a promotion | Bearer | `promotions.update` |
| `POST` | `/promotions/:id/activate` | Activate a promotion | Bearer | `promotions.activate` |
| `POST` | `/promotions/:id/disable` | Disable a promotion | Bearer | `promotions.disable` |

**Promotion Entity** (`src/modules/promotions/entities/promotion.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(150) | No | - | Promotion name |
| `code` | varchar(50) | Yes | unique | Promotion code |
| `description` | text | Yes | - | Description |
| `type` | enum | No | - | PromotionType |
| `discountType` | enum | No | - | DiscountType |
| `discountValue` | numeric(12,2) | Yes | - | Discount value (string) |
| `currency` | varchar(3) | No | `USD` | Currency |
| `startAt` | timestamptz | No | - | Start date |
| `endAt` | timestamptz | No | - | End date |
| `minQuantity` | int | Yes | - | Minimum quantity |
| `minOrderAmount` | numeric(12,2) | Yes | - | Minimum order amount |
| `maxDiscountAmount` | numeric(12,2) | Yes | - | Maximum discount cap |
| `usageLimit` | int | Yes | - | Total usage limit |
| `usageLimitPerUser` | int | Yes | - | Per-user usage limit |
| `buyQuantity` | int | Yes | - | BOGO: buy quantity |
| `freeQuantity` | int | Yes | - | BOGO: free quantity |
| `priority` | int | No | `0` | Promotion priority |
| `status` | enum | No | `DRAFT` | PromotionStatus |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**PromotionType enum:** `PERCENTAGE`, `FIXED_AMOUNT`, `BOGO`, `GROUP`, `EARLY_BIRD`, `REFERRAL`

**PromotionStatus enum:** `DRAFT`, `ACTIVE`, `DISABLED`, `EXPIRED`

**DiscountType enum:** `PERCENTAGE`, `FIXED_AMOUNT`

**Related Promotion Entities:**
- `PromotionCourse` - id, promotionId, courseId
- `PromotionCategory` - id, promotionId, categoryId
- `PromotionBatch` - id, promotionId, batchId
- `PromotionGroupTier` - id, promotionId, minParticipants, discountValue
- `PromotionUsage` - id, promotionId, enrollmentId, userId, discountAmount, usedAt
- `EnrollmentDiscountSnapshot` - id, enrollmentId, promotionId, discountAmount, finalPrice

---

## Invoices

**Controller:** `src/modules/invoices/invoices.controller.ts`  
**Base Path:** `/invoices`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/invoices` | Create and issue an invoice | Bearer | `invoices.create` |
| `GET` | `/invoices` | List invoices (paginated, filtered) | Bearer | `invoices.read` |
| `GET` | `/invoices/:id/pdf` | Download invoice PDF | Bearer | `invoices.read` |
| `GET` | `/invoices/:id` | Get an invoice with items | Bearer | `invoices.read` |
| `POST` | `/invoices/:id/void` | Void an invoice | Bearer | `invoices.void` |

**Invoice Entity** (`src/modules/invoices/entities/invoice.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `invoiceNumber` | varchar(50) | No | unique | Invoice number |
| `enrollmentId` | UUID | No | FK to enrollments |
| `studentId` | UUID | No | FK to students |
| `status` | enum | No | InvoiceStatus |
| `subtotal` | numeric(12,2) | No | - | Subtotal amount |
| `taxAmount` | numeric(12,2) | No | `0` | Tax amount |
| `discountAmount` | numeric(12,2) | No | `0` | Discount amount |
| `totalAmount` | numeric(12,2) | No | - | Total amount |
| `currency` | varchar(3) | No | - | Currency code |
| `issuedAt` | timestamptz | No | - | Issue timestamp |
| `dueAt` | timestamptz | Yes | - | Due date |
| `voidedAt` | timestamptz | Yes | - | Void timestamp |
| `voidReason` | text | Yes | - | Void reason |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**InvoiceStatus enum:** `DRAFT`, `ISSUED`, `PAID`, `PARTIALLY_PAID`, `VOIDED`, `OVERDUE`

**InvoiceItem Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `invoiceId` | UUID | No | FK to invoices |
| `description` | varchar(255) | No | - | Item description |
| `quantity` | int | No | - | Quantity |
| `unitPrice` | numeric(12,2) | No | - | Unit price |
| `totalPrice` | numeric(12,2) | No | - | Total price |

---

## Subscriptions

**Controller:** `src/modules/subscriptions/subscriptions.controller.ts`  
**Base Path:** `/subscriptions`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/subscriptions/subscribe` | Subscribe authenticated student to a plan | Bearer | `subscriptions.create` |
| `POST` | `/subscriptions/admin/subscribe` | Subscribe a student on their behalf | Bearer | `subscriptions.create` |
| `GET` | `/subscriptions` | List subscriptions | Bearer | `subscriptions.read` |
| `GET` | `/subscriptions/:id` | Get a subscription by ID | Bearer | `subscriptions.read` |
| `GET` | `/subscriptions/:id/billing-cycles` | List billing cycles | Bearer | `subscriptions.read` |
| `PATCH` | `/subscriptions/:id/cancel` | Cancel a subscription | Bearer | `subscriptions.cancel` |
| `POST` | `/subscriptions/:id/retry-payment` | Retry payment for outstanding invoice | Bearer | `subscriptions.retry_payment` |
| `PATCH` | `/subscriptions/:id/pause` | Pause a subscription | Bearer | `subscriptions.manage` |
| `PATCH` | `/subscriptions/:id/resume` | Resume a subscription | Bearer | `subscriptions.manage` |

**Subscription Entity** (`src/modules/subscriptions/entities/subscription.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `subscriptionNumber` | varchar(50) | No | unique | Subscription number |
| `studentId` | UUID | No | FK to students |
| `planId` | UUID | No | FK to subscription_plans |
| `status` | enum | No | `PENDING_PAYMENT` | SubscriptionStatus |
| `planName` | varchar(150) | No | - | Snapshot of plan name |
| `billingInterval` | enum | No | - | BillingInterval |
| `intervalCount` | int | No | `1` | Interval multiplier |
| `price` | numeric(12,2) | No | - | Price snapshot (string) |
| `currency` | varchar(3) | No | - | Currency code |
| `trialEndsAt` | timestamptz | Yes | - | Trial end date |
| `currentPeriodStart` | timestamptz | Yes | - | Current period start |
| `currentPeriodEnd` | timestamptz | Yes | - | Current period end |
| `nextBillingAt` | timestamptz | Yes | - | Next billing date |
| `cancelAtPeriodEnd` | boolean | No | `false` | Cancel at period end |
| `cancelledAt` | timestamptz | Yes | - | Cancellation timestamp |
| `cancellationReason` | text | Yes | - | Cancellation reason |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**SubscriptionStatus enum:** `PENDING_PAYMENT`, `ACTIVE`, `PAST_DUE`, `PAUSED`, `CANCELLED`, `EXPIRED`

**BillingInterval enum:** `MONTHLY`, `QUARTERLY`, `YEARLY`

**SubscriptionPlan Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(150) | No | - | Plan name |
| `code` | varchar(50) | No | unique | Plan code |
| `description` | text | Yes | - | Description |
| `price` | numeric(12,2) | No | - | Plan price |
| `currency` | varchar(3) | No | - | Currency |
| `billingInterval` | enum | No | - | Billing interval |
| `intervalCount` | int | No | `1` | Interval count |
| `trialDays` | int | No | `0` | Trial days |
| `isActive` | boolean | No | `true` | Whether plan is active |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

---

## Memberships

**Controller:** `src/modules/memberships/memberships.controller.ts`  
**Base Path:** `/memberships`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/memberships/purchase` | Purchase a membership | Bearer | `memberships.purchase` |
| `POST` | `/memberships/admin/purchase` | Purchase on behalf of a student | Bearer | `memberships.purchase` |
| `GET` | `/memberships` | List memberships | Bearer | `memberships.read` |
| `GET` | `/memberships/:id` | Get a membership by ID | Bearer | `memberships.read` |
| `PATCH` | `/memberships/:id/cancel` | Cancel a membership | Bearer | `memberships.cancel` |
| `POST` | `/memberships/:id/renew` | Renew a membership | Bearer | `memberships.renew` |

**StudentMembership Entity** (`src/modules/memberships/entities/student-membership.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `studentId` | UUID | No | FK to students |
| `planId` | UUID | No | FK to membership_plans |
| `status` | enum | No | - | Membership status |
| `startDate` | timestamptz | No | - | Start date |
| `endDate` | timestamptz | No | - | End date |
| `autoRenew` | boolean | No | `false` | Auto-renew flag |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**MembershipPlan Entity** (`src/modules/memberships/entities/membership-plan.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `name` | varchar(150) | No | - | Plan name |
| `code` | varchar(50) | No | unique | Plan code |
| `price` | numeric(12,2) | No | - | Plan price |
| `currency` | varchar(3) | No | - | Currency |
| `durationDays` | int | No | - | Duration in days |
| `isActive` | boolean | No | `true` | Whether plan is active |

**MembershipBenefit Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `planId` | UUID | No | FK to membership_plans |
| `title` | varchar(200) | No | - | Benefit title |
| `description` | text | Yes | - | Benefit description |

---

## LMS - Learning Modules

**Controller:** `src/modules/lms/controllers/learning-modules.controller.ts`  
**Base Path:** `/courses/:courseId/learning-modules` and `/learning-modules/:id`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/courses/:courseId/learning-modules` | Create a learning module | Bearer | `lms.module.create` |
| `GET` | `/courses/:courseId/learning-modules` | List learning modules | Bearer | `lms.module.read` |
| `GET` | `/learning-modules/:id` | Get a learning module | Bearer | `lms.module.read` |
| `PATCH` | `/learning-modules/:id` | Update a learning module | Bearer | `lms.module.update` |
| `PATCH` | `/courses/:courseId/learning-modules/reorder` | Reorder modules | Bearer | `lms.module.reorder` |
| `PATCH` | `/learning-modules/:id/publish` | Publish a module | Bearer | `lms.module.publish` |
| `PATCH` | `/learning-modules/:id/archive` | Archive a module | Bearer | `lms.module.archive` |

**LearningModule Entity** (`src/modules/lms/entities/learning-module.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `courseId` | UUID | No | FK to courses |
| `title` | varchar(200) | No | - | Module title |
| `description` | text | Yes | - | Description |
| `displayOrder` | int | No | - | Display order |
| `status` | enum | No | - | LearningModuleStatus |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**LearningModuleStatus enum:** `DRAFT`, `PUBLISHED`, `ARCHIVED`

---

## LMS - Lessons

**Controller:** `src/modules/lms/controllers/lessons.controller.ts`  
**Base Path:** `/learning-modules/:moduleId/lessons` and `/lessons/:id`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/learning-modules/:moduleId/lessons` | Create a lesson | Bearer | `lms.lesson.create` |
| `GET` | `/learning-modules/:moduleId/lessons` | List lessons | Bearer | `lms.lesson.read` |
| `GET` | `/lessons/:id` | Get a lesson | Bearer | `lms.lesson.read` |
| `PATCH` | `/lessons/:id` | Update a lesson | Bearer | `lms.lesson.update` |
| `PATCH` | `/learning-modules/:moduleId/lessons/reorder` | Reorder lessons | Bearer | `lms.lesson.reorder` |
| `PATCH` | `/lessons/:id/publish` | Publish a lesson | Bearer | `lms.lesson.publish` |
| `PATCH` | `/lessons/:id/archive` | Archive a lesson | Bearer | `lms.lesson.archive` |

**Lesson Entity** (`src/modules/lms/entities/lesson.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `moduleId` | UUID | No | FK to learning_modules |
| `title` | varchar(200) | No | - | Lesson title |
| `description` | text | Yes | - | Description |
| `content` | text | Yes | - | Lesson content |
| `lessonType` | enum | No | - | LessonType |
| `displayOrder` | int | No | - | Display order |
| `durationMinutes` | int | Yes | - | Duration in minutes |
| `status` | enum | No | - | LessonStatus |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**LessonType enum:** `TEXT`, `VIDEO`, `QUIZ`, `ASSIGNMENT`, `LIVE`

**LessonStatus enum:** `DRAFT`, `PUBLISHED`, `ARCHIVED`

---

## LMS - Learning Materials

**Controller:** `src/modules/lms/controllers/learning-materials.controller.ts`  
**Base Path:** `/lessons/:lessonId/materials` and `/learning-materials/:id`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/lessons/:lessonId/materials/upload` | Upload a file material | Bearer | `lms.material.create` |
| `POST` | `/lessons/:lessonId/materials/link` | Create a link material | Bearer | `lms.material.create` |
| `GET` | `/lessons/:lessonId/materials` | List materials for a lesson | Bearer | `lms.material.read` |
| `PATCH` | `/learning-materials/:id` | Update a material | Bearer | `lms.material.update` |
| `GET` | `/learning-materials/:id/download` | Get download URL | Bearer | `lms.material.download` |

**LearningMaterial Entity** (`src/modules/lms/entities/learning-material.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `lessonId` | UUID | No | FK to lessons |
| `title` | varchar(200) | No | - | Material title |
| `description` | text | Yes | - | Description |
| `type` | enum | No | - | LearningMaterialType |
| `fileUrl` | text | Yes | - | File storage URL |
| `fileName` | varchar(255) | Yes | - | Original filename |
| `fileSize` | int | Yes | - | File size in bytes |
| `mimeType` | varchar(100) | Yes | - | MIME type |
| `linkUrl` | text | Yes | - | External link URL |
| `displayOrder` | int | No | - | Display order |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**LearningMaterialType enum:** `FILE`, `LINK`, `EMBED`

---

## LMS - Quizzes

**Controller:** `src/modules/lms/quizzes/quizzes.controller.ts`  
**Base Path:** `/quizzes`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/quizzes` | Create a draft quiz | Bearer | `quiz.create` |
| `GET` | `/quizzes` | List quizzes | Bearer | `quiz.read` |
| `GET` | `/quizzes/:id` | Get a quiz | Bearer | `quiz.read` |
| `PATCH` | `/quizzes/:id` | Update a draft quiz | Bearer | `quiz.update` |
| `POST` | `/quizzes/:id/publish` | Publish a quiz | Bearer | `quiz.publish` |
| `POST` | `/quizzes/:id/close` | Close a published quiz | Bearer | `quiz.close` |
| `GET` | `/quizzes/:id/question-bank` | List question bank | Bearer | `quiz.question.read` |
| `POST` | `/quizzes/:id/question-bank` | Create a question | Bearer | `quiz.question.create` |
| `PATCH` | `/quizzes/:id/question-bank/:questionId` | Update a question | Bearer | `quiz.question.update` |
| `DELETE` | `/quizzes/:id/question-bank/:questionId` | Delete a question | Bearer | `quiz.question.delete` |
| `GET` | `/quizzes/:id/questions` | List mapped questions | Bearer | `quiz.question.read` |
| `POST` | `/quizzes/:id/questions` | Add questions to quiz | Bearer | `quiz.question.create` |
| `DELETE` | `/quizzes/:id/questions/:questionId` | Remove question from quiz | Bearer | `quiz.question.delete` |
| `GET` | `/quizzes/:id/availability` | Check quiz availability | Bearer | `quiz.attempt.start` |
| `POST` | `/quizzes/:id/attempts` | Start/resume an attempt | Bearer | `quiz.attempt.start` |
| `PUT` | `/attempts/:attemptId/answers` | Save an answer | Bearer | `quiz.attempt.submit` |
| `POST` | `/attempts/:attemptId/submit` | Submit an attempt | Bearer | `quiz.attempt.submit` |
| `POST` | `/attempts/:attemptId/grade-objective` | Grade objective answers | Bearer | `quiz.result.grade` |
| `POST` | `/answers/:answerId/grade` | Grade an essay answer | Bearer | `quiz.result.grade` |
| `POST` | `/attempts/:attemptId/publish-result` | Publish attempt result | Bearer | `quiz.result.publish` |
| `POST` | `/:quizId/publish-all-results` | Publish all results | Bearer | `quiz.result.publish` |
| `GET` | `/attempts/:attemptId/my-result` | View own result | Bearer | `quiz.result.read` |
| `GET` | `/attempts/:attemptId/review` | Review own attempt | Bearer | `quiz.result.read` |
| `GET` | `/:quizId/attempts` | List attempts for a quiz | Bearer | `quiz.attempt.read` |

**Quiz Entity** (`src/modules/lms/entities/quiz.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `lessonId` | UUID | No | FK to lessons |
| `title` | varchar(200) | No | - | Quiz title |
| `description` | text | Yes | - | Description |
| `timeLimitMinutes` | int | Yes | - | Time limit |
| `passingScore` | numeric(5,2) | No | - | Passing score |
| `maxAttempts` | int | No | `1` | Maximum attempts |
| `status` | enum | No | - | QuizStatus |
| `shuffleQuestions` | boolean | No | `false` | Shuffle questions |
| `showAnswersAfterSubmit` | boolean | No | `false` | Show answers after submit |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**QuizStatus enum:** `DRAFT`, `PUBLISHED`, `CLOSED`, `ARCHIVED`

**QuizQuestion Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `quizId` | UUID | No | FK to quizzes |
| `questionText` | text | No | - | Question text |
| `questionType` | enum | No | - | QuizQuestionType |
| `points` | numeric(5,2) | No | - | Points |
| `displayOrder` | int | No | - | Display order |
| `createdAt` | timestamptz | No | auto | Creation timestamp |

**QuizQuestionType enum:** `MULTIPLE_CHOICE`, `TRUE_FALSE`, `SHORT_ANSWER`, `ESSAY`

**QuizAttempt Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `quizId` | UUID | No | FK to quizzes |
| `studentId` | UUID | No | FK to students |
| `status` | enum | No | - | QuizAttemptStatus |
| `startedAt` | timestamptz | No | - | Start time |
| `submittedAt` | timestamptz | Yes | - | Submit time |
| `score` | numeric(5,2) | Yes | - | Final score |
| `passed` | boolean | Yes | - | Passed flag |
| `createdAt` | timestamptz | No | auto | Creation timestamp |

**QuizAttemptStatus enum:** `IN_PROGRESS`, `SUBMITTED`, `GRADED`, `PUBLISHED`, `EXPIRED`

---

## LMS - Learning Progress

**Controller:** `src/modules/lms/controllers/learning-progress.controller.ts`  
**Base Path:** `/lessons/:lessonId/progress` and `/lms-progress/...`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/lessons/:lessonId/progress/start` | Start a lesson | Bearer | `lms.progress.start` |
| `GET` | `/lessons/:lessonId/progress` | Get lesson progress | Bearer | `lms.progress.read` |
| `PATCH` | `/lessons/:lessonId/progress/complete` | Complete a text lesson | Bearer | `lms.progress.complete` |
| `POST` | `/lesson-videos/:videoId/progress/heartbeat` | Update video progress | Bearer | `lms.progress.video.update` |
| `GET` | `/lms-progress/my-progress/modules/:moduleId` | Get module progress | Bearer | `lms.progress.read` |
| `GET` | `/lms-progress/my-progress/courses/:courseId` | Get course progress | Bearer | `lms.progress.read` |
| `GET` | `/lms-progress/my-progress` | Get progress overview | Bearer | `lms.progress.read` |
| `GET` | `/lms-progress/students/:studentId` | Get student progress report | Bearer | `lms.progress.report` |

**LessonProgress Entity** (`src/modules/lms/entities/lesson-progress.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `lessonId` | UUID | No | FK to lessons |
| `studentId` | UUID | No | FK to students |
| `status` | enum | No | - | LessonProgressStatus |
| `startedAt` | timestamptz | No | - | Start time |
| `completedAt` | timestamptz | Yes | - | Completion time |
| `timeSpentSeconds` | int | No | `0` | Time spent |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**LessonProgressStatus enum:** `STARTED`, `IN_PROGRESS`, `COMPLETED`, `SKIPPED`

---

## LMS - Assignments

**Controller:** `src/modules/lms/assignments/assignments.controller.ts`  
**Base Path:** `/assignments`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/assignments` | Create an assignment | Bearer | None |
| `GET` | `/assignments` | List assignments | Bearer | None |
| `GET` | `/assignments/:id` | Get an assignment | Bearer | None |
| `PATCH` | `/assignments/:id` | Update an assignment | Bearer | None |
| `POST` | `/assignments/:id/submit` | Submit an assignment | Bearer | None |
| `PATCH` | `/assignments/:id/grade` | Grade an assignment | Bearer | None |

**Assignment Entity** (`src/modules/lms/entities/assignment.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `lessonId` | UUID | No | FK to lessons |
| `title` | varchar(200) | No | - | Assignment title |
| `description` | text | Yes | - | Description |
| `instructions` | text | Yes | - | Instructions |
| `dueAt` | timestamptz | Yes | - | Due date |
| `maxScore` | numeric(5,2) | No | - | Maximum score |
| `status` | enum | No | - | AssignmentStatus |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**AssignmentStatus enum:** `DRAFT`, `PUBLISHED`, `CLOSED`, `ARCHIVED`

---

## LMS - Lesson Videos

**Controller:** `src/modules/lms/controllers/lesson-videos.controller.ts`  
**Base Path:** `/lesson-videos`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/lesson-videos` | Upload a lesson video | Bearer | None |
| `GET` | `/lesson-videos` | List lesson videos | Bearer | None |
| `GET` | `/lesson-videos/:id` | Get a video | Bearer | None |
| `PATCH` | `/lesson-videos/:id` | Update a video | Bearer | None |

**LessonVideo Entity** (`src/modules/lms/entities/lesson-video.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `lessonId` | UUID | No | FK to lessons |
| `videoUrl` | text | No | - | Video URL |
| `thumbnailUrl` | text | Yes | - | Thumbnail URL |
| `durationSeconds` | int | Yes | - | Duration in seconds |
| `fileSize` | bigint | Yes | - | File size in bytes |
| `processingStatus` | enum | No | - | VideoProcessingStatus |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**VideoProcessingStatus enum:** `PENDING`, `PROCESSING`, `READY`, `FAILED`

---

## Certificates

**Controller:** `src/modules/certificates/controllers/certificate-issuance-requests.controller.ts`  
**Base Path:** `/certificates/issuance-requests`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/certificates/issuance-requests` | Submit issuance request | Bearer | `certificates.requests.create` |
| `GET` | `/certificates/issuance-requests` | List requests | Bearer | `certificates.requests.read` |
| `GET` | `/certificates/issuance-requests/:id` | Get request details | Bearer | `certificates.requests.read` |
| `PATCH` | `/certificates/issuance-requests/:id/approve` | Approve request | Bearer | `certificates.requests.approve` |
| `PATCH` | `/certificates/issuance-requests/:id/reject` | Reject request | Bearer | `certificates.requests.reject` |
| `PATCH` | `/certificates/issuance-requests/:id/issue` | Issue certificate | Bearer | `certificates.issue` |

**StudentCertificate Entity** (`src/modules/certificates/entities/student-certificate.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `studentId` | UUID | No | FK to students |
| `courseId` | UUID | No | FK to courses |
| `certificateNumber` | varchar(50) | No | unique | Certificate number |
| `issuedAt` | timestamptz | No | - | Issue date |
| `pdfUrl` | text | Yes | - | PDF URL |
| `verificationCode` | varchar(100) | No | unique | Verification code |
| `createdAt` | timestamptz | No | auto | Creation timestamp |

---

## Settings

**Controller:** `src/modules/settings/settings.controller.ts`  
**Base Path:** `/settings`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/settings` | Create a system setting | Bearer | `settings.create` |
| `GET` | `/settings` | List settings (paginated, filtered) | Bearer | `settings.read` |
| `GET` | `/settings/public` | Get public settings | Bearer | `settings.read` |
| `GET` | `/settings/category/:category` | Get settings by category | Bearer | `settings.read` |
| `GET` | `/settings/:id` | Get a setting by ID | Bearer | `settings.read` |
| `GET` | `/settings/:id/history` | Get setting change history | Bearer | `settings.history.read` |
| `PATCH` | `/settings/:id` | Update a setting | Bearer | `settings.update` |
| `PATCH` | `/settings/category/:category` | Update category settings | Bearer | `settings.update` |
| `DELETE` | `/settings/:id` | Deactivate a setting | Bearer | `settings.delete` |

**SystemSetting Entity** (`src/modules/settings/entities/system-setting.entity.ts`):

| Attribute | Type | Nullable | Default | Description |
|-----------|------|----------|---------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `category` | varchar(50) | No | - | Setting category |
| `settingKey` | varchar(150) | No | unique | Setting key |
| `settingValue` | jsonb | Yes | - | Setting value |
| `valueType` | varchar(20) | No | - | STRING/NUMBER/BOOLEAN/OBJECT/ARRAY |
| `description` | text | Yes | - | Description |
| `isPublic` | boolean | No | `false` | Public access flag |
| `isActive` | boolean | No | `true` | Active flag |
| `createdBy` | UUID | Yes | - | Creator user ID |
| `updatedBy` | UUID | Yes | - | Updater user ID |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |
| `deletedAt` | timestamptz | Yes | - | Soft delete timestamp |

**SettingCategory enum:** `GENERAL`, `ACADEMIC`, `SYSTEM`, `SECURITY`, `NOTIFICATION`, `EMAIL`, `PAYMENT`, `STORAGE`, `INTEGRATION`, `MAINTENANCE`, `FEATURE`, `BACKUP`

**SettingValueType enum:** `STRING`, `NUMBER`, `BOOLEAN`, `OBJECT`, `ARRAY`

**SystemSettingHistory Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `settingId` | UUID | No | FK to system_settings |
| `previousValue` | jsonb | Yes | - | Previous value |
| `newValue` | jsonb | Yes | - | New value |
| `changedBy` | UUID | Yes | - | User who made the change |
| `changedAt` | timestamptz | No | auto | Change timestamp |
| `actionType` | enum | No | - | SettingActionType |

**SettingActionType enum:** `CREATE`, `UPDATE`, `DELETE`, `ACTIVATE`, `DEACTIVATE`

---

## Public Endpoints

**Controller:** `src/modules/public/public.controller.ts`  
**Base Path:** `/public` (no authentication required)

| Method | Endpoint | Description | Auth | Rate Limit |
|--------|----------|-------------|------|------------|
| `GET` | `/public/courses` | List public courses | Public | 60/min |
| `GET` | `/public/courses/:slug` | Get course by slug | Public | 60/min |
| `GET` | `/public/courses/:slug/batches` | Get course batches | Public | 60/min |
| `POST` | `/public/enrollments/guest` | Submit guest enrollment | Public | 5/300s |
| `POST` | `/public/guest-enrollments/verify/request` | Request verification code | Public | 5/300s |
| `POST` | `/public/guest-enrollments/verify/confirm` | Confirm guest verification | Public | 10/300s |
| `GET` | `/public/guest-enrollments/me` | Get guest registration | Guest Guard | 30/min |
| `POST` | `/public/guest-enrollments/payment` | Initiate guest payment | Guest Guard | 5/300s |
| `GET` | `/public/guest-enrollments/payment/status` | Get payment status | Guest Guard | 30/min |

---

## Attendance

**Controller:** `src/modules/attendance/attendance.controller.ts`  
**Base Path:** `/attendance`

| Method | Endpoint | Description | Auth | Permissions |
|--------|----------|-------------|------|-------------|
| `POST` | `/attendance/sessions` | Create attendance session | Bearer | `attendance.create` |
| `GET` | `/attendance/sessions` | List sessions | Bearer | `attendance.read` |
| `GET` | `/attendance/sessions/:id` | Get session | Bearer | `attendance.read` |
| `GET` | `/attendance/sessions/:id/review` | Review before submission | Bearer | `attendance.read` |
| `GET` | `/attendance/sessions/:id/records` | Get attendance records | Bearer | `attendance.read` |
| `POST` | `/attendance/sessions/:id/mark` | Mark attendance | Bearer | `attendance.update` |
| `POST` | `/attendance/sessions/:id/mark-all-present` | Mark all present | Bearer | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/mark-all-present` | Mark all present (with remarks) | Bearer | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/records/:recordId` | Update a record | Bearer | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/submit` | Submit session | Bearer | `attendance.submit` |
| `POST` | `/attendance/sessions/:id/lock` | Lock session | Bearer | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id` | Update session | Bearer | `attendance.update` |
| `PATCH` | `/attendance/sessions/:id/cancel` | Cancel session | Bearer | `attendance.update` |
| `PATCH` | `/attendance/records/:id/correct` | Correct a record | Bearer | `attendance.correct` |
| `POST` | `/attendance/excuses` | Request an excuse | Bearer | `attendance.excuse.request` |
| `PATCH` | `/attendance/excuses/:id/approve` | Approve/reject excuse | Bearer | `attendance.excuse.approve` |
| `GET` | `/attendance/excuses/my` | Get my excuses | Bearer | `attendance.excuses.view_own` |
| `GET` | `/attendance/admin/excuses` | List excuses (staff) | Bearer | `attendance.excuses.view` |
| `GET` | `/attendance/admin/excuses/:id` | Get excuse (staff) | Bearer | `attendance.excuses.view` |
| `PATCH` | `/attendance/admin/excuses/:id/reject` | Reject excuse | Bearer | `attendance.excuses.review` |
| `GET` | `/attendance/students/me/records` | Get my attendance history | Bearer | `attendance.read` |
| `GET` | `/attendance/reports` | Get attendance report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/overview` | Get attendance overview | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/students/:studentId` | Get student report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/absences` | Get absence report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/late` | Get late report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/courses/:courseId` | Get course report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/batches/:batchId` | Get batch report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/trainers/:trainerId` | Get trainer report | Bearer | `attendance.reports.read` |
| `GET` | `/attendance/reports/trends` | Get attendance trends | Bearer | `attendance.reports.read` |

---

## Events

**Module:** `src/modules/events/events.module.ts`

The Events module includes sub-modules for:
- Categories (`/events/categories`)
- Event Management (`/events`)
- Schedules (`/events/schedules`)
- Registrations (`/events/registrations`)
- Invitations (`/events/invitations`)
- Announcements (`/events/announcements`)
- Reports (`/events/reports`)

**Event Entity** (`src/modules/events/entities/event.entity.ts`):

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `categoryId` | UUID | No | FK to event_categories |
| `title` | varchar(200) | No | - | Event title |
| `description` | text | Yes | - | Description |
| `startDate` | timestamptz | No | - | Start date |
| `endDate` | timestamptz | No | - | End date |
| `location` | varchar(255) | Yes | - | Location |
| `isOnline` | boolean | No | `false` | Online event flag |
| `meetingUrl` | text | Yes | - | Meeting URL |
| `capacity` | int | Yes | - | Max capacity |
| `status` | enum | No | - | Event status |
| `createdAt` | timestamptz | No | auto | Creation timestamp |
| `updatedAt` | timestamptz | No | auto | Last update timestamp |

**EventRegistration Entity:**

| Attribute | Type | Nullable | Description |
|-----------|------|----------|-------------|
| `id` | UUID (PK) | No | auto | Primary key |
| `eventId` | UUID | No | FK to events |
| `studentId` | UUID | No | FK to students |
| `status` | enum | No | - | Registration status |
| `registeredAt` | timestamptz | No | - | Registration time |
| `attended` | boolean | No | `false` | Attendance flag |

---

## Reports

**Module:** `src/modules/reports/reports.module.ts`

The Reports module is read-only and provides:

| Report Controller | Base Path | Description |
|-------------------|-----------|-------------|
| `students-report.controller.ts` | `/reports/students` | Student reports |
| `enrollments-report.controller.ts` | `/reports/enrollments` | Enrollment reports |
| `revenue-report.controller.ts` | `/reports/revenue` | Revenue reports |
| `courses-report.controller.ts` | `/reports/courses` | Course reports |
| `memberships-report.controller.ts` | `/reports/memberships` | Membership reports |
| `lms-report.controller.ts` | `/reports/lms` | LMS reports |
| `events-report.controller.ts` | `/reports/events` | Event reports |
| `staff-trainers-report.controller.ts` | `/reports/staff-trainers` | Staff/trainer reports |
| `business-performance.controller.ts` | `/reports/business-performance` | Business performance |
| `exports.controller.ts` | `/reports/exports` | Report exports (CSV/Excel/PDF) |

All report endpoints require Bearer auth and appropriate `reports.read` permissions.

---

## Webhooks

**Controller:** `src/modules/payments/webhooks/payment-webhook.controller.ts`  
**Base Path:** `/webhooks` (no authentication - signature verified)

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| `POST` | `/webhooks/:provider` | Receive payment provider webhook | Signature verified |

**PayWay Callback Controller:** `src/modules/payments/webhooks/payway-callback.controller.ts`  
**Base Path:** `/payments/payway/callback`

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| `POST` | `/payments/payway/callback` | Receive ABA PayWay callback | Signature verified |

---

## Entities & Attributes Reference

### Core Entities Summary

| Entity | Table | Key Attributes |
|--------|-------|----------------|
| `User` | `users` | id, email, passwordHash, status, isEmailVerified, googleId, microsoftId |
| `Role` | `roles` | id, name, code, isSystem, isActive |
| `Permission` | `permissions` | id, name, code, module |
| `UserRole` | `user_roles` | id, userId, roleId, assignedBy, assignedAt |
| `RolePermission` | `role_permissions` | id, roleId, permissionId, dataScope |
| `Student` | `students` | id, studentCode, userId, firstName, lastName, status, isGuest |
| `Trainer` | `trainers` | id, trainerCode, userId, firstName, lastName, qualification, employmentType |
| `CourseCategory` | `course_categories` | id, name, code, isActive |
| `Course` | `courses` | id, courseCode, categoryId, title, slug, price, status, level |
| `Batch` | `batches` | id, batchCode, courseId, name, startDate, endDate, capacity, status |
| `Enrollment` | `enrollments` | id, enrollmentNumber, studentId, batchId, status, basePrice, finalPrice |
| `Payment` | `payments` | id, paymentNumber, enrollmentId, amount, method, provider, status |
| `PaymentRefund` | `payment_refunds` | id, refundNumber, paymentId, amount, status, requestedBy |
| `Promotion` | `promotions` | id, name, code, type, discountType, discountValue, status, startAt, endAt |
| `Invoice` | `invoices` | id, invoiceNumber, enrollmentId, status, totalAmount, currency |
| `Subscription` | `subscriptions` | id, subscriptionNumber, studentId, planId, status, price, nextBillingAt |
| `StudentMembership` | `student_memberships` | id, studentId, planId, status, startDate, endDate |
| `SystemSetting` | `system_settings` | id, category, settingKey, settingValue, valueType, isPublic, isActive |
| `LearningModule` | `learning_modules` | id, courseId, title, displayOrder, status |
| `Lesson` | `lessons` | id, moduleId, title, lessonType, displayOrder, status |
| `LearningMaterial` | `learning_materials` | id, lessonId, title, type, fileUrl, displayOrder |
| `Quiz` | `quizzes` | id, lessonId, title, timeLimitMinutes, passingScore, status |
| `QuizAttempt` | `quiz_attempts` | id, quizId, studentId, status, score, passed |
| `LessonProgress` | `lesson_progress` | id, lessonId, studentId, status, timeSpentSeconds |
| `Assignment` | `assignments` | id, lessonId, title, dueAt, maxScore, status |
| `LessonVideo` | `lesson_videos` | id, lessonId, videoUrl, durationSeconds, processingStatus |
| `StudentCertificate` | `student_certificates` | id, studentId, courseId, certificateNumber, verificationCode |
| `Event` | `events` | id, categoryId, title, startDate, endDate, location, status |
| `EventRegistration` | `event_registrations` | id, eventId, studentId, status, registeredAt |
| `AttendanceSession` | `attendance_sessions` | id, batchId, sessionDate, status, submittedAt |
| `AttendanceRecord` | `attendance_records` | id, sessionId, studentId, status, markedAt |

### Enums Reference

| Enum | Values |
|------|--------|
| `UserStatus` | ACTIVE, INACTIVE, SUSPENDED |
| `StudentStatus` | ACTIVE, INACTIVE, SUSPENDED |
| `StudentRegistrationSource` | ADMIN, SELF, GUEST, IMPORT |
| `TrainerStatus` | ACTIVE, INACTIVE, SUSPENDED |
| `TrainerEmploymentType` | FULL_TIME, PART_TIME, VISITING, CONTRACT |
| `CourseLevel` | BEGINNER, INTERMEDIATE, ADVANCED |
| `CourseStatus` | DRAFT, PUBLISHED, ARCHIVED |
| `CourseCurrency` | USD, KHR, THB |
| `BatchStatus` | DRAFT, ENROLLMENT_OPEN, ONGOING, COMPLETED, CANCELLED, ARCHIVED |
| `EnrollmentStatus` | PENDING, CONFIRMED, ACTIVE, COMPLETED, CANCELLED, REFUNDED, EXPIRED |
| `EnrollmentSource` | ADMIN, SELF, GUEST, STAFF |
| `PaymentMethod` | CASH, BANK_TRANSFER, KHQR, MOBILE_BANKING, CARD |
| `PaymentProvider` | MANUAL, ABA_PAYWAY, BAKONG |
| `PaymentStatus` | PENDING, PROCESSING, SUCCEEDED, FAILED, EXPIRED, CANCELLED, REFUNDED |
| `RefundStatus` | PENDING, APPROVED, PROCESSING, SUCCEEDED, FAILED, REJECTED |
| `PromotionType` | PERCENTAGE, FIXED_AMOUNT, BOGO, GROUP, EARLY_BIRD, REFERRAL |
| `PromotionStatus` | DRAFT, ACTIVE, DISABLED, EXPIRED |
| `DiscountType` | PERCENTAGE, FIXED_AMOUNT |
| `InvoiceStatus` | DRAFT, ISSUED, PAID, PARTIALLY_PAID, VOIDED, OVERDUE |
| `SubscriptionStatus` | PENDING_PAYMENT, ACTIVE, PAST_DUE, PAUSED, CANCELLED, EXPIRED |
| `BillingInterval` | MONTHLY, QUARTERLY, YEARLY |
| `SettingCategory` | GENERAL, ACADEMIC, SYSTEM, SECURITY, NOTIFICATION, EMAIL, PAYMENT, STORAGE, INTEGRATION, MAINTENANCE, FEATURE, BACKUP |
| `SettingValueType` | STRING, NUMBER, BOOLEAN, OBJECT, ARRAY |
| `LearningModuleStatus` | DRAFT, PUBLISHED, ARCHIVED |
| `LessonStatus` | DRAFT, PUBLISHED, ARCHIVED |
| `LessonType` | TEXT, VIDEO, QUIZ, ASSIGNMENT, LIVE |
| `LearningMaterialType` | FILE, LINK, EMBED |
| `QuizStatus` | DRAFT, PUBLISHED, CLOSED, ARCHIVED |
| `QuizQuestionType` | MULTIPLE_CHOICE, TRUE_FALSE, SHORT_ANSWER, ESSAY |
| `QuizAttemptStatus` | IN_PROGRESS, SUBMITTED, GRADED, PUBLISHED, EXPIRED |
| `LessonProgressStatus` | STARTED, IN_PROGRESS, COMPLETED, SKIPPED |
| `AssignmentStatus` | DRAFT, PUBLISHED, CLOSED, ARCHIVED |
| `VideoProcessingStatus` | PENDING, PROCESSING, READY, FAILED |
| `DataScope` | OWN, ALL, TEAM, DEPARTMENT |
| `SettingActionType` | CREATE, UPDATE, DELETE, ACTIVATE, DEACTIVATE |

---

## Response Format

All API responses are wrapped by the `ResponseInterceptor`:

```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully."
}
```

Error responses follow the `HttpExceptionFilter` format:

```json
{
  "success": false,
  "message": "Error description",
  "details": [ ... ]
}
```

---

## Authentication Flow

1. **Register:** `POST /auth/register` → receive verification email
2. **Verify Email:** `POST /auth/verify-email` → receive access + refresh tokens
3. **Login:** `POST /auth/login` → receive access + refresh tokens
4. **Access Protected Endpoints:** Include `Authorization: Bearer <access_token>` header
5. **Refresh Token:** `POST /auth/refresh` with refresh token → new token pair
6. **Logout:** `POST /auth/logout` with refresh token → revoke token

---

## OAuth Flow

1. **Google:** `GET /auth/google` → redirect to Google → callback at `GET /auth/google/callback` → redirect to frontend with tokens
2. **Microsoft:** `GET /auth/microsoft` → redirect to Microsoft → callback at `GET /auth/microsoft/callback` → redirect to frontend with tokens

---

*Documentation generated from source code analysis. Base path prefix: `/api/v1` (configurable).*