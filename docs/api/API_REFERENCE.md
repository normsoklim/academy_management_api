# A&A Academy Management System — API Reference

**Version:** 1.0  
**Base URL:** `http://localhost:4000/api/v1` (configurable via `PORT` and `API_PREFIX` env vars; defaults to port `4000`, prefix `api/v1`)  
**Swagger UI:** `http://localhost:4000/api/v1/docs`  
**Audience:** Backend and frontend developers integrating with the A&A-AMS REST API.

---

## 1. System Overview

### Purpose

The A&A Academy Management System (A&A-AMS) is a backend REST API for managing an educational academy. It handles the full student lifecycle: user accounts and roles/permissions, student and trainer profiles, courses and batches, enrollments, pricing and discounts (promotions), invoicing, payments and receipts, memberships and subscriptions, learning management (LMS content and progress), attendance tracking, certificate issuance, notifications, audit logging, and public course catalog access (including guest enrollment).

### Architecture

- **Framework:** NestJS (ESM), TypeScript.
- **Database:** PostgreSQL via TypeORM. All IDs are UUIDs (v4). Monetary values are stored as PostgreSQL `NUMERIC` and exposed as strings to avoid floating-point precision loss.
- **Cache / Queue:** Redis + BullMQ (background jobs for email, reports, exports).
- **File storage:** Private object storage (R2/S3-compatible) for invoices, receipts, certificate PDFs, learning materials, and lesson videos. Playback/download URLs are short-lived and signed.
- **Authentication:** JWT access tokens + rotating refresh tokens (hashed at rest). Google OAuth sign-in supported. Email OTP for verification and password reset.
- **Authorization:** Role-Based Access Control (RBAC). Permissions are atomic (`module.action`, e.g. `students.create`) attached to roles; users inherit permissions through role assignments. Each role-permission link carries a data scope (`OWN`, `ALL`, etc.) that filters list endpoints.
- **Request envelope:** Every successful response (unless `@SkipResponseTransform()` is used) is wrapped in a standard JSON envelope (see [Response Envelope](#response-envelope)). Errors use a standard error envelope (see [Error Envelope](#error-envelope)).
- **Validation:** `class-validator` / `class-transformer` via a global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`). Validation failures return `400` with field-level details.
- **Rate limiting:** Applied selectively (public endpoints and sensitive actions) via a `RateLimit` decorator backed by Redis. Exceeding the limit returns `429`.
- **Audit:** Mutating operations write append-only audit-log rows (actor, action, entity type/id, old/new values, metadata, IP, user agent, request ID).
- **Soft delete:** Most entities use a `deletedAt` timestamp rather than hard deletion; restore endpoints exist where applicable.

### Conventions

- All request/response bodies are JSON unless an endpoint returns a file (PDF/CSV).
- UUIDs are passed as strings.
- Dates/times are ISO-8601 strings; monetary amounts are decimal strings (e.g. `"150.00"`).
- Pagination query params: `page` (default `1`), `limit` (default `20`, capped server-side).
- `ParseUUIDPipe` validates all `:id` path parameters as UUIDs; invalid format returns `400`.
- The API prefix and port come from `API_PREFIX` (default `api/v1`) and `PORT` (default `4000`).

---

## 2. Response and Error Envelopes

### Success Response Envelope

All mutating and read endpoints (unless marked `@SkipResponseTransform()`) return:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Resource created successfully.",
  "data": { ... },
  "meta": { "pagination": { "page": 1, "limit": 20, "total": 100 } } | null,
  "timestamp": "2027-01-10T09:00:00.000Z",
  "path": "/api/v1/courses",
  "requestId": "req_abc123"
}
```

- `204 No Content` responses (deletes) return no body.
- List endpoints that return `{ data, pagination }` are flattened so `data` becomes the envelope `data` and `pagination` moves into `meta.pagination`.
- Endpoints with `@SkipResponseTransform()` (file downloads, OAuth callbacks) return the raw body/stream.

### Error Response Envelope

```json
{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed.",
  "details": [
    { "field": "email", "messages": ["email must be an email address"] }
  ],
  "timestamp": "2027-01-10T09:00:00.000Z",
  "path": "/api/v1/auth/register",
  "requestId": "req_abc123"
}
```

- `5xx` errors are genericized to `"An unexpected error occurred."`; details are suppressed. The real message/stack is logged server-side with the `requestId`.
- `details` is present for validation errors (`400`) and may be present for business-rule errors.

---

## 3. Authentication and Authorization

### Authentication schemes

| Scheme | Header | Used by |
|--------|--------|---------|
| Bearer JWT | `Authorization: Bearer <access_token>` | All authenticated module endpoints |
| Public (no auth) | None | `GET /public/*` catalog endpoints; `POST /auth/*` (except `change-password`, `me`, `refresh`, `logout`) |
| Google OAuth | Redirect flow | `GET /auth/google` → `GET /auth/google/callback` (tokens returned in query string to the frontend) |
| Guest token | Issued by `/public/guest-enrollments/verify/confirm` | `GET /public/guest-enrollments/me`, `POST /public/guest-enrollments/payment`, `GET /public/guest-enrollments/payment/status` |

### Obtaining tokens

1. **Register:** `POST /auth/register` → unverified account created; email OTP sent.
2. **Verify email:** `POST /auth/verify-email` → returns access + refresh tokens.
3. **Login:** `POST /auth/login` → returns access + refresh tokens.
4. **Refresh:** `POST /auth/refresh` with `refreshToken` → new token pair.
5. **Google:** `GET /auth/google` (browser redirect) → callback redirects to frontend with tokens in query string.
6. **Logout:** `POST /auth/logout` with `refreshToken` → revokes the refresh token.

### Token rotation

Refresh tokens are rotated on every refresh. The old row is marked revoked and linked to its replacement via `replacedByTokenId`. Presenting an already-revoked token is treated as reuse and revokes **all** active tokens for that user (the user must re-authenticate).

### Authorization model

- **Roles** (`roles` table) group permissions. Examples: `SUPER_ADMIN`, `ADMIN`, `TRAINER`, `STUDENT`.
- **Permissions** (`permissions` table) are atomic actions named `module.action` (e.g. `courses.create`, `payments.verify`).
- **UserRole** links a user to one or more roles (`user_roles`).
- **RolePermission** links a role to a permission with a `dataScope` (`OWN` / `ALL` / ...). `OWN` scopes list endpoints to records owned by the caller's student/trainer profile; `ALL` bypasses the filter.
- Endpoints are guarded with `JwtAuthGuard` + `PermissionsGuard` and `@RequirePermissions('<code>')`.
- Some endpoints additionally check data scope at service level (e.g. membership/admin purchase requires `ALL` scope; otherwise `403`).

### Password change policy

Users created by an admin receive `mustChangePassword = true`. The `change-password` endpoint (and `me`) are guarded by `@AllowPasswordChangeRequired()`, which blocks the request until the password has been changed.

---

## 4. Entity Reference

Each entity below lists its database table, description, every attribute (name, TypeScript/DB type, nullability, constraints/defaults), and relationships.

### 4.1 User

**Table:** `users`  
**Description:** Core login account. One user can have one student profile and/or one trainer profile (zero-or-one links via unique nullable `user_id`).

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | Primary generated |
| `firstName` | varchar(150) | No | — | |
| `lastName` | varchar(150) | No | — | |
| `email` | varchar(255) | No | — | Unique index `UQ_users_email` |
| `passwordHash` | varchar(255) | Yes | — | `select: false` (excluded from queries by default) |
| `phone` | varchar(30) | Yes | — | |
| `status` | enum (`active`, `inactive`, `suspended`) | No | `active` | |
| `isEmailVerified` | boolean | No | `false` | |
| `mustChangePassword` | boolean | No | `false` | Set for admin-created accounts |
| `lastLoginAt` | timestamptz | Yes | — | |
| `emailVerificationCodeHash` | varchar(255) | Yes | — | `select: false` |
| `emailVerificationExpiresAt` | timestamptz | Yes | — | |
| `emailVerificationAttempts` | int | No | `0` | |
| `emailVerificationSentAt` | timestamptz | Yes | — | |
| `passwordResetCodeHash` | varchar(255) | Yes | — | `select: false` |
| `passwordResetExpiresAt` | timestamptz | Yes | — | |
| `passwordResetAttempts` | int | No | `0` | |
| `passwordResetSentAt` | timestamptz | Yes | — | |
| `googleId` | varchar(255) | Yes | — | Unique index `UQ_users_google_id`; `select: false` |
| `createdAt` | timestamptz | No | — | CreateDateColumn |
| `updatedAt` | timestamptz | No | — | UpdateDateColumn |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `userRoles` → `UserRole` (one-to-many): roles assigned to this user.

---

### 4.2 RefreshToken

**Table:** `refresh_tokens`  
**Description:** Persisted refresh token. Only the SHA-256 hash is stored; tokens are rotated on every refresh.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `userId` | UUID | No | — | FK → `users.id` (cascade) |
| `tokenHash` | varchar(255) | No | — | Unique; `select: false` |
| `expiresAt` | timestamptz | No | — | |
| `revokedAt` | timestamptz | Yes | — | |
| `replacedByTokenId` | UUID | Yes | — | Links to the replacement token |
| `userAgent` | varchar(500) | Yes | — | |
| `ipAddress` | varchar(100) | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `user` → `User` (many-to-one).

---

### 4.3 Role

**Table:** `roles`  
**Description:** Groups a set of permissions. `isSystem` marks protected roles (e.g. `SUPER_ADMIN`) that must not be deleted/modified.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `name` | varchar(100) | No | — | |
| `code` | varchar(100) | No | — | Unique index `UQ_roles_code` |
| `description` | text | Yes | — | |
| `isSystem` | boolean | No | `false` | Protected role flag |
| `isActive` | boolean | No | `true` | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |

**Relationships:**
- `userRoles` → `UserRole` (one-to-many).
- `rolePermissions` → `RolePermission` (one-to-many).

---

### 4.4 UserRole

**Table:** `user_roles`  
**Description:** Assigns a role to a user; records who granted it. Unique on `(userId, roleId)`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `userId` | UUID | No | — | FK → `users.id` (cascade) |
| `roleId` | UUID | No | — | FK → `roles.id` (restrict) |
| `assignedBy` | UUID | Yes | — | Granting user (survives user deletion) |
| `assignedAt` | timestamptz | No | — | |

**Relationships:**
- `user` → `User` (many-to-one).
- `role` → `Role` (many-to-one).

---

### 4.5 Permission

**Table:** `permissions`  
**Description:** Atomic action named `module.action` (e.g. `students.create`). Used by `@RequirePermissions`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `name` | varchar(150) | No | — | |
| `code` | varchar(150) | No | — | Unique index `UQ_permissions_code` |
| `module` | varchar(100) | No | — | Module namespace |
| `description` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |

**Relationships:**
- `rolePermissions` → `RolePermission` (one-to-many).

---

### 4.6 RolePermission

**Table:** `role_permissions`  
**Description:** Links a role to a permission with a data scope. Unique on `(roleId, permissionId)`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `roleId` | UUID | No | — | FK → `roles.id` (cascade) |
| `permissionId` | UUID | No | — | FK → `permissions.id` (restrict) |
| `dataScope` | enum (`OWN`, `ALL`, …) | No | `OWN` | Scopes list-endpoint visibility |
| `assignedAt` | timestamptz | No | — | |

**Relationships:**
- `role` → `Role` (many-to-one).
- `permission` → `Permission` (many-to-one).

---

### 4.7 Student

**Table:** `students`  
**Description:** Academy student profile. Can exist before a login account; linked later via `user_id` (zero-or-one, unique nullable).

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `studentCode` | varchar(30) | No | — | Unique index `UQ_students_student_code` |
| `userId` | UUID | Yes | — | Unique; FK → `users.id` (set null) |
| `firstName` | varchar(100) | No | — | |
| `lastName` | varchar(100) | No | — | |
| `gender` | enum | Yes | — | See `StudentGender` |
| `dateOfBirth` | date | Yes | — | Stored as string |
| `email` | varchar(255) | Yes | — | |
| `phone` | varchar(30) | Yes | — | |
| `address` | text | Yes | — | |
| `organization` | varchar(200) | Yes | — | |
| `position` | varchar(200) | Yes | — | |
| `registrationSource` | enum | No | `ADMIN` | See `StudentRegistrationSource` |
| `isGuest` | boolean | No | `false` | Guest (public) enrollment flag |
| `guardianName` | varchar(200) | Yes | — | |
| `guardianPhone` | varchar(30) | Yes | — | |
| `guardianRelationship` | varchar(50) | Yes | — | |
| `status` | enum | No | `ACTIVE` | See `StudentStatus` |
| `notes` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `user` → `User` (one-to-one, optional).

---

### 4.8 Trainer

**Table:** `trainers`  
**Description:** Academy trainer profile; zero-or-one link to a login account.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `trainerCode` | varchar(30) | No | — | Unique index `UQ_trainers_trainer_code` |
| `userId` | UUID | Yes | — | Unique; FK → `users.id` (set null) |
| `firstName` | varchar(100) | No | — | |
| `lastName` | varchar(100) | No | — | |
| `gender` | enum | Yes | — | Reuses `StudentGender` |
| `dateOfBirth` | date | Yes | — | |
| `email` | varchar(255) | Yes | — | |
| `phone` | varchar(30) | Yes | — | |
| `address` | text | Yes | — | |
| `qualification` | varchar(200) | Yes | — | |
| `specialization` | varchar(255) | Yes | — | |
| `experienceYears` | smallint | No | `0` | |
| `bio` | text | Yes | — | |
| `employmentType` | enum | No | `FULL_TIME` | See `TrainerEmploymentType` |
| `hireDate` | date | Yes | — | |
| `status` | enum | No | `ACTIVE` | See `TrainerStatus` |
| `notes` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `user` → `User` (one-to-one, optional).

---

### 4.9 CourseCategory

**Table:** `course_categories`  
**Description:** Taxonomy grouping courses (e.g. Programming, Web Development). Deactivated rather than deleted.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `name` | varchar(100) | No | — | Unique index `UQ_course_categories_name` |
| `code` | varchar(50) | No | — | Unique index `UQ_course_categories_code` |
| `description` | text | Yes | — | |
| `isActive` | boolean | No | `true` | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |

**Relationships:**
- `courses` → `Course` (one-to-many).

---

### 4.10 Course

**Table:** `courses`  
**Description:** An educational program (not a class). Batches are the concrete groups; enrollments attach students to batches.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `courseCode` | varchar(30) | No | — | Unique index `UQ_courses_course_code` |
| `categoryId` | UUID | No | — | FK → `course_categories.id` (restrict) |
| `title` | varchar(200) | No | — | |
| `slug` | varchar(220) | No | — | Unique index `UQ_courses_slug` |
| `shortDescription` | varchar(500) | Yes | — | |
| `description` | text | Yes | — | |
| `learningObjectives` | jsonb (string[]) | Yes | — | Array of strings |
| `level` | enum | No | `BEGINNER` | See `CourseLevel` |
| `learningMode` | enum | Yes | — | See `LearningMode` |
| `durationHours` | smallint | No | — | Min 1, max 10000 |
| `price` | numeric(12,2) (string) | No | `0` | Standard price; snapshot not enforced here |
| `currency` | varchar(3) | No | `USD` | See `CourseCurrency` |
| `thumbnailUrl` | text | Yes | — | |
| `status` | enum | No | `DRAFT` | See `CourseStatus` (`DRAFT`, `PUBLISHED`, `ARCHIVED`) |
| `createdBy` | UUID | Yes | — | |
| `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `category` → `CourseCategory` (many-to-one).

---

### 4.11 Batch

**Table:** `batches`  
**Description:** A specific class group running a course during a period, with capacity, dates, enrollment window, price override, and weekly schedule.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `batchCode` | varchar(40) | No | — | Unique index `UQ_batches_batch_code` (server-generated) |
| `courseId` | UUID | No | — | FK → `courses.id` (restrict) |
| `name` | varchar(150) | No | — | |
| `description` | text | Yes | — | |
| `startDate` | date | No | — | |
| `endDate` | date | No | — | |
| `enrollmentStartDate` | date | No | — | |
| `enrollmentEndDate` | date | No | — | |
| `capacity` | smallint | No | — | Min 1, max 10000 |
| `price` | numeric(12,2) (string) | Yes | — | Override; omitted ⇒ course price |
| `currency` | varchar(3) | No | `USD` | |
| `status` | enum | No | `DRAFT` | See `BatchStatus` (`DRAFT`, `ONGOING`, `COMPLETED`, `ARCHIVED`, `CANCELLED`) |
| `isPubliclyAvailable` | boolean | No | `true` | Visible in public catalog |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `updatedBy` | UUID | Yes | — | |
| `updater` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `course` → `Course` (many-to-one).
- `trainers` → `BatchTrainer` (one-to-many).
- `schedules` → `BatchSchedule` (one-to-many).
- `statusHistory` → `BatchStatusHistory` (one-to-many).

---

### 4.12 BatchSchedule

**Table:** `batch_schedules`  
**Description:** One weekly class session of a batch (day, time, room). Times are academy-local.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `batchId` | UUID | No | — | FK → `batches.id` (cascade) |
| `day` | enum | No | — | See `BatchScheduleDay` |
| `startTime` | time | No | — | |
| `endTime` | time | No | — | |
| `roomName` | varchar(100) | Yes | — | |
| `locationNote` | varchar(255) | Yes | — | |
| `isActive` | boolean | No | `true` | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `batch` → `Batch` (many-to-one).

---

### 4.13 BatchTrainer

**Table:** `batch_trainers`  
**Description:** Assignment of a trainer to a batch. Unique on `(batchId, trainerId)`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `batchId` | UUID | No | — | FK → `batches.id` (cascade) |
| `trainerId` | UUID | No | — | FK → `trainers.id` (restrict) |
| `isPrimary` | boolean | No | `false` | |
| `assignedBy` | UUID | Yes | — | |
| `assigner` → `User` | many-to-one | Yes | — | (set null) |
| `assignedAt` | timestamptz | No | — | |

**Relationships:**
- `batch` → `Batch` (many-to-one).
- `trainer` → `Trainer` (many-to-one).

---

### 4.14 BatchStatusHistory

**Table:** `batch_status_history`  
**Description:** Append-only audit trail of batch status transitions.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `batchId` | UUID | No | — | FK → `batches.id` (cascade) |
| `oldStatus` | enum | Yes | — | `null` on initial row |
| `newStatus` | enum | No | — | |
| `changedBy` | UUID | Yes | — | |
| `changer` → `User` | many-to-one | Yes | — | (set null) |
| `reason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `batch` → `Batch` (many-to-one).

---

### 4.15 Enrollment

**Table:** `enrollments`  
**Description:** A student's registration in a batch with the price they agreed to pay. `basePrice`/`discountAmount`/`finalPrice` are snapshotted at creation.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `enrollmentNumber` | varchar(50) | No | — | Unique index `UQ_enrollments_enrollment_number` |
| `studentId` | UUID | No | — | FK → `students.id` (restrict) |
| `batchId` | UUID | No | — | FK → `batches.id` (restrict) |
| `source` | enum | No | `ADMIN` | See `EnrollmentSource` |
| `status` | enum | No | `PENDING` | See `EnrollmentStatus` (`PENDING`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, ...) |
| `basePrice` | numeric(12,2) (string) | No | — | |
| `discountAmount` | numeric(12,2) (string) | No | `0.00` | |
| `finalPrice` | numeric(12,2) (string) | No | — | |
| `currency` | varchar(3) | No | — | |
| `publicReference` | varchar(100) | Yes | — | Unguessable public lookup reference |
| `enrolledAt` | timestamptz | No | `CURRENT_TIMESTAMP` | |
| `confirmedAt` | timestamptz | Yes | — | |
| `cancelledAt` | timestamptz | Yes | — | |
| `notes` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `updatedBy` | UUID | Yes | — | |
| `updater` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `student` → `Student` (many-to-one).
- `batch` → `Batch` (many-to-one).
- `statusHistory` → `EnrollmentStatusHistory` (one-to-many).

---

### 4.16 EnrollmentStatusHistory

**Table:** `enrollment_status_history`  
**Description:** Append-only audit trail of enrollment status transitions.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `enrollmentId` | UUID | No | — | FK → `enrollments.id` (restrict) |
| `oldStatus` | enum | Yes | — | `null` on initial row |
| `newStatus` | enum | No | — | |
| `changedBy` | UUID | Yes | — | |
| `changer` → `User` | many-to-one | Yes | — | (set null) |
| `reason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `enrollment` → `Enrollment` (many-to-one).

---

### 4.17 Payment

**Table:** `payments`  
**Description:** An individual payment transaction against an enrollment (installments supported). New payments are `PENDING`; only trusted backend ops or signed provider webhooks transition to `SUCCEEDED`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `paymentNumber` | varchar(50) | No | — | Unique index `UQ_payments_payment_number` |
| `receiptNumber` | varchar(50) | Yes | — | Deprecated; mirrored from `payment_receipts` |
| `enrollmentId` | UUID | Yes | — | FK → `enrollments.id` (restrict); null for membership payments |
| `enrollment` → `Enrollment` | many-to-one | Yes | — | |
| `studentId` | UUID | Yes | — | Copied from invoice |
| `student` → `Student` | many-to-one | Yes | — | |
| `invoiceId` | UUID | Yes | — | FK → `invoices.id` (restrict) |
| `invoice` → `Invoice` | many-to-one | Yes | — | |
| `amount` | numeric(12,2) (string) | No | — | |
| `currency` | varchar(3) | No | — | |
| `method` | enum | No | — | See `PaymentMethod` |
| `provider` | enum | No | `MANUAL` | See `PaymentProvider` (`ABA_PAYWAY`, `BAKONG`, `MANUAL`) |
| `status` | enum | No | `PENDING` | See `PaymentStatus` (`PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `REFUNDED`, ...) |
| `transactionReference` | varchar(150) | Yes | — | Unique with idempotency considerations |
| `proofUrl` | text | Yes | — | |
| `notes` | text | Yes | — | |
| `idempotencyKey` | varchar(100) | Yes | — | Client-supplied idempotency key |
| `receivedAt` | timestamptz | Yes | — | |
| `verifiedAt` | timestamptz | Yes | — | |
| `verifiedBy` | UUID | Yes | — | |
| `verifier` → `User` | many-to-one | Yes | — | (set null) |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `statusHistory` → `PaymentStatusHistory` (one-to-many).
- `refunds` → `PaymentRefund` (one-to-many).

---

### 4.18 PaymentRefund

**Table:** `payment_refunds`  
**Description:** A refund against a successful payment. Separate transaction; original payment never edited. Multiple partial refunds allowed, capped at the original amount.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `refundNumber` | varchar(50) | No | — | Unique index `UQ_payment_refunds_refund_number` |
| `paymentId` | UUID | No | — | FK → `payments.id` (restrict) |
| `amount` | numeric(12,2) (string) | No | — | |
| `reason` | text | No | — | |
| `status` | enum | No | `PENDING` | See `RefundStatus` (`PENDING`, `APPROVED`, `PROCESSING`, `COMPLETED`, `REJECTED`, `FAILED`) |
| `transactionReference` | varchar(150) | Yes | — | |
| `requestedBy` | UUID | No | — | FK → `users.id` |
| `requester` → `User` | many-to-one | No | — | |
| `approvedBy` | UUID | Yes | — | |
| `approver` → `User` | many-to-one | Yes | — | (set null) |
| `processedAt` | timestamptz | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `payment` → `Payment` (many-to-one).

---

### 4.19 PaymentStatusHistory

**Table:** `payment_status_history`  
**Description:** Append-only audit trail of payment status transitions.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `paymentId` | UUID | No | — | FK → `payments.id` (restrict) |
| `oldStatus` | enum | Yes | — | |
| `newStatus` | enum | No | — | |
| `changedBy` | UUID | Yes | — | |
| `changer` → `User` | many-to-one | Yes | — | (set null) |
| `reason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `payment` → `Payment` (many-to-one).

---

### 4.20 PaymentRefundStatusHistory

**Table:** `payment_refund_status_history`  
**Description:** Append-only audit trail of refund status transitions.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `refundId` | UUID | No | — | FK → `payment_refunds.id` (restrict) |
| `oldStatus` | enum | Yes | — | |
| `newStatus` | enum | No | — | |
| `changedBy` | UUID | Yes | — | |
| `changer` → `User` | many-to-one | Yes | — | (set null) |
| `reason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `refund` → `PaymentRefund` (many-to-one).

---

### 4.21 Invoice

**Table:** `invoices`  
**Description:** A student's bill for exactly one billing subject (enrollment / student membership / subscription). Check constraint enforces exactly one subject. Balance derived from payments/refunds.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `invoiceNumber` | varchar(50) | No | — | Unique index `UQ_invoices_invoice_number` |
| `enrollmentId` | UUID | Yes | — | FK → `enrollments.id` (restrict) |
| `studentId` | UUID | Yes | — | FK → `students.id` (restrict) |
| `studentMembershipId` | UUID | Yes | — | FK → `student_memberships.id` (restrict) |
| `subscriptionId` | UUID | Yes | — | FK → `subscriptions.id` (restrict) |
| `billingPeriodStart` | timestamptz | Yes | — | |
| `billingPeriodEnd` | timestamptz | Yes | — | |
| `billingPurpose` | varchar(50) | No | `enrollment_fee` | |
| `status` | enum | No | `DRAFT` | See `InvoiceStatus` (`DRAFT`, `ISSUED`, `PAID`, `PARTIALLY_PAID`, `VOIDED`, ...) |
| `billToName` | varchar(200) | No | — | Snapshot |
| `billToEmail` | varchar(255) | Yes | — | Snapshot |
| `billToPhone` | varchar(30) | Yes | — | Snapshot |
| `invoiceDate` | date | No | — | |
| `dueDate` | date | Yes | — | |
| `currency` | varchar(3) | No | `USD` | |
| `subtotal` | numeric(12,2) (string) | No | `0` | |
| `discountAmount` | numeric(12,2) (string) | No | `0` | |
| `taxAmount` | numeric(12,2) (string) | No | `0` | |
| `totalAmount` | numeric(12,2) (string) | No | — | |
| `notes` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `issuedAt` | timestamptz | Yes | — | |
| `voidedAt` | timestamptz | Yes | — | |
| `voidedBy` | UUID | Yes | — | |
| `voidReason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `enrollment` → `Enrollment` (many-to-one).
- `student` → `Student` (many-to-one).
- `studentMembership` → `StudentMembership` (many-to-one).
- `subscription` → `Subscription` (many-to-one).
- `items` → `InvoiceItem` (one-to-many, cascade).
- `statusHistory` → `InvoiceStatusHistory` (one-to-many).

**Unique partial indexes:** `(enrollmentId, billingPurpose)`, `(studentMembershipId, billingPurpose)`, `(subscriptionId, billingPeriodStart, billingPeriodEnd)`.

---

### 4.22 InvoiceItem

**Table:** `invoice_items`  
**Description:** A single charge line on an invoice; prices snapshotted at issuance.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `invoiceId` | UUID | No | — | FK → `invoices.id` (cascade) |
| `description` | varchar(255) | No | — | |
| `quantity` | numeric(12,2) (string) | No | — | |
| `unitPrice` | numeric(12,2) (string) | No | — | |
| `discountAmount` | numeric(12,2) (string) | No | `0` | |
| `taxAmount` | numeric(12,2) (string) | No | `0` | |
| `lineTotal` | numeric(12,2) (string) | No | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `invoice` → `Invoice` (many-to-one).

---

### 4.23 InvoiceStatusHistory

**Table:** `invoice_status_history`  
**Description:** Append-only audit trail of invoice status transitions.

*(Attributes mirror other status-history tables: id, invoiceId, oldStatus, newStatus, changedBy, changer, reason, createdAt.)*

---

### 4.24 PaymentReceipt

**Table:** `payment_receipts`  
**Description:** Official proof a payment was received. Created once inside the payment-verification transaction; snapshots payer/amount/method/reference.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `receiptNumber` | varchar(50) | No | — | Unique index `UQ_payment_receipts_receipt_number` |
| `paymentId` | UUID | No | — | Unique; FK → `payments.id` (restrict) |
| `payment` → `Payment` | one-to-one | No | — | |
| `payerName` | varchar(200) | No | — | Snapshot |
| `amount` | numeric(12,2) (string) | No | — | Snapshot |
| `currency` | varchar(3) | No | — | Snapshot |
| `paymentMethod` | varchar(30) | No | — | Snapshot |
| `transactionReference` | varchar(255) | Yes | — | Snapshot |
| `issuedAt` | timestamptz | No | — | |
| `pdfUrl` | text | Yes | — | |
| `voidedAt` | timestamptz | Yes | — | |
| `voidReason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `payment` → `Payment` (one-to-one).

---

### 4.25 MembershipPlan

**Table:** `membership_plans`  
**Description:** Reusable membership product (what the academy sells, duration, price). Price/duration snapshotted into each purchased membership.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `code` | varchar(50) | No | — | Unique index `UQ_membership_plans_code` |
| `name` | varchar(150) | No | — | Unique index `UQ_membership_plans_name` |
| `description` | text | Yes | — | |
| `durationType` | enum | No | — | See `MembershipDuration` |
| `durationDays` | int | Yes | — | Required for `CUSTOM` |
| `price` | numeric(12,2) (string) | No | — | |
| `currency` | varchar(3) | No | `USD` | |
| `isActive` | boolean | No | `true` | |
| `isPublic` | boolean | No | `true` | |
| `sortOrder` | int | No | `0` | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `planBenefits` → `MembershipPlanBenefit` (one-to-many).

---

### 4.26 StudentMembership

**Table:** `student_memberships`  
**Description:** A student's purchased membership entitlement for one period. Created `PENDING_PAYMENT`, becomes `ACTIVE` after invoice payment verified. Lifetime memberships have null `endDate`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `membershipNumber` | varchar(50) | No | — | Unique index `UQ_student_memberships_membership_number` |
| `studentId` | UUID | No | — | FK → `students.id` (restrict) |
| `planId` | UUID | No | — | FK → `membership_plans.id` (restrict) |
| `status` | enum | No | `PENDING_PAYMENT` | See `MembershipStatus` |
| `planName` | varchar(150) | No | — | Snapshot |
| `durationType` | enum | No | — | See `MembershipDuration` |
| `durationDays` | int | Yes | — | |
| `price` | numeric(12,2) (string) | No | — | Snapshot |
| `currency` | varchar(3) | No | — | Snapshot |
| `startDate` | date | Yes | — | |
| `endDate` | date | Yes | — | Null for lifetime |
| `autoRenew` | boolean | No | `false` | |
| `activatedAt` | timestamptz | Yes | — | |
| `cancelledAt` | timestamptz | Yes | — | |
| `cancelReason` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `student` → `Student` (many-to-one).
- `plan` → `MembershipPlan` (many-to-one).
- `statusHistory` → `MembershipStatusHistory` (one-to-many).

---

### 4.27 MembershipStatusHistory

**Table:** `membership_status_history`  
**Description:** Append-only audit trail of membership status transitions.

*(Attributes: id, membershipId, oldStatus, newStatus, changedBy, changer, reason, createdAt.)*

---

### 4.28 SubscriptionPlan

**Table:** `subscription_plans`  
**Description:** Reusable recurring subscription product.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `code` | varchar(50) | No | — | Unique index `UQ_subscription_plans_code` |
| `name` | varchar(150) | No | — | |
| `description` | text | Yes | — | |
| `billingInterval` | enum | No | — | See `BillingInterval` |
| `intervalCount` | int | No | `1` | |
| `price` | numeric(12,2) (string) | No | — | |
| `currency` | varchar(3) | No | `USD` | |
| `trialDays` | int | No | `0` | |
| `isActive` | boolean | No | `true` | |
| `isPublic` | boolean | No | `true` | |
| `sortOrder` | int | No | `0` | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `features` → `SubscriptionPlanFeature` (one-to-many).

---

### 4.29 Subscription

**Table:** `subscriptions`  
**Description:** A student's recurring subscription. Created `PENDING_PAYMENT`, active after payment verified.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `subscriptionNumber` | varchar(50) | No | — | Unique index `UQ_subscriptions_subscription_number` |
| `studentId` | UUID | No | — | FK → `students.id` (restrict) |
| `planId` | UUID | No | — | FK → `subscription_plans.id` (restrict) |
| `status` | enum | No | `PENDING_PAYMENT` | See `SubscriptionStatus` |
| `planName` | varchar(150) | No | — | Snapshot |
| `billingInterval` | enum | No | — | See `BillingInterval` |
| `intervalCount` | int | No | `1` | |
| `price` | numeric(12,2) (string) | No | — | Snapshot |
| `currency` | varchar(3) | No | — | Snapshot |
| `trialEndsAt` | timestamptz | Yes | — | |
| `currentPeriodStart` | timestamptz | Yes | — | |
| `currentPeriodEnd` | timestamptz | Yes | — | |
| `nextBillingAt` | timestamptz | Yes | — | Indexed for active subs |
| `cancelAtPeriodEnd` | boolean | No | `false` | |
| `cancelledAt` | timestamptz | Yes | — | |
| `cancellationReason` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `creator` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `student` → `Student` (many-to-one).
- `plan` → `SubscriptionPlan` (many-to-one).
- `billingCycles` → `SubscriptionBillingCycle` (one-to-many).
- `statusHistory` → `SubscriptionStatusHistory` (one-to-many).

---

### 4.30 SubscriptionBillingCycle

**Table:** `subscription_billing_cycles`  
**Description:** One billing period for a subscription, linked to its invoice.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `subscriptionId` | UUID | No | — | FK → `subscriptions.id` (restrict) |
| `invoiceId` | UUID | Yes | — | Unique; FK → `invoices.id` (restrict) |
| `periodStart` | timestamptz | No | — | |
| `periodEnd` | timestamptz | No | — | Check: `period_end > period_start` |
| `amount` | numeric(12,2) (string) | No | — | |
| `currency` | varchar(3) | No | — | |
| `status` | enum | No | `PENDING` | See `BillingCycleStatus` |
| `attemptCount` | int | No | `0` | |
| `lastAttemptAt` | timestamptz | Yes | — | |
| `paidAt` | timestamptz | Yes | — | |
| `failureReason` | text | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `subscription` → `Subscription` (many-to-one).
- `invoice` → `Invoice` (many-to-one, optional).

**Unique:** `(subscriptionId, periodStart, periodEnd)`.

---

### 4.31 Promotion

**Table:** `promotions`  
**Description:** Administrator-defined promotion reducing enrollment price. Never hard-deleted once used; disabled instead.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `name` | varchar(150) | No | — | |
| `code` | varchar(50) | Yes | — | Unique index `UQ_promotions_code` |
| `description` | text | Yes | — | |
| `type` | enum | No | — | See `PromotionType` (`PERCENTAGE`, `FIXED`, `BOGO`, `GROUP`, `EARLY_BIRD`, …) |
| `discountType` | enum | No | — | See `DiscountType` (`PERCENTAGE`, `FIXED`) |
| `discountValue` | numeric(12,2) (string) | Yes | — | Check: `>= 0` |
| `currency` | varchar(3) | No | `USD` | |
| `startAt` | timestamptz | No | — | |
| `endAt` | timestamptz | No | — | Check: `end_at > start_at` |
| `minQuantity` | int | Yes | — | |
| `minOrderAmount` | numeric(12,2) (string) | Yes | — | |
| `maxDiscountAmount` | numeric(12,2) (string) | Yes | — | |
| `usageLimit` | int | Yes | — | Check: `>= 0` |
| `usageLimitPerUser` | int | Yes | — | Check: `>= 0` |
| `buyQuantity` | int | Yes | — | BOGO: seats purchased (check `>= 1`) |
| `freeQuantity` | int | Yes | — | BOGO: seats free (check `>= 1`) |
| `priority` | int | No | `0` | |
| `status` | enum | No | `DRAFT` | See `PromotionStatus` (`DRAFT`, `ACTIVE`, `DISABLED`) |
| `createdBy` / `updatedBy` | UUID | Yes | — | |
| `creator` / `updater` → `User` | many-to-one | Yes | — | (set null) |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `courses` → `PromotionCourse` (one-to-many).
- `categories` → `PromotionCategory` (one-to-many).
- `batches` → `PromotionBatch` (one-to-many).
- `groupTiers` → `PromotionGroupTier` (one-to-many).
- `usages` → `PromotionUsage` (one-to-many).
- `snapshots` → `EnrollmentDiscountSnapshot` (one-to-many).

---

### 4.32 PromotionUsage

**Table:** `promotion_usages`  
**Description:** One redemption of a promotion by a user. `RESERVED` during checkout → `APPLYED` on confirmation → `RELEASED` on expiry/cancellation.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `promotionId` | UUID | No | — | FK → `promotions.id` (restrict) |
| `userId` | UUID | No | — | FK → `users.id` (restrict) |
| `enrollmentId` | UUID | Yes | — | Unique when not null; FK → `enrollments.id` (set null) |
| `status` | enum | No | `RESERVED` | See `PromotionUsageStatus` (`RESERVED`, `APPLIED`, `RELEASED`) |
| `discountAmount` | numeric(12,2) (string) | No | — | Check: `>= 0` |
| `reservedAt` | timestamptz | Yes | — | |
| `appliedAt` | timestamptz | Yes | — | |
| `releasedAt` | timestamptz | Yes | — | |
| `createdAt` | timestamptz | No | — | |

**Relationships:**
- `promotion` → `Promotion` (many-to-one).
- `user` → `User` (many-to-one).
- `enrollment` → `Enrollment` (many-to-one, optional).

---

### 4.33 Certificate

**Table:** `certificates`  
**Description:** Issued certificate with verification info. Kept for historical verification even after revocation; never physically deleted normally.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `certificateNumber` | varchar(50) | No | — | Unique index `UQ_certificates_certificate_number` |
| `verificationCode` | varchar(100) | No | — | Unique index `UQ_certificates_verification_code` |
| `studentId` | UUID | No | — | FK → `students.id` (restrict) |
| `enrollmentId` | UUID | Yes | — | Unique (when not deleted); FK → `enrollments.id` (restrict) |
| `courseId` | UUID | Yes | — | FK → `courses.id` (restrict) |
| `batchId` | UUID | Yes | — | FK → `batches.id` (restrict) |
| `templateId` | UUID | No | — | FK → `certificate_templates.id` (restrict) |
| `templateVersion` | int | No | `1` | |
| `templateSnapshot` | jsonb | Yes | — | |
| `certificateType` | enum | No | — | See `CertificateType` |
| `studentNameSnapshot` | varchar(200) | No | — | |
| `courseTitleSnapshot` | varchar(200) | No | — | |
| `batchCodeSnapshot` | varchar(100) | Yes | — | |
| `completionDate` | date | No | — | |
| `issuedAt` | timestamptz | No | — | |
| `issuedBy` | UUID | No | — | |
| `status` | enum | No | `ISSUED` | See `CertificateStatus` (`ISSUED`, `REVOKED`, …) |
| `pdfUrl` | text | Yes | — | |
| `expiresAt` | timestamptz | Yes | — | |
| `revokedAt` | timestamptz | Yes | — | |
| `revokedBy` | UUID | Yes | — | |
| `revocationReason` | text | Yes | — | |
| `createdBy` / `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Relationships:**
- `student` → `Student` (many-to-one).
- `enrollment` → `Enrollment` (many-to-one).
- `course` → `Course` (many-to-one).
- `batch` → `Batch` (many-to-one).
- `template` → `CertificateTemplate` (many-to-one).

---

### 4.34 CertificateTemplate

**Table:** `certificate_templates`  
**Description:** Reusable design/layout for certificates (branding, heading, body template, layout config).

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `code` | varchar(100) | No | — | Unique index `UQ_certificate_templates_code` |
| `name` | varchar(150) | No | — | |
| `description` | text | Yes | — | |
| `certificateType` | enum | No | — | See `CertificateType` |
| `title` | varchar(200) | No | — | |
| `bodyTemplate` | text | Yes | — | |
| `layoutConfig` | jsonb | Yes | — | |
| `version` | int | No | `1` | |
| `isDefault` | boolean | No | `false` | |
| `isActive` | boolean | No | `true` | |
| `createdBy` / `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

---

### 4.35 CertificateStatusHistory

**Table:** `certificate_status_history`  
**Description:** Append-only audit trail of certificate status transitions.

*(Attributes mirror other status-history tables.)*

---

### 4.36 AttendanceSession

**Table:** `attendance_sessions`  
**Description:** One session per batch on a given date. Starts `DRAFT`, becomes `SUBMITTED`, then `LOCKED`/`CANCELLED`.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `batchId` | UUID | No | — | |
| `courseId` | UUID | Yes | — | |
| `trainerId` | UUID | Yes | — | |
| `sessionTitle` | varchar(255) | Yes | — | |
| `sessionDate` | date | No | — | |
| `startTime` | timestamptz | Yes | — | |
| `endTime` | timestamptz | Yes | — | Check: `end_time > start_time` |
| `status` | varchar(30) | No | `DRAFT` | `DRAFT`/`SUBMITTED`/`LOCKED`/`CANCELLED` |
| `notes` | text | Yes | — | |
| `createdBy` | UUID | Yes | — | |
| `submittedBy` | UUID | Yes | — | |
| `submittedAt` | timestamptz | Yes | — | |
| `lockedAt` | timestamptz | Yes | — | |
| `updatedBy` | UUID | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Unique:** `(batchId, sessionDate)`.

---

### 4.37 AttendanceRecord

**Table:** `attendance_records`  
**Description:** One student's status in one session. `NULL` while draft (not yet `ABSENT`).

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `sessionId` | UUID | No | — | FK → `attendance_sessions.id` |
| `studentId` | UUID | No | — | FK → `students.id` (restrict) |
| `status` | varchar(30) | Yes | — | `PRESENT`/`ABSENT`/`LATE`/`EXCUSED` or NULL |
| `arrivalTime` | timestamptz | Yes | — | |
| `remarks` | text | Yes | — | |
| `markedBy` | UUID | Yes | — | |
| `markedAt` | timestamptz | Yes | — | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

**Unique:** `(sessionId, studentId)`.

---

### 4.38 AttendanceExcuse

**Table:** `attendance_excuses`  
**Description:** Student's absence excuse request with approval workflow.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `attendanceRecordId` | UUID | No | — | |
| `studentId` | UUID | No | — | |
| `reason` | text | No | — | |
| `evidenceFileKey` | varchar(500) | Yes | — | |
| `status` | varchar(30) | No | `PENDING` | `PENDING`/`APPROVED`/`REJECTED`/`CANCELLED` |
| `reviewedBy` | UUID | Yes | — | |
| `reviewedAt` | timestamptz | Yes | — | |
| `reviewNote` | text | Yes | — | |
| `requestedBy` | UUID | No | — | |
| `requestedAt` | timestamptz | No | `CURRENT_TIMESTAMP` | |
| `createdAt` | timestamptz | No | — | |
| `updatedAt` | timestamptz | No | — | |
| `deletedAt` | timestamptz | Yes | — | Soft delete |

---

### 4.39 AuditLog

**Table:** `audit_logs`  
**Description:** Append-only audit record of mutating operations.

| Attribute | Type | Nullable | Default | Constraints / Notes |
|-----------|------|----------|---------|---------------------|
| `id` | UUID (PK) | No | — | |
| `actorUserId` | UUID | Yes | — | FK → `users.id` (set null) |
| `action` | varchar(100) | No | — | e.g. `CERTIFICATE_DOWNLOADED` |
| `entityType` | varchar(100) | No | — | e.g. `CERTIFICATE` |
| `entityId` | UUID | Yes | — | |
| `description` | text | Yes | — | |
| `oldValues` | jsonb | Yes | — | |
| `newValues` | jsonb | Yes | — | |
| `metadata` | jsonb | Yes | — | |
| `ipAddress` | varchar(45) | Yes | — | |
| `userAgent` | text | Yes | — | |
| `requestId` | varchar(100) | Yes | — | |
| `createdAt` | timestamptz | No | — | |

---

### 4.40 LMS Entities

**LearningModule** (`learning_modules`): id, courseId (FK courses), title, description, displayOrder, status (DRAFT/PUBLISHED/ARCHIVED), createdBy/updatedBy, timestamps, soft delete. Relations: course (many-to-one), lessons (one-to-many). Unique `(courseId, displayOrder)`.

**Lesson** (`lessons`): id, moduleId (FK learning_modules), title, description, lessonType (enum), content (text), durationMinutes (int, default 0), isRequired (bool, default true), displayOrder, status (DRAFT/PUBLISHED/ARCHIVED), publishedAt, createdBy/updatedBy, timestamps, soft delete. Relations: module (many-to-one), materials (one-to-many). Unique `(moduleId, displayOrder)`.

**LessonVideo** (`lesson_videos`): id, lessonId (FK lessons), storageProvider (default 'R2'), storageBucket, storageKey (unique), originalFilename, mimeType, fileSizeBytes (bigint), durationSeconds, width, height, processingStatus (enum, default UPLOADING), isActive (default false), uploadedBy (FK users), timestamps, soft delete. One active non-deleted video per lesson (partial unique index).

**LearningMaterial** (`learning_materials`): id, lessonId (FK lessons), title, description, materialType (enum), storageKey, originalFilename, mimeType, fileSizeBytes (bigint), externalUrl, displayOrder (default 1), isDownloadable (default true), createdBy, timestamps, soft delete.

**StudentLmsAccess** (`student_lms_access`): grants/revokes/suspends/restores/extends a student's LMS access to content. Fields include student, access level, start/end dates, status, reason, actor, timestamps.

**LessonProgress**, **StudentProgress**, **Quiz**, **QuizAttempt**, **QuizQuestion**, **QuizAnswer**, **Assignment**, **AssignmentSubmission**: LMS progress/assessment entities tracking student completion, video heartbeats, quiz attempts, and assignment submissions.

### 4.41 Events Entities

**Event** (`events`): id, title, description, category, start/end datetime, location, capacity, status, organizer, timestamps, soft delete.  
**EventCategory** (`event_categories`): id, name, code, description, isActive.  
**EventRegistration** (`event_registrations`): id, eventId, studentId, status (PENDING/CONFIRMED/CANCELLED/ATTENDED), registeredAt, timestamps.  
**EventInvitation** (`event_invitations`): id, eventId, email, token, status, sentAt.  
**EventAnnouncement** (`event_announcements`): id, eventId, title, content, publishedAt.  
**EventSchedule** (`event_schedules`): id, eventId, title, start/end, room. Registration status history tracked separately.

---

## 5. Endpoint Catalog

Base path: `/api/v1`. All IDs are UUIDs. Auth required unless marked **Public**.

### 5.1 Auth (`/auth`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| A1 | POST | `/auth/register` | No | Register a new account (unverified; email OTP sent) |
| A2 | POST | `/auth/verify-email` | No | Verify email with OTP; returns tokens |
| A3 | POST | `/auth/resend-verification` | No | Request a new verification code (cooldown applies) |
| A4 | POST | `/auth/forgot-password` | No | Request password reset OTP (if account exists) |
| A5 | POST | `/auth/reset-password` | No | Reset password using OTP |
| A6 | POST | `/auth/login` | No | Login with email/password; returns tokens |
| A7 | POST | `/auth/change-password` | JWT | Change authenticated user's password (requires prior change if `mustChangePassword`) |
| A8 | POST | `/auth/refresh` | No | Exchange refresh token for new token pair |
| A9 | POST | `/auth/logout` | No | Revoke a refresh token |
| A10 | GET | `/auth/me` | JWT | Get authenticated user profile |
| A11 | GET | `/auth/google` | No | Start Google OAuth (browser redirect) |
| A12 | GET | `/auth/google/callback` | No | Google OAuth callback (redirects to frontend with tokens) |

**A1 — Register** `POST /auth/register`

Request body:
```json
{
  "firstName": "Sok",
  "lastName": "Lim",
  "email": "test@example.com",
  "password": "StrongPassword123"
}
```
- Constraints: `firstName`/`lastName` 2–150 chars; `email` valid ≤255; `password` 8–72 chars.
- Responses: `201` Account created; verify your email. `409` Email already registered.

**A6 — Login** `POST /auth/login`

Request body:
```json
{
  "email": "test@example.com",
  "password": "StrongPassword123"
}
```
Success response (envelope `data`):
```json
{
  "accessToken": "eyJ...",
  "expiresIn": 900,
  "refreshToken": "eyJ...",
  "refreshExpiresIn": 604800
}
```
- Responses: `200` Login successful. `401` Invalid email or password.

**A8 — Refresh** `POST /auth/refresh`

Request body: `{ "refreshToken": "..." }` → `200` new token pair; `401` invalid/expired/revoked.

**A10 — Me** `GET /auth/me` → `200` current user profile (AuthenticatedUser); `401` missing/invalid token.

### 5.2 Users (`/users`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| U1 | POST | `/users` | JWT (Super Admin) | Create a user with temporary password |
| U2 | GET | `/users` | None (controller has no guard) | List all users |
| U3 | GET | `/users/:id` | None | Get a user by ID |
| U4 | PATCH | `/users/:id` | JWT | Update a user |
| U5 | DELETE | `/users/:id` | None | Soft-delete a user (204) |

**U1 — Create user** `POST /users` (Super Admin only)

Request body (`CreateUserDto`):
```json
{
  "email": "newuser@example.com",
  "firstName": "Jane",
  "lastName": "Doe",
  "phone": "+85512345678",
  "status": "active"
}
```
- Responses: `201` User created. `401` missing/invalid token. `403` only Super Admin. `409` email already registered.

**User attributes (response):** matches entity §4.1 (id, firstName, lastName, email, phone, status, isEmailVerified, mustChangePassword, roles, timestamps).

### 5.3 Roles (`/roles`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| R1 | GET | `/roles` | JWT | List roles |
| R2 | GET | `/roles/:id` | JWT | Get role by ID |
| R3 | POST | `/roles` | JWT | Create a role |
| R4 | PATCH | `/roles/:id` | JWT | Update a role |
| R5 | DELETE | `/roles/:id` | JWT | Deactivate a role |
| R6 | POST | `/users/:userId/roles` | JWT | Assign a role to a user |
| R7 | GET | `/users/:userId/roles` | JWT | List a user's roles |
| R8 | DELETE | `/users/:userId/roles/:roleId` | JWT | Remove a role from a user |

**R3 — Create role** `POST /roles`

Request body (`CreateRoleDto`):
```json
{
  "name": "Instructor",
  "code": "INSTRUCTOR",
  "description": "Can manage batches and attendance",
  "isActive": true
}
```

**R6 — Assign role** `POST /users/:userId/roles`

Request body (`AssignRoleDto`):
```json
{
  "roleId": "550e8400-e29b-41d4-a716-446655440000"
}
```

Role attributes: id, name, code, description, isSystem, isActive, createdAt, updatedAt.

### 5.4 Permissions (`/permissions`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| P1 | GET | `/permissions` | JWT + `permissions.read` | List permissions |
| P2 | GET | `/permissions/modules` | JWT + `permissions.read` | List permission modules |
| P3 | GET | `/permissions/roles/:roleId` | JWT + `permissions.read` | Get role's permissions |
| P4 | POST | `/permissions/roles/:roleId` | JWT + `permissions.assign` | Assign permissions to a role |
| P5 | DELETE | `/permissions/roles/:roleId/:permissionId` | JWT + `permissions.assign` | Remove a permission from a role |

**P4 — Assign permissions** `POST /permissions/roles/:roleId`

Request body (`AssignPermissionsDto`):
```json
{
  "permissionIds": ["550e8400-e29b-41d4-a716-446655440001", "..."]
}
```

Permission attributes: id, name, code, module, description, createdAt, updatedAt.

### 5.5 Students (`/students`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| S1 | POST | `/students` | JWT + `students.create` | Register a student |
| S2 | GET | `/students` | JWT + `students.read` | List students (paginated, search, filters) |
| S3 | GET | `/students/:id` | JWT + `students.read` | Get student by ID |
| S4 | PATCH | `/students/:id` | JWT + `students.update` | Update a student |
| S5 | PATCH | `/students/:id/deactivate` | JWT + `students.update` | Deactivate a student |
| S6 | DELETE | `/students/:id` | JWT + `students.delete` | Soft-delete a student |
| S7 | PATCH | `/students/:id/restore` | JWT + `students.update` | Restore a soft-deleted student |

**S1 — Create student** `POST /students`

Request body (`CreateStudentDto`):
```json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "studentCode": "STU-001",
  "firstName": "Sok",
  "lastName": "Lim",
  "gender": "MALE",
  "dateOfBirth": "2005-05-20",
  "email": "sok@example.com",
  "phone": "+85512345678",
  "address": "Phnom Penh",
  "organization": "Acme Corp",
  "position": "Intern",
  "registrationSource": "ADMIN",
  "guardianName": "Lim Parent",
  "guardianPhone": "+85598765432",
  "guardianRelationship": "Father",
  "status": "ACTIVE",
  "notes": ""
}
```
- Responses: `201` created. `404` linked user not found. `409` user already linked.

Student attributes match entity §4.7.

Query params (`QueryStudentDto`): `page`, `limit`, `search`, `status`, `registrationSource`, `isGuest`, `gender`.

### 5.6 Trainers (`/trainers`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| T1 | POST | `/trainers` | JWT + `trainers.create` | Register a trainer |
| T2 | GET | `/trainers` | JWT + `trainers.read` | List trainers |
| T3 | GET | `/trainers/me` | JWT + `trainers.read` | Current trainer profile |
| T4 | GET | `/trainers/:id` | JWT + `trainers.read` | Get trainer by ID |
| T5 | PATCH | `/trainers/me` | JWT + `trainers.update` | Update current trainer profile |
| T6 | PATCH | `/trainers/:id` | JWT + `trainers.update` | Update a trainer |
| T7 | PATCH | `/trainers/:id/deactivate` | JWT + `trainers.update` | Deactivate a trainer |
| T8 | DELETE | `/trainers/:id` | JWT + `trainers.delete` | Soft-delete a trainer |
| T9 | PATCH | `/trainers/:id/restore` | JWT + `trainers.update` | Restore a trainer |

Trainer attributes match entity §4.8. Query params (`QueryTrainerDto`): `page`, `limit`, `search`, `status`, `specialization`, `employmentType`.

### 5.7 Course Categories (`/course-categories`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| C1 | POST | `/course-categories` | JWT + `course_categories.create` | Create a category |
| C2 | GET | `/course-categories` | JWT + `course_categories.read` | List categories |
| C3 | GET | `/course-categories/:id` | JWT + `course_categories.read` | Get category by ID |
| C4 | PATCH | `/course-categories/:id` | JWT + `course_categories.update` | Update/deactivate a category |

**C1 — Create category** `POST /course-categories`

Request body (`CreateCourseCategoryDto`):
```json
{
  "name": "Web Development",
  "code": "WEBDEV",
  "description": "Web development courses",
  "isActive": true
}
```
- Responses: `201` created. `409` name or code exists.

Category attributes: id, name, code, description, isActive, createdAt, updatedAt.

### 5.8 Courses (`/courses`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| CR1 | POST | `/courses` | JWT + `courses.create` | Create a course |
| CR2 | GET | `/courses` | JWT + `courses.read` | List courses |
| CR3 | GET | `/courses/:id` | JWT + `courses.read` | Get course by ID |
| CR4 | PATCH | `/courses/:id` | JWT + `courses.update` | Update a course |
| CR5 | PATCH | `/courses/:id/publish` | JWT + `courses.publish` | Publish a draft course |
| CR6 | PATCH | `/courses/:id/archive` | JWT + `courses.archive` | Archive a course |
| CR7 | DELETE | `/courses/:id` | JWT + `courses.delete` | Soft-delete a course |

**CR1 — Create course** `POST /courses`

Request body (`CreateCourseDto`):
```json
{
  "categoryId": "550e8400-e29b-41d4-a716-446655440000",
  "title": "Full Stack Web Development",
  "shortDescription": "Learn frontend and backend web development.",
  "description": "A practical course covering HTML, CSS, JavaScript, React, Node.js, and PostgreSQL.",
  "learningObjectives": ["Understand HTML and CSS", "Build REST APIs"],
  "level": "BEGINNER",
  "learningMode": "ONLINE",
  "durationHours": 120,
  "price": "150.00",
  "currency": "USD",
  "thumbnailUrl": "https://example.com/course-thumbnail.jpg"
}
```
- Responses: `201` created. `404` active category not found. `409` course code or slug conflict.

Course attributes match entity §4.10. Query params (`QueryCourseDto`): `page`, `limit`, `search`, `categoryId`, `level`, `status`, `learningMode`.

### 5.9 Batches (`/batches`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| B1 | POST | `/batches` | JWT + `batches.create` | Create a batch for a published course |
| B2 | GET | `/batches` | JWT + `batches.read` | List batches |
| B3 | GET | `/batches/:id` | JWT + `batches.read` | Get batch by ID |
| B4 | PATCH | `/batches/:id` | JWT + `batches.update` | Update a batch |
| B5 | PATCH | `/batches/:id/status` | JWT + `batches.change_status` | Change batch status (validated transitions) |
| B6 | DELETE | `/batches/:id` | JWT + `batches.delete` | Soft-delete a batch |

**B1 — Create batch** `POST /batches`

Request body (`CreateBatchDto`):
```json
{
  "courseId": "550e8400-e29b-41d4-a716-446655440000",
  "name": "Full Stack Web Development - Batch A",
  "description": "Weekend full-stack development class.",
  "startDate": "2027-01-10",
  "endDate": "2027-04-10",
  "enrollmentStartDate": "2026-12-20",
  "enrollmentEndDate": "2027-01-09",
  "capacity": 25,
  "price": "150.00",
  "currency": "USD"
}
```
- Responses: `201` created. `400` invalid dates or course. `409` batch code conflict.

**B5 — Change status** `PATCH /batches/:id/status`

Request body (`ChangeBatchStatusDto`):
```json
{
  "status": "ONGOING",
  "reason": "Batch is ready to start"
}
```

Batch attributes match entity §4.11. Query params (`QueryBatchDto`): `page`, `limit`, `search`, `courseId`, `status`, `isPubliclyAvailable`.

### 5.10 Enrollments (`/enrollments`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| E1 | POST | `/enrollments` | JWT + `enrollments.create` | Create an enrollment (student in a batch) |
| E2 | GET | `/enrollments` | JWT + `enrollments.read` | List enrollments |
| E3 | GET | `/enrollments/:id` | JWT + `enrollments.read` | Get enrollment by ID |
| E4 | PATCH | `/enrollments/:id` | JWT + `enrollments.update` | Update enrollment notes |
| E5 | PATCH | `/enrollments/:id/status` | JWT + `enrollments.change_status` | Change enrollment status |
| E6 | DELETE | `/enrollments/:id` | JWT + `enrollments.delete` | Soft-delete a cancelled enrollment |

**E1 — Create enrollment** `POST /enrollments`

Request body (`CreateEnrollmentDto`):
```json
{
  "studentId": "550e8400-e29b-41d4-a716-446655440000",
  "batchId": "550e8400-e29b-41d4-a716-446655440001",
  "promoCode": "EARLY20",
  "groupParticipantCount": 3,
  "notes": "Internal staff notes"
}
```
- `basePrice`, `discountAmount`, `finalPrice`, `currency`, `status` are server-calculated; client cannot set them.
- Responses: `201` created. `400` invalid student/batch/discount. `404` student or batch not found. `409` batch full or duplicate enrollment.

Enrollment attributes match entity §4.15.

### 5.11 Payments (`/payments`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| PY1 | POST | `/payments` | JWT + `payments.create` | Record a payment against an enrollment |
| PY2 | GET | `/payments` | JWT + `payments.read` | List payments |
| PY3 | GET | `/payments/balance/:enrollmentId` | JWT + `payments.read` | Calculate outstanding balance |
| PY4 | GET | `/payments/:id` | JWT + `payments.read` | Get payment with history/refunds |
| PY5 | PATCH | `/payments/:id/verify` | JWT + `payments.verify` | Verify pending/processing payment + issue receipt |
| PY6 | PATCH | `/payments/:id/reject` | JWT + `payments.verify` | Reject pending/processing payment |

**PY1 — Create payment** `POST /payments`

Request body (`CreatePaymentDto`):
```json
{
  "idempotencyKey": "idem-abc-123",
  "enrollmentId": "550e8400-e29b-41d4-a716-446655440000",
  "invoiceId": "550e8400-e29b-41d4-a716-446655440002",
  "amount": "130.00",
  "method": "KHQR",
  "provider": "BAKONG",
  "transactionReference": "TXN-20270110-001",
  "proofUrl": "https://storage.example.com/proofs/xxx.png",
  "notes": "Installment 1"
}
```
- `enrollmentId` required for course-fee payments; omit for membership/invoice-based payments.
- New payments are `PENDING`. `idempotencyKey` prevents duplicate recording.
- Responses: `201` recorded. `400` invalid amount/enrollment/overpayment. `404` enrollment not found. `409` duplicate idempotency key or transaction reference.

**PY3 — Balance** `GET /payments/balance/:enrollmentId` → `200` balance summary (total, paid, outstanding, refunded); `404` enrollment not found.

**PY5 — Verify** `PATCH /payments/:id/verify`

Request body (`VerifyPaymentDto`):
```json
{
  "reason": "Payment verified via bank statement"
}
```
- `403` caller cannot verify their own payment. `409` enrollment balance requires reconciliation.
- Responses: `200` verified. `400` not pending/processing. `404` not found.

Payment attributes match entity §4.17.

### 5.12 Invoices (`/invoices`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| I1 | POST | `/invoices` | JWT + `invoices.create` | Create and issue an invoice for an enrollment |
| I2 | GET | `/invoices` | JWT + `invoices.read` | List invoices |
| I3 | GET | `/invoices/:id/pdf` | JWT + `invoices.read` | Download invoice PDF (raw binary) |
| I4 | GET | `/invoices/:id` | JWT + `invoices.read` | Get invoice with items/history/balance |
| I5 | POST | `/invoices/:id/void` | JWT + `invoices.void` | Void an invoice with no active payments |

**I1 — Create invoice** `POST /invoices`

Request body (`CreateInvoiceDto`):
```json
{
  "enrollmentId": "550e8400-e29b-41d4-a716-446655440000",
  "dueDate": "2027-02-10",
  "billingPurpose": "enrollment_fee",
  "notes": "Tuition fee"
}
```
- Prices/totals/currency calculated by backend from enrollment.
- Responses: `201` created and issued. `400` enrollment not billable/invalid pricing. `404` enrollment not found. `409` invoice already exists for this billing purpose.

**I3 — PDF** `GET /invoices/:id/pdf` → returns `application/pdf` binary with `Content-Disposition: attachment`; `404` if not found.

Invoice attributes match entity §4.21; items match §4.22.

### 5.13 Receipts (`/receipts`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| RC1 | GET | `/receipts/payment/:paymentId` | JWT + `receipts.read` | Find receipt for a successful payment |
| RC2 | GET | `/receipts/:id/pdf` | JWT + `receipts.read` | Download receipt PDF (raw binary) |
| RC3 | GET | `/receipts/:id` | JWT + `receipts.read` | Get receipt by ID |

Receipt attributes match entity §4.24.

### 5.14 Memberships (`/memberships`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| M1 | POST | `/memberships/purchase` | JWT + `memberships.purchase` | Purchase membership for authenticated student |
| M2 | POST | `/memberships/admin/purchase` | JWT + `memberships.purchase` (+ALL scope) | Purchase membership on behalf of a student |
| M3 | GET | `/memberships` | JWT + `memberships.read` | List memberships (data scope) |
| M4 | GET | `/memberships/:id` | JWT + `memberships.read` | Get membership |
| M5 | PATCH | `/memberships/:id/cancel` | JWT + `memberships.cancel` | Cancel pending/active membership |
| M6 | POST | `/memberships/:id/renew` | JWT + `memberships.renew` | Create renewal membership + invoice |

**M1 — Purchase** `POST /memberships/purchase`

Request body (`PurchaseMembershipDto`):
```json
{
  "planId": "550e8400-e29b-41d4-a716-446655440000",
  "notes": "Annual membership"
}
```
- Resolves student from authenticated user. `409` if student already has pending/active membership.
- Responses: `201` pending membership + invoice created. `409` already pending/active.

**M2 — Admin purchase** `POST /memberships/admin/purchase`

Request body (`AdminPurchaseMembershipDto`): `{ "studentId": "...", "planId": "...", "notes": "..." }` + `ALL` data scope required, else `403`.

Membership attributes match entity §4.26; plan attributes §4.25.

### 5.15 Subscriptions (`/subscriptions`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| SB1 | POST | `/subscriptions/subscribe` | JWT + `subscriptions.create` | Subscribe authenticated student to a plan |
| SB2 | POST | `/subscriptions/admin/subscribe` | JWT + `subscriptions.create` (+ALL scope) | Subscribe a student on their behalf |
| SB3 | GET | `/subscriptions` | JWT + `subscriptions.read` | List subscriptions (data scope) |
| SB4 | GET | `/subscriptions/:id` | JWT + `subscriptions.read` | Get subscription |
| SB5 | GET | `/subscriptions/:id/billing-cycles` | JWT + `subscriptions.read` | List billing cycles |
| SB6 | PATCH | `/subscriptions/:id/cancel` | JWT + `subscriptions.cancel` | Cancel immediately or at period end |
| SB7 | POST | `/subscriptions/:id/retry-payment` | JWT + `subscriptions.retry_payment` | Prepare outstanding invoice for retry |
| SB8 | PATCH | `/subscriptions/:id/pause` | JWT + `subscriptions.manage` | Pause an active subscription |
| SB9 | PATCH | `/subscriptions/:id/resume` | JWT + `subscriptions.manage` | Resume a paused subscription |

**SB6 — Cancel** `PATCH /subscriptions/:id/cancel`

Request body (`CancelSubscriptionDto`):
```json
{
  "cancelAtPeriodEnd": true,
  "reason": "Moving abroad"
}
```

**SB7 — Retry payment** `POST /subscriptions/:id/retry-payment`

Request body (`RetryBillingDto`):
```json
{
  "paymentMethod": "KHQR",
  "provider": "BAKONG"
}
```
→ `201` billing cycle and invoice ready for payment retry.

Subscription attributes match §4.29; plan §4.28; billing cycle §4.30.

### 5.16 Promotions (`/promotions`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| PR1 | POST | `/promotions/preview` | JWT + `enrollments.create` | Preview enrollment price with winning discount |
| PR2 | POST | `/promotions` | JWT + `promotions.create` | Create a promotion |
| PR3 | GET | `/promotions` | JWT + `promotions.read` | List promotions |
| PR4 | GET | `/promotions/usage-overview` | JWT + `promotions.reports.read` | Usage statistics across all promotions |
| PR5 | GET | `/promotions/:id` | JWT + `promotions.read` | Get promotion by ID |
| PR6 | GET | `/promotions/:id/usage-summary` | JWT + `promotions.usage.read` | Usage summary for one promotion |
| PR7 | GET | `/promotions/:id/usages` | JWT + `promotions.usage.read` | Paginated redemption history |
| PR8 | GET | `/promotions/:id/remaining-capacity` | JWT + `promotions.usage.read` | Remaining usage capacity |
| PR9 | GET | `/promotions/:id/export` | JWT + `promotions.usage.export` | Export usage history as CSV |
| PR10 | PATCH | `/promotions/:id` | JWT + `promotions.update` | Update a promotion |
| PR11 | POST | `/promotions/:id/activate` | JWT + `promotions.activate` | Activate a promotion |
| PR12 | POST | `/promotions/:id/disable` | JWT + `promotions.disable` | Disable a promotion |

**PR1 — Preview discount** `POST /promotions/preview`

Request body (`PreviewDiscountDto`):
```json
{
  "batchId": "550e8400-e29b-41d4-a716-446655440000",
  "promoCode": "EARLY20",
  "groupParticipantCount": 3
}
```
→ `200` price preview (original, discount, final amount); `400` invalid batch price; `404` batch not found.

**PR2 — Create promotion** `POST /promotions`

Request body (`CreatePromotionDto`):
```json
{
  "name": "Early Bird 20%",
  "code": "EARLY20",
  "description": "20% off for early registrations",
  "type": "EARLY_BIRD",
  "discountType": "PERCENTAGE",
  "discountValue": "20.00",
  "currency": "USD",
  "startAt": "2027-01-01T00:00:00Z",
  "endAt": "2027-02-01T00:00:00Z",
  "minQuantity": 1,
  "usageLimit": 100,
  "usageLimitPerUser": 1,
  "priority": 10,
  "status": "DRAFT"
}
```
- Responses: `201` created. `400` invalid config. `409` code conflict.

Promotion attributes match §4.31; usage §4.32.

### 5.17 Certificates

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| CE1 | GET | `/certificates/my-certificates` | JWT + `certificates.read.own` | List authenticated student's certificates |
| CE2 | GET | `/certificates/my-certificates/:id` | JWT + `certificates.read.own` | View certificate detail |
| CE3 | GET | `/certificates/my-certificates/:id/download` | JWT + `certificates.download.own` | Download certificate PDF (raw binary) |

Certificate attributes match §4.33; template §4.34.

Admin certificate endpoints (issuance, templates, revocation) exist under `certificates/controllers/` with permissions `certificates.*`.

### 5.18 LMS

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| LM1 | POST | `/lessons/:lessonId/materials/upload` | JWT + `lms.material.create` | Upload a learning material (multipart) |
| LM2 | POST | `/lessons/:lessonId/materials/link` | JWT + `lms.material.create` | Create a learning material link |
| LM3 | GET | `/lessons/:lessonId/materials` | JWT + `lms.material.read` | List materials for a lesson |
| LM4 | PATCH | `/learning-materials/:id` | JWT + `lms.material.update` | Update a material |
| LM5 | GET | `/learning-materials/:id/download` | JWT + `lms.material.download` | Get signed download URL |

**Learning Modules** (`/courses/:courseId/learning-modules`, `/learning-modules/:id`): create, list, get, update, reorder, publish, archive (`lms.module.*`).

**Lessons** (`/learning-modules/:moduleId/lessons`, `/lessons/:id`): create, list, get, update, reorder, publish, archive (`lms.lesson.*`).

**Lesson Videos** (`/lessons/:lessonId/videos/upload-url`, `/lesson-videos/:id`, …): create upload URL (S3/R2 presigned), complete upload, list, get, update, playback URL (signed), archive, delete (`lms.video.*`).

**Learning Progress** (`/lessons/:lessonId/progress/start`, `/progress`, `/progress/complete`, `/lesson-videos/:videoId/progress/heartbeat`, `/lms-progress/my-progress/…`): start lesson, get progress, complete text lesson, video heartbeat, module/course/student overview (`lms.progress.*`).

**Student LMS Access** (`/lms-access/grant`, `/lms-access`, `/lms-access/:id`, `/lms-access/my-access`, `/lms-access/:id/suspend|restore|revoke|extend`, `/lessons/:lessonId/access/validate`): grant/suspend/restore/revoke/extend access, validate lesson access (`lms.access.*`).

**Learning Reports** (`/lms-progress/students/:studentId`, `/lms-progress/batches/:batchId`, `/lms-progress/courses/:courseId`): progress reports (`lms.progress.report`).

### 5.19 Notifications (`/notifications`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| N1 | GET | `/notifications` | JWT + `notifications.read` | List notifications |
| N2 | GET | `/notifications/unread-count` | JWT + `notifications.read` | Unread count |
| N3 | GET | `/notifications/:id` | JWT + `notifications.read` | Get notification |
| N4 | PATCH | `/notifications/:id/read` | JWT + `notifications.read` | Mark as read |
| N5 | PATCH | `/notifications/read-all` | JWT + `notifications.read` | Mark all as read |
| N6 | DELETE | `/notifications/:id` | JWT + `notifications.read` | Hide notification |
| N7 | GET | `/notifications/preferences` | JWT + `notifications.read` | Get preferences |
| N8 | PATCH | `/notifications/preferences` | JWT + `notifications.update` | Update preferences |

### 5.20 Attendance (`/attendance`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| AT1 | POST | `/attendance/sessions` | JWT + `attendance.create` | Open an attendance session |
| AT2 | GET | `/attendance/sessions` | JWT + `attendance.read` | List sessions |
| AT3 | GET | `/attendance/sessions/:id` | JWT + `attendance.read` | Get session |
| AT4 | GET | `/attendance/sessions/:id/review` | JWT + `attendance.read` | Review before submission |
| AT5 | GET | `/attendance/sessions/:id/records` | JWT + `attendance.read` | Get student list for session |
| AT6 | POST | `/attendance/sessions/:id/mark` | JWT + `attendance.update` | Mark individual attendance |
| AT7 | POST | `/attendance/sessions/:id/mark-all-present` | JWT + `attendance.update` | Mark all unmarked present |
| AT8 | PATCH | `/attendance/sessions/:id/mark-all-present` | JWT + `attendance.update` | Mark all unmarked with remarks |
| AT9 | PATCH | `/attendance/sessions/:id/records/:recordId` | JWT + `attendance.update` | Update single record |
| AT10 | PATCH | `/attendance/sessions/:id/submit` | JWT + `attendance.submit` | Submit draft session |
| AT11 | POST | `/attendance/sessions/:id/lock` | JWT + `attendance.update` | Lock submitted session |
| AT12 | PATCH | `/attendance/:id` | JWT + `attendance.update` | Update draft session |
| AT13 | PATCH | `/attendance/:id/cancel` | JWT + `attendance.update` | Cancel draft session |
| AT14 | PATCH | `/attendance/records/:id/correct` | JWT + `attendance.correct` | Correct submitted record |
| AT15 | POST | `/attendance/excuses` | JWT + `attendance.excuse.request` | Request absence excuse |
| AT16 | PATCH | `/attendance/excuses/:id/approve` | JWT + `attendance.excuse.approve` | Approve/reject excuse |
| AT17 | GET | `/attendance/excuses/my` | JWT + `attendance.excuses.view_own` | My excuse requests |
| AT18 | GET | `/attendance/admin/excuses` | JWT + `attendance.excuses.view` | List excuse requests (staff) |
| AT19 | GET | `/attendance/admin/excuses/:id` | JWT + `attendance.excuses.view` | Get excuse request |
| AT20 | PATCH | `/attendance/admin/excuses/:id/reject` | JWT + `attendance.excuses.review` | Reject excuse |
| AT21 | GET | `/attendance/students/me/records` | JWT + `attendance.read` | My attendance history |
| AT22–AT30 | GET | `/attendance/reports/*` | JWT + `attendance.reports.read` | Various reports (overview, student, course, batch, trainer, absences, late, trends) |

### 5.21 Audit Logs (`/audit-logs`)

| # | Method | Path | Auth | Summary |
|---|--------|------|------|---------|
| AL1 | GET | `/audit-logs` | JWT + `audit_logs.read` | List audit history (filters + pagination) |
| AL2 | GET | `/audit-logs/:id` | JWT + `audit_logs.read` | View a single audit record |

Query params (`QueryAuditLogDto`): `page`, `limit`, `actorUserId`, `action`, `entityType`, `entityId`, `startDate`, `endDate`. `endDate` must be > `startDate` else `400`.

### 5.22 Public (`/public`) — no auth

| # | Method | Path | Rate Limit | Summary |
|---|--------|------|------------|---------|
| PB1 | GET | `/public/courses` | 60/60s | List public courses |
| PB2 | GET | `/public/courses/:slug` | 60/60s | Get course by slug |
| PB3 | GET | `/public/courses/:slug/batches` | 60/60s | Get batches for a course |
| PB4 | POST | `/public/enrollments/guest` | 5/300s | Submit guest enrollment |
| PB5 | POST | `/public/guest-enrollments/verify/request` | 5/300s | Request guest verification code |
| PB6 | POST | `/public/guest-enrollments/verify/confirm` | 10/300s | Confirm guest + issue token |
| PB7 | GET | `/public/guest-enrollments/me` | 30/60s | Get guest registration (guest token) |
| PB8 | POST | `/public/guest-enrollments/payment` | 5/300s | Initiate guest payment (guest token) |
| PB9 | GET | `/public/guest-enrollments/payment/status` | 30/60s | Get guest payment status (guest token) |

> Note: the controller also applies `JwtAuthGuard` on catalog routes in code, but the class is marked `@Public()` and documented as browsable without logging in; rate limiting always applies.

**PB4 — Guest enrollment** `POST /public/enrollments/guest`

Request body (`GuestEnrollmentDto`):
```json
{
  "firstName": "Sok",
  "lastName": "Lim",
  "email": "sok@example.com",
  "phone": "+85512345678",
  "batchId": "550e8400-e29b-41d4-a716-446655440000",
  "promoCode": "EARLY20"
}
```
→ `201` guest enrollment submitted; creates a pending student (isGuest=true) and a verification flow.

**PB6 — Confirm guest** `POST /public/guest-enrollments/verify/confirm`

Request body (`ConfirmGuestVerificationDto`):
```json
{
  "email": "sok@example.com",
  "otp": "123456",
  "guestReference": "..."
}
```
→ issues a guest token used for `PB7`–`PB9`.

---

## 6. Rate Limiting

Rate limiting is applied per-route via the `RateLimit` decorator (`points` = max requests, `duration` = window seconds), backed by Redis. Exceeding the limit returns `429 Too Many Requests`.

Public endpoint limits:
- `GET /public/courses*`: 60 requests / 60s
- `POST /public/enrollments/guest`: 5 requests / 300s
- `POST /public/guest-enrollments/verify/request`: 5 requests / 300s
- `POST /public/guest-enrollments/verify/confirm`: 10 requests / 300s
- `GET /public/guest-enrollments/me`: 30 requests / 60s
- `POST /public/guest-enrollments/payment`: 5 requests / 300s
- `GET /public/guest-enrollments/payment/status`: 30 requests / 60s

Auth endpoints (register, login, forgot-password, reset-password, verify-email, resend-verification) are also rate-sensitive to prevent brute force/OTP abuse.

---

## 7. Entity Relationship Diagram (textual)

```
users 1:1 (optional) students          (user_id unique, nullable)
users 1:1 (optional) trainers          (user_id unique, nullable)
users 1:N user_roles                   (user_roles.user_id → users.id)
roles 1:N user_roles                   (role_id → roles.id)
roles 1:N role_permissions             (role_id → roles.id)
permissions 1:N role_permissions       (permission_id → permissions.id)
role_permissions N:1 roles             (data scope OWN/ALL)
role_permissions N:1 permissions

students 1:N enrollments               (student_id → students.id)
batches 1:N enrollments                (batch_id → batches.id)
courses 1:N batches                    (course_id → batches.id)
course_categories 1:N courses          (category_id → course_categories.id)
batches 1:N batch_trainers             (batch_id → batches.id)
trainers 1:N batch_trainers            (trainer_id → trainers.id)
batches 1:N batch_schedules            (batch_id → batches.id)
batches 1:N batch_status_history       (batch_id → batches.id)

enrollments 1:N payments               (enrollment_id → payments.id)
invoices 1:N payments                  (invoice_id → payments.id)
students 1:N payments                  (student_id → payments.id)
payments 1:N payment_refunds           (payment_id → payment_refunds.id)
payments 1:N payment_status_history
payment_refunds 1:N payment_refund_status_history
payments 1:1 payment_receipts          (payment_id unique)

students 1:N student_memberships       (student_id → student_memberships.id)
membership_plans 1:N student_memberships (plan_id → membership_plans.id)
student_memberships 1:N membership_status_history
membership_plans 1:N membership_plan_benefits

students 1:N subscriptions             (student_id → subscriptions.id)
subscription_plans 1:N subscriptions   (plan_id → subscription_plans.id)
subscriptions 1:N subscription_billing_cycles
invoices 1:N subscription_billing_cycles (invoice_id unique per cycle)
subscriptions 1:N subscription_status_history

promotions 1:N promotion_usages        (promotion_id → promotion_usages.id)
users 1:N promotion_usages             (user_id → users.id)
promotion_usages N:1 enrollments (optional)
promotions 1:N promotion_course|category|batch|group_tier
enrollments 1:N enrollment_status_history
enrollments 1:N enrollment_discount_snapshots (via promotions)

courses 1:N learning_modules           (course_id → learning_modules.id)
learning_modules 1:N lessons           (module_id → lessons.id)
lessons 1:N learning_materials         (lesson_id → learning_materials.id)
lessons 1:N lesson_videos              (lesson_id → lesson_videos.id)

students 1:N attendance_sessions (via batch) … attendance_sessions 1:N attendance_records
attendance_records 1:N (students)      attendance_excuses 1:N attendance_records

users 1:N refresh_tokens               (user_id → refresh_tokens.id)
users 1:N audit_logs                   (actor_user_id → audit_logs.id)
certificates 1:N students|courses|batches|enrollments|templates
```

Key relationships summary:
- **User** ↔ **Student** / **Trainer**: zero-or-one (unique nullable FK).
- **User** → **Roles** (many-to-many via `user_roles`) → **Permissions** (many-to-many via `role_permissions`, with data scope).
- **Course** → **Batches** → **Enrollments** → **Payments** → **Receipts/Refunds**.
- **Enrollment** → **Invoices** → **InvoiceItems**; **Invoices** also for memberships/subscriptions.
- **Subscriptions** → **BillingCycles** → **Invoices**.
- **LMS**: Courses → Modules → Lessons → (Materials, Videos); Students → Progress; Students → LmsAccess.
- **Attendance**: Batches → Sessions → Records; Records → Excuses.
- **Certificates**: issued per Student + Enrollment + Course + Batch + Template.

---

## 8. Error Code Reference

Standard HTTP status codes used:

| Code | Name | Meaning |
|------|------|---------|
| 200 | OK | Request successful |
| 201 | Created | Resource created |
| 204 | No Content | Successful delete (no body) |
| 400 | Bad Request | Validation failed / invalid input / invalid state transition |
| 401 | Unauthorized | Missing/invalid token, invalid code/credentials |
| 403 | Forbidden | Insufficient permissions or data scope; caller cannot verify own payment |
| 404 | Not Found | Resource does not exist |
| 409 | Conflict | Duplicate email/code/slug, batch full, duplicate enrollment, invalid status transition, already-linked user, invoice already exists |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Internal Server Error | Unexpected error (message genericized) |

Error envelope example (validation `400`):
```json
{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed.",
  "details": [
    { "field": "email", "messages": ["email must be an email address"] },
    { "field": "password", "messages": ["password must be longer than or equal to 8 characters"] }
  ],
  "timestamp": "2027-01-10T09:00:00.000Z",
  "path": "/api/v1/auth/register",
  "requestId": "req_abc123"
}
```

Error envelope example (auth `401`):
```json
{
  "success": false,
  "statusCode": 401,
  "error": "Unauthorized",
  "message": "Invalid email or password",
  "details": null,
  "timestamp": "2027-01-10T09:00:00.000Z",
  "path": "/api/v1/auth/login",
  "requestId": "req_abc123"
}
```

Common business errors:
- `409 Email is already registered` — register / create-user / update-user.
- `409 Batch full or duplicate enrollment` — create enrollment.
- `409 Duplicate idempotency key or transaction reference` — create payment.
- `403 Caller cannot verify their own payment` — verify payment.
- `409 Student already has a pending or active membership` — purchase membership.
- `403 Caller does not have an ALL data scope` — admin membership/subscription purchase.
- `400 Invalid status transition` — change batch/enrollment status.
- `400 Session already submitted` / `Session not draft` — attendance operations.
- `404 Student is not deleted` — restore when not soft-deleted.
- `500 An unexpected error occurred.` — server error (genericized; real message logged with `requestId`).

---

## 9. Developer Quick-Start Examples

### 9.1 Register, verify, and log in (curl)

```bash
BASE="http://localhost:4000/api/v1"

# 1. Register
curl -X POST "$BASE/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Sok","lastName":"Lim","email":"sok@example.com","password":"StrongPassword123"}'

# 2. Verify email with OTP (code sent to email)
curl -X POST "$BASE/auth/verify-email" \
  -H "Content-Type: application/json" \
  -d '{"email":"sok@example.com","code":"123456"}'
# Response data: { accessToken, expiresIn, refreshToken, refreshExpiresIn }

# 3. Login (alternative to steps 1-2)
curl -X POST "$BASE/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"sok@example.com","password":"StrongPassword123"}'

# 4. Use access token
TOKEN="eyJ..."
curl -X GET "$BASE/auth/me" -H "Authorization: Bearer $TOKEN"
```

### 9.2 Refresh tokens

```bash
curl -X POST "$BASE/auth/refresh" \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"eyJ..."}'
# → new { accessToken, refreshToken, ... }

# Revoke on logout
curl -X POST "$BASE/auth/logout" \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"eyJ..."}'
```

### 9.3 Create a course, batch, and enroll a student (Super Admin)

```bash
ADMIN_TOKEN="eyJ..."

# Create course
curl -X POST "$BASE/courses" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"categoryId":"...","title":"Web Dev","durationHours":120,"price":"150.00"}'

# Publish course
curl -X PATCH "$BASE/courses/<courseId>/publish" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Create batch
curl -X POST "$BASE/batches" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"courseId":"<courseId>","name":"Batch A","startDate":"2027-01-10","endDate":"2027-04-10","enrollmentStartDate":"2026-12-20","enrollmentEndDate":"2027-01-09","capacity":25}'

# Start batch
curl -X PATCH "$BASE/batches/<batchId>/status" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"ONGOING","reason":"Ready to start"}'

# Create student + enroll
curl -X POST "$BASE/students" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"studentCode":"STU-001","firstName":"Sok","lastName":"Lim","status":"ACTIVE"}'

curl -X POST "$BASE/enrollments" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<studentId>","batchId":"<batchId>","promoCode":"EARLY20"}'
```

### 9.4 Record and verify a payment

```bash
# Record payment (PENDING)
curl -X POST "$BASE/payments" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"enrollmentId":"<enrollmentId>","invoiceId":"<invoiceId>","amount":"130.00","method":"KHQR","provider":"BAKONG","idempotencyKey":"idem-001"}'

# Check balance
curl -X GET "$BASE/payments/balance/<enrollmentId>" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Verify payment (issues receipt)
curl -X PATCH "$BASE/payments/<paymentId>/verify" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Verified via bank statement"}'
```

### 9.5 Public course catalog + guest enrollment

```bash
# Browse courses (rate limited: 60/60s)
curl "$BASE/public/courses?page=1&limit=20"

# Get course by slug
curl "$BASE/public/courses/web-development"

# Guest enrollment
curl -X POST "$BASE/public/enrollments/guest" \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Sok","lastName":"Lim","email":"sok@example.com","batchId":"<batchId>"}'

# Request verification code
curl -X POST "$BASE/public/guest-enrollments/verify/request" \
  -H "Content-Type: application/json" \
  -d '{"email":"sok@example.com"}'

# Confirm with OTP → returns guest token
curl -X POST "$BASE/public/guest-enrollments/verify/confirm" \
  -H "Content-Type: application/json" \
  -d '{"email":"sok@example.com","otp":"123456","guestReference":"..."}'

# Use guest token for payment
GUEST_TOKEN="..."
curl -X POST "$BASE/public/guest-enrollments/payment" \
  -H "Authorization: Bearer $GUEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"provider":"ABA_PAYWAY"}'
```

### 9.6 JavaScript/TypeScript fetch helper

```typescript
const BASE = "http://localhost:4000/api/v1";

async function request(path: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string,string> = { ...(opts.headers as Record<string,string>) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (opts.body && !(opts.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  const body = res.headers.get("content-type")?.includes("application/json")
    ? await res.json()
    : await res.text();
  if (!res.ok) throw new Error(JSON.stringify(body));
  return body; // success envelope: { success, statusCode, message, data, meta, ... }
}

// usage
const { data: tokens } = await request("/auth/login", { method: "POST", body: { email, password } });
const { data: user } = await request("/auth/me", {}, tokens.accessToken);
```

---

## 10. Notes for Integrators

- **Monetary values:** send and receive amounts as strings (e.g. `"150.00"`) to preserve precision; never use JSON numbers for currency.
- **UUIDs:** all resource identifiers are UUIDs; pass them as strings in paths and bodies.
- **Idempotency:** payment creation supports an `idempotencyKey`; reuse the same key to safely retry a payment request.
- **Soft deletes:** `DELETE` endpoints soft-delete (`deletedAt`); use `/restore` variants where offered.
- **File endpoints:** invoice/receipt/certificate PDFs and LMS downloads return raw binary (`application/pdf`) or signed URLs; they bypass the JSON response envelope (`@SkipResponseTransform()`).
- **OAuth callback:** Google tokens are delivered in the frontend query string for this integration; production should switch to HttpOnly cookies or a one-time code exchange.
- **Request ID:** every response includes `requestId`; include it when reporting errors so server logs can be traced.
- **Pagination:** list endpoints accept `page` and `limit`; responses include `meta.pagination` (page, limit, total).
- **Data scope:** list endpoints are filtered by the caller's role data scope (`OWN` vs `ALL`); `ALL` is required for cross-student admin operations (membership/subscription admin purchase).
