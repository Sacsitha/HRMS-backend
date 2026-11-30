# Administration & Reporting

This document describes the verified role-management, dashboard, and basic HR report APIs in this repository. These endpoints use the existing session-backed authentication and Prisma client; they do not introduce separate authentication or role models.

## Architecture

- `backend/src/routes/` defines the `/api/v1` endpoints and authentication/role middleware.
- `backend/src/controllers/` validates requests, issues Prisma queries, and formats responses.
- `backend/src/middleware/authenticate.js` validates the signed token or session cookie against the database-backed `Session` record.
- `backend/src/middleware/authorizeRole.js` checks role assignments from `UserRole` on every request.
- `backend/src/config/prisma.js` provides the shared Prisma client.
- `backend/src/utils/dateFilters.js` validates and parses inclusive UTC date filters.
- `backend/prisma/schema.prisma` contains the existing models and relationships used by these APIs.

Authentication is fail-closed. A valid session and corresponding user ID are required; role authorization is resolved from the database, not from request headers or body fields. Role changes are visible to later requests because authorization is checked from current database assignments.

## Role management (BE-30)

| Method and endpoint | Permission | Behavior |
|---|---|---|
| `GET /api/v1/roles` | System Admin | Lists role IDs, names, and descriptions. |
| `GET /api/v1/users/roles` | System Admin | Lists users with email and assigned role IDs, names, and descriptions; uses `page`/`pageSize` pagination and never selects password data. |
| `GET /api/v1/users/:userId/roles` | Own user, or System Admin | Returns a user's role assignments. A caller cannot inspect another user's roles without System Admin access. |
| `POST /api/v1/users/:userId/roles` | System Admin | Assigns the `roleId` in the request body. |
| `PUT /api/v1/users/:userId/roles/:roleId` | System Admin | Replaces the specified assignment using `newRoleId` in the request body. |
| `DELETE /api/v1/users/:userId/roles/:roleId` | System Admin | Revokes the specified assignment. |

Mutation IDs are validated as positive safe integers; both user and role records must exist. Duplicate assignments return HTTP 409. A System Admin cannot grant themselves the System Admin role. Removing or replacing the last assigned System Admin role is rejected. Assignment changes and `RoleChangeAudit` records are committed atomically in serializable transactions; concurrent serialization conflicts return HTTP 409 for retry.

The schema has no user-active/status field. The last-administrator guard therefore counts assigned System Admin roles; it cannot determine whether a user account is active. The existing audit model stores actor and target IDs, action, and old/new role IDs and names.

## Dashboard statistics (BE-31)

`GET /api/v1/dashboard/summary` requires HR Manager or System Admin.

Optional query parameters:

- `from`, `to`: inclusive UTC date boundaries in `YYYY-MM-DD` form. Invalid calendar dates and reversed ranges return HTTP 400.
- `departmentId`: positive integer. Applies to vacancies and applications through the application's related vacancy.

The response contains:

- `headcount.totalEmployees`: `Employee.count()`.
- `headcount.activeEmployees`, `inactiveEmployees`, and `byDepartment`: explicitly unavailable because `Employee` has no status, hire-date, or department relation.
- `leave`: database-grouped leave-request counts by status. Date filtering includes requests whose date range overlaps the requested range.
- `recruitment.vacancies` and `recruitment.applicants`: database-grouped status counts. Applicant totals count `JobApplication` records, not distinct candidates.
- `filters`: normalized filters plus limitations describing which metrics cannot be scoped by the current schema.

Employee headcount is not date- or department-filtered. Leave counts cannot be department-filtered because `LeaveRequest.employeeId` is not an Employee relation. These limitations are also represented in the response rather than filling unsupported statistics with invented values.

## HR reports (BE-32)

All reports require a session-backed identity and an authorized role.

| Method and endpoint | Allowed roles | Fields returned |
|---|---|---|
| `GET /api/v1/reports/employees` | HR Manager, System Admin | Employee ID only. |
| `GET /api/v1/reports/vacancies` | HR Manager, System Admin, Recruiter | Vacancy ID, department ID, position ID, title, status, publication date. |
| `GET /api/v1/reports/applications` | HR Manager, System Admin, Recruiter | Application ID, candidate ID, vacancy ID, application date, status. |
| `GET /api/v1/reports/leave-requests` | HR Manager, System Admin | Leave ID, leave type, dates, duration, status, creation date. |

Reports are ordered by ascending primary key. Pagination is always applied:

- `page` defaults to `1`.
- `pageSize` defaults to `50` and may not exceed `100`.
- Invalid or unsafe values return HTTP 400.
- `total` is the count of all records matching the filters; it is not the current page length.
- `pagination` contains `page`, `pageSize`, and `totalPages` (`0` for an empty result).
- For status reports, `byStatus` counts all records matching the filters, not only the current page.

Supported report filters:

- Employees: no business filters are available because the current Employee model has no status, department, or date fields.
- Vacancies: `status` (`Draft`, `Open`, `Closed`), `departmentId`, and inclusive `from`/`to` dates on `publishedAt`.
- Applications: application `status`, `departmentId` through the related vacancy, and inclusive dates on `applicationDate`.
- Leave requests: leave `status` (`PENDING`, `APPROVED`, `REJECTED`) and inclusive date-range overlap.

The employee report returns identifiers only. Application reports omit candidate contact details and resume paths. Leave reports omit employee IDs and private leave reasons because the current schema does not provide an Employee relation. No CSV/PDF export endpoint is implemented.

## Database models and relationships

The endpoints use the existing `User`, `Role`, `UserRole`, `RoleChangeAudit`, `Session`, `Employee`, `LeaveRequest`, `JobVacancy`, and `JobApplication` models. `UserRole` has a composite `(userId, roleId)` primary key. Departments and job positions relate to vacancies; applications relate to candidates and vacancies. Leave requests relate to leave types, but their employee ID is a scalar without an Employee foreign-key relation.

No Prisma model, migration, or shared authentication code was changed for this work.

## Setup and execution

From `backend`:

```powershell
npm ci
npm test
npx prisma validate
```

The API requires the existing `DATABASE_URL` and `JWT_SECRET` configuration. `JWT_SECRET` must be at least 32 bytes. Authentication delivery configuration and database setup are described in the root [README](./README.md). Do not run migrations against a shared or production database as part of these tests.

## Validation results

Verified in this workspace:

- `npm test`: 133 passed, 0 failed, 1 skipped. Unit and HTTP API tests use mocked Prisma operations; the opt-in PostgreSQL smoke integration test was skipped because `HRMS_TEST_DATABASE_URL` is not configured.
- `npx prisma validate`: schema valid.
- `node --check` on the changed JavaScript controllers, utility, and tests: passed.
- `git diff --check`: passed.

The PostgreSQL smoke test is read-only and runs only when `HRMS_TEST_DATABASE_URL` points to a local database whose name ends in `_test`. No dedicated isolated PostgreSQL test database was configured or used, so persistence, SQL query plans, and serialization behavior against a live database remain unverified. The role tests verify transaction behavior and serializable transaction options using mocked Prisma.

## Remaining integration limits and readiness

- The existing Employee schema cannot support active/inactive, department, or hire-date reports/statistics. Adding those requires separately approved shared-schema changes.
- The LeaveRequest schema cannot support employee-level or department-level authorization/filtering. The current leave report therefore excludes employee IDs and reasons.
- No payroll, attendance, or performance models are present in the inspected schema; their statistics and reports are not implemented.
- No account-active field exists to distinguish active from inactive System Admin assignments.
- A live PostgreSQL integration run requires a dedicated isolated test database; the gated test currently checks real model queries and relationships but does not mutate data.

| Story | Readiness | Basis |
|---|---|---|
| BE-30 — Manage User Roles | PASS WITH IMPROVEMENTS | Role reads and mutations are permission-checked, self-escalation is blocked, last-role removal is guarded, and changes are audited transactionally. Live database behavior remains unverified. |
| BE-31 — Generate Dashboard Statistics | PASS WITH IMPROVEMENTS | Supported values are database counts/aggregates with validated filters; unsupported schema-dependent metrics are explicitly unavailable. Live database behavior remains unverified. |
| BE-32 — Generate Basic HR Reports | PASS WITH IMPROVEMENTS | Existing reports are filtered, role-restricted, minimally scoped for sensitive fields, deterministically ordered, and paginated. Live database behavior remains unverified. |
