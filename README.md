# HRMS-backend

Backend API for an AI-powered Human Resource Management System, built with Node.js, Express, and Prisma.

## Backend structure

```text
backend/
  server.js
  prisma/
    schema.prisma
    migrations/
    seed.js
  src/
    app.js
    config/
    controllers/
    middleware/
    routes/
    services/
  test/
```

Keep HTTP routing in `src/routes`, request handling in `src/controllers`, reusable business logic in `src/services`, request middleware in `src/middleware`, and shared setup in `src/config`.

## Local setup

Use Node.js 22 and PostgreSQL. From `backend`, copy `.env.example` to `.env`, set `DATABASE_URL`, and replace `JWT_SECRET` with a randomly generated secret of at least 32 bytes. Never commit `.env`.

For the isolated Member 2 backend and PR16 frontend preview workflow, see the [Local Development Guide](./LOCAL_DEVELOPMENT_GUIDE.md). It includes the safe test-database setup, terminal OTP flow, Thunder Client steps, and current frontend authentication limitation.

```sh
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

The public health check is `GET /health` (and `GET /` for compatibility); it returns `200` with `{"message":"HRMS API is running"}`. `GET /api/auth-check` is a protected example route: it requires an `Authorization: Bearer <JWT>` header containing an HS256 token signed with `JWT_SECRET`, with a non-empty `sub` and an `exp` claim. No login or token-issuance endpoint is included. Missing or invalid tokens return `401`; unknown paths return `404`; malformed JSON returns `400`.

## Database schema, migrations, and seed

The PostgreSQL schema is in `backend/prisma/schema.prisma`. Checked-in migrations are versioned and additive; `npm run db:deploy` applies them to an empty or already-migrated database. The migrations create foreign keys with explicit delete behavior and indexes for relation lookups. Role names are unique.

`npm run db:seed` inserts or updates the representative HR role records and is safe to run more than once.

Prisma migrations do not provide automatic down migrations. For a development database, `npx prisma migrate reset` destructively recreates the database from all migrations; run `npm run db:seed` afterwards. For production rollback, create and review a new forward migration that reverses the intended change. Never edit a migration that has already been applied.

To add a migration during development, update the Prisma schema and run `npm run db:migrate -- --name <description>`. Review and commit both the schema and generated migration.

## Validation and CI

From `backend`, run:

```sh
npm run lint
npm test
npm run db:validate
```

`npm test` exercises public and protected API behavior, token edge cases, configuration validation, malformed requests, and unknown routes. A database integration test also checks foreign-key enforcement when `TEST_DATABASE_URL` points to a migrated PostgreSQL database.

GitHub Actions runs lint, tests, migration deployment against a fresh PostgreSQL service, the documented disposable-database reset, repeatable seeding, and npm dependency auditing for pull requests and pushes to `main`/`dev` (the audit fails on critical advisories). To prevent merging failed checks, configure branch protection for the target branch and require the **backend / checks** status check.

The schema includes the supplied recruitment, screening, policy, and chat tables. `departments`, `job_positions`, `employees`, `users`, and `roles` are included as minimal referenced models because their full definitions were not part of the supplied SQL. Expand those models before using them if your existing database has additional columns.

## Role management

Role endpoints reuse the session-backed authentication middleware. The role catalog and role-changing operations require a database-assigned `System Admin` role. Users may read their own role assignments; reading another user's assignments requires `System Admin`. Role mutations are audited in the same serializable transaction as the assignment change. A caller cannot grant themselves the `System Admin` role, and the last assignment of that role cannot be removed.

`GET /api/v1/users/roles` lists users and assigned roles for System Admins only. It returns user IDs, email addresses, and role details with `page`/`pageSize` pagination; password data is never selected.

The role management migration adds the `user_roles` table and role change audit table. Review the target database for an existing `user_roles` table before applying migrations, because the initial checked-in migration does not create it.

## Authentication

The API uses the session-backed JWT authentication middleware for protected routes. Configure `JWT_SECRET` with at least 32 bytes. Login (`POST /api/auth/login`) and OTP verification (`POST /api/auth/verify-otp`) are public; logout requires authentication. Dashboard, reporting, and role-changing routes authenticate requests and read role assignments from `user_roles` on each request. Role changes are audited using the authenticated `req.auth.userId`.

Apply the additive `0003_authentication_sessions_otp` migration before using auth endpoints. Login OTP delivery requires SMTP variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, optionally paired `SMTP_USER` and `SMTP_PASSWORD`) and Twilio variables (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`). Configure `CORS_ORIGIN` for the frontend origin when using credentialed browser requests. The session cookie is HTTP-only and secure.

The repository does not include account provisioning; login requires an existing User with an email/password hash and a linked Employee record with a valid international phone number.

## Dashboard summary

`GET /api/v1/dashboard/summary` is registered under `/api/v1` and restricted to authenticated HR Managers and System Administrators. Optional `from`, `to` (`YYYY-MM-DD`), and `departmentId` filters are validated and applied to supported leave and recruitment aggregates:

- `headcount.totalEmployees`, counted from Employee records. Active/inactive and department breakdowns are explicitly unavailable because Employee has no status or department relation in the current schema.
- `leave.total`, `leave.pending`, `leave.approved`, and `leave.rejected`, counted from `LeaveRequest` grouped by its `PENDING`, `APPROVED`, and `REJECTED` status.
- `recruitment.vacancies` and `recruitment.applicants`, grouped by their existing status fields. Applicant totals count `JobApplication` records.

Employee headcount cannot be date- or department-filtered because `Employee` has no hire date or department relation. Leave requests cannot be department-filtered because their employee ID has no `Employee` relation. The response identifies these scope limitations.

Available count metrics return zero when their tables have no rows. Database query failures return HTTP 500 with error code `INTERNAL_SERVER_ERROR`. Apply the additive `0004_leave_requests` migration only after checking the target database and Prisma migration history. The supplied Leave model relates requests to leave types; `employeeId` is stored as an integer without an Employee relation or foreign key.

Dashboard tests use a mocked Prisma client; they do not verify the schema or migration against a live database.

## Reports

All report endpoints use `GET` and require a valid session-backed JWT. Responses are paginated by default (`page=1`, `pageSize=50`); `pageSize` is capped at 100. `total` and `byStatus` describe all records matching the filters, not only the current page. Ordering is stable and ascending by the report's primary key.

| Endpoint | Allowed roles | Available fields |
|---|---|---|
| `/api/v1/reports/employees` | HR Manager, System Admin | Employee IDs (existing response retained) |
| `/api/v1/reports/vacancies` | HR Manager, System Admin, Recruiter | Vacancy, department, position, title, status, publication date |
| `/api/v1/reports/applications` | HR Manager, System Admin, Recruiter | Application, candidate and vacancy IDs, status, application date |
| `/api/v1/reports/leave-requests` | HR Manager, System Admin | Leave type, dates, duration, status, creation date |

Example requests:

```http
GET /api/v1/reports/employees
GET /api/v1/reports/vacancies?status=Open&departmentId=4&from=2025-03-01&to=2025-03-31
GET /api/v1/reports/applications?status=Submitted&departmentId=4&from=2025-03-01&to=2025-03-31
GET /api/v1/reports/leave-requests?status=APPROVED&from=2025-04-01&to=2025-04-30
Authorization: Bearer <session-backed JWT>
```

The employee report accepts no filters because the current Employee model has no department, status, or date fields. Vacancy filters support `status` (`Draft`, `Open`, `Closed`), `departmentId`, and inclusive `from`/`to` dates on `publishedAt`. Application filters support the actual application statuses, `departmentId` through the related vacancy, and inclusive dates on `applicationDate`. Leave filters support `PENDING`, `APPROVED`, or `REJECTED` and inclusive `from`/`to` dates; a leave request is included when its date range overlaps the requested interval. Employee identifiers and personal leave reasons are omitted from leave results because there is no Employee–LeaveRequest relation.

Vacancy, application, and leave responses contain `total`, their records array, `byStatus` counts, and pagination metadata. The examples below omit the pagination object for brevity.

```json
{
  "success": true,
  "message": "Vacancy report retrieved successfully",
  "data": {
    "total": 1,
    "vacancies": [
      {
        "vacancyId": 8,
        "departmentId": 4,
        "positionId": null,
        "jobTitle": "Analyst",
        "status": "Open",
        "publishedAt": "2025-03-31T23:59:59.999Z"
      }
    ],
    "byStatus": { "Draft": 0, "Open": 1, "Closed": 0 }
  }
}
```

The employee response retains its existing `total` and `employees` fields and adds pagination metadata. Empty reports return a total of zero, an empty records array, zero counts for each supported status, and `totalPages: 0`.

Employee response:

```json
{
  "success": true,
  "message": "Employee report retrieved successfully",
  "data": { "total": 1, "employees": [{ "employeeId": 8 }] }
}
```

Job application and leave request responses use the same `total`, records-array, and `byStatus` structure:

```json
{
  "success": true,
  "message": "Job application report retrieved successfully",
  "data": {
    "total": 1,
    "applications": [
      {
        "applicationId": 3,
        "candidateId": 11,
        "vacancyId": 8,
        "applicationDate": "2025-03-01T00:00:00.000Z",
        "status": "Submitted"
      }
    ],
    "byStatus": {
      "Submitted": 1,
      "Screening": 0,
      "Shortlisted": 0,
      "Interview": 0,
      "Rejected": 0,
      "Selected": 0
    }
  }
}
```

```json
{
  "success": true,
  "message": "Leave request report retrieved successfully",
  "data": {
    "total": 1,
    "leaveRequests": [
      {
        "id": 2,
        "leaveTypeId": 1,
        "startDate": "2025-04-01T00:00:00.000Z",
        "endDate": "2025-04-02T00:00:00.000Z",
        "totalDays": 2,
        "status": "APPROVED",
        "createdAt": "2025-03-20T12:00:00.000Z"
      }
    ],
    "byStatus": { "PENDING": 0, "APPROVED": 1, "REJECTED": 0 }
  }
}
```

Invalid or unsupported filters return HTTP 400 with `error.code` `INVALID_FILTERS`. Missing/invalid authentication returns HTTP 401; authenticated users without the required role receive HTTP 403. Database errors return HTTP 500 with `error.code` `INTERNAL_SERVER_ERROR`.
The `departments`, `job_positions`, `employees`, `users`, and `roles` tables include minimal fields where their full definitions were not part of the supplied SQL; expand those models before relying on additional business attributes.

## Leave and Attendance API (Member 2)

Leave and attendance routes use session-backed authentication (`authenticate`) and derive `employeeId` strictly from the user's linked `Employee` record (`attachLeaveAttendancePrincipal`) — auth `userId`, request-body IDs, and spoofed headers are never trusted as `employeeId`.

- **Response envelope:** `{ success: true, message, data }` on success and `{ success: false, message, error: { code } }` on error.
- **Leave application (`POST /api/v1/leave/apply`, BE-14 / UC-G04):**
  - Body: `{ "leaveTypeId": 1, "startDate": "2026-12-01", "endDate": "2026-12-03", "reason": "Family trip" }`
  - Dates are parsed strictly as UTC `YYYY-MM-DD`; duration counts both start and end days inclusively.
  - Runs inside a `Serializable` transaction rejecting overlapping non-rejected leave requests (`409 LEAVE_DATE_CONFLICT`, including Prisma `P2034`).
  - Always saves with `status: "PENDING"` and returns HTTP `201`.
  - Errors: `400` (`INVALID_INPUT`, `INVALID_DATE`, `INVALID_DATE_RANGE`), `401` (`UNAUTHENTICATED`), `403` (`EMPLOYEE_PROFILE_REQUIRED`), `404` (`NOT_FOUND` for missing employee or inactive leave type), `409` (`LEAVE_DATE_CONFLICT`).
- **Other Leave endpoints:** `GET /api/v1/leave/my` (own history including `CANCELLED`), `GET /api/v1/leave/balance?year=YYYY`, `DELETE /api/v1/leave/:id` (soft-cancels own `PENDING` request to `CANCELLED` atomically and frees dates for re-applying), `GET /api/v1/leave/pending`, `GET /api/v1/leave/all`, `PUT /api/v1/leave/:id/approve`, `PUT /api/v1/leave/:id/reject` (manager scope, atomic `PENDING`-only update; returns `employeeName`, live `remainingBalance`, and `projectedRemaining` for pending rows).
- **Leave Types & Policy Audit (`/api/v1/leave-types`, HP-4 / UC-G04):** `GET /` and `GET /:id` for any authenticated user; `POST /`, `PUT /:id`, `DELETE /:id` (soft-deactivate), and `GET /:id/audits` restricted to `HR Officer`, `HR Manager`, and `System Admin`. Supports `allowCarryForward` and `maxCarryForwardDays` (capped at `maxDays`); every change writes an atomic `LeaveTypeAudit` row in the same Prisma transaction. `GET /api/v1/leave/balance?year=YYYY` derives annual usage (splitting cross-year leaves) and capped carry-forward dynamically from approved leave requests.
- **HR Manager Leave Summary (`GET /api/v1/leave-reports/summary`):** `HR Manager` only; supports optional `from`, `to`, and `status` filters (overlap semantics) and returns `totals` plus detailed `items` (employee name, leave type, reason, duration, status, reviewer name).
- **Attendance endpoints (`/api/v1/attendance`):** `POST /checkin`, `PUT /checkout` (Department Manager only, server UTC time, duplicate check-in returns `409`), `GET /my` (own history), `GET /employee/:id`, `GET /report` (Department Manager scope), and `GET /summary` (`HR Manager` only, org-wide totals and per-employee hours summary). Read endpoints accept either `?month=1..12&year=2000..9999` or optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` (cannot mix both).
- **Work Schedules & Shift Assignments (`/api/v1/work-schedules`, HP-5 / UC-G05):**
  - Read endpoints (`GET /`, `GET /:id`, `GET /assignments`, `GET /assignments/effective?employeeId=&date=YYYY-MM-DD`): any authenticated user.
  - Write endpoints (`POST /`, `PUT /:id`, `DELETE /:id` soft-deactivate, `POST /assignments`, `DELETE /assignments/:assignmentId`): `HR Officer`, `HR Manager`, and `System Admin`.
  - Overlap protection: `POST /assignments` runs in a `Serializable` transaction supporting open-ended assignments (`effectiveTo: null`) and rejects overlapping effective dates with `409 SCHEDULE_OVERLAP`.
  - Migration: `20261231162500_add_leave_policy_audit_and_work_schedules` adds the carry-forward fields, `CANCELLED` status, audit table, and schedule tables. Apply it only after the base migration history is reconciled for the target database.
- **Manager scope note:** `resolveManagedEmployeeIds` currently returns `[]`. PR15's Employee model does not yet contain `departmentId`; implement department-scoped access after the employee-management schema dependency is merged.
- **Frontend UI (`feature/leave-attendance-frontend-member2`):** **Leave Management** (`My Leave`, `Manager Approvals`, `HR Summary`) in `frontend/src/components/LeaveWorkspace.jsx` and **Attendance** (`My Attendance`, `Record Attendance`, `Team Report`) in `frontend/src/components/AttendanceWorkspace.jsx`.
