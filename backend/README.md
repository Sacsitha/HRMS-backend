# Leave and Attendance Management

This document describes the Leave Management and Attendance APIs under `/api/v1`, including leave policy audits, HR summaries, and work schedules. Routes use the shared session/JWT authentication middleware; employee identity is resolved from the authenticated user's linked Employee profile, never from caller-supplied IDs or headers.

## Architecture

The module follows the existing Express/Prisma layout:

- `src/routes/` declares versioned HTTP endpoints.
- `src/controllers/` validates request context and translates requests into service calls.
- `src/services/` applies leave, attendance, and leave-type rules through Prisma.
- `src/utils/` contains strict input validation, error creation, and the expected trusted employee/manager context contract.
- `src/middleware/authenticate.js` verifies the session/JWT and `src/middleware/leaveAttendancePrincipal.js` derives the employee identity and role.

The app mounts the routes from `src/app.js`. Errors pass through `src/middleware/errorHandler.js`; client errors include a safe message and code, while server errors return a generic `500` response.

## Features and API endpoints

All paths below are relative to `/api/v1`. The current response convention is JSON with `success`, `message`, `data`, and, for errors, `error.code`.

### Leave types

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/leave-types` | List active leave types |
| `GET` | `/leave-types/:id` | Get a leave type |
| `POST` | `/leave-types` | Create a leave type (manager permission required) |
| `PUT` | `/leave-types/:id` | Update a leave type (manager permission required) |
| `DELETE` | `/leave-types/:id` | Deactivate a leave type (manager permission required) |

Creation accepts `name`, `maxDays`, optional `description`, and optional carry-forward settings. `maxCarryForwardDays` must be zero when carry-forward is disabled and cannot exceed `maxDays` when enabled. Updates accept only supported policy fields. `name` must contain 1-100 non-whitespace characters, `maxDays` must be an integer from 1 through 3650, and `description` must be at most 4000 characters or `null`. Names are unique in the database. Deletion is a soft deactivation so existing leave requests retain their type. Create, update, and deactivate operations write audit records transactionally; authorized HR roles can read `GET /leave-types/:id/audits`.

### Leave requests

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/leave/apply` | Apply for leave |
| `GET` | `/leave/my` | List the signed-in employee's requests |
| `GET` | `/leave/balance` | Get the signed-in employee's leave balance |
| `DELETE` | `/leave/:id` | Cancel the signed-in employee's pending request |
| `GET` | `/leave/pending` | List pending requests in the manager's authorized scope |
| `GET` | `/leave/all` | List requests in the manager's authorized scope |
| `PUT` | `/leave/:id/approve` | Approve a pending request in scope |
| `PUT` | `/leave/:id/reject` | Reject a pending request in scope |

Application bodies contain `leaveTypeId`, `startDate`, `endDate`, and `reason`. Dates must be real calendar dates in `YYYY-MM-DD` form, the end date must not precede the start date, and both endpoints are counted as leave days. The reason is required and limited to 2000 characters. Requests cannot overlap another pending or approved request for the same employee. Only pending requests may be cancelled or reviewed.

Leave balance usage is recomputed from approved request dates. It does not trust the stored `totalDays` value, preventing a negative/corrupt duration from increasing a balance. Invalid persisted date ranges prevent approval and balance calculation instead of being treated as negative usage.

### Attendance

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/attendance/checkin` | Record a check-in for an employee in the manager's authorized scope |
| `PUT` | `/attendance/checkout` | Record a check-out for an employee in the manager's authorized scope |
| `GET` | `/attendance/my` | List the signed-in employee's attendance |
| `GET` | `/attendance/employee/:id` | List an authorized employee's attendance |
| `GET` | `/attendance/report` | List attendance for the manager's authorized employee scope |

Check-in and check-out bodies require a positive integer `employeeId`; controllers verify it is in the caller's authorized employee scope. Read endpoints accept either `month` and `year` or `from` and `to` (`YYYY-MM-DD`); the two filter styles cannot be mixed. Attendance uses UTC calendar-day boundaries. Duplicate check-ins and duplicate check-outs conflict; check-out requires an existing check-in and cannot produce negative hours. `GET /attendance/summary` is restricted to HR Managers and returns organization-wide totals and employee breakdowns.

### Leave reports and work schedules

- `GET /leave-reports/summary` is restricted to HR Managers and supports optional `from`, `to`, and `status` filters.
- `/work-schedules` supports schedule CRUD. `/work-schedules/assignments` supports effective-dated shift assignments and lookup by employee/date.
- Any authenticated user can read schedules and assignments; only HR Officer, HR Manager, and System Admin can change them.
- Schedule assignment creation uses a serializable transaction and rejects overlapping effective date ranges.

## Authentication and authorization

All module routes require a verified session or bearer token. The principal middleware maps `req.auth.userId` to `Employee.employeeId` and reads the user's assigned role. Spoofed identity headers and body IDs are not used to identify the caller. HR policy, report, and schedule routes apply role checks at the router; employee operations use the linked employee identity.

**Known dependency:** this branch's Employee model does not yet include `departmentId`. Until the employee-management schema is integrated, the manager resolver returns an empty employee scope. Department Manager approvals and attendance actions therefore fail closed. The intended scope is active employees in the manager's department, excluding the manager.

## Database relationships

Prisma models in `prisma/schema.prisma`:

- `LeaveType` has a one-to-many relation to `LeaveRequest`; its name is unique.
- `LeaveRequest.employeeId` and `Attendance.employeeId` have foreign-key relations to `Employee`.
- `LeaveRequest.reviewedBy` refers to an `Employee` reviewer; deletion of a reviewer clears the optional review identity.
- `Attendance` has a unique constraint on `(employeeId, date)` to prevent duplicate daily records.
- `Employee.userId` is the verified link to `User.userId`; these IDs must not be assumed equal.

The `0002_leave_attendance` migration creates these tables, relations, unique indexes, and database checks for positive day counts, ordered leave dates, and non-negative attendance hours.

## Error handling

| Status | Meaning |
|---|---|
| `400` | Invalid IDs, dates, query parameters, or request fields |
| `403` | A verified principal lacks the requested role or employee scope |
| `404` | Employee, leave request, leave type, or attendance record not found |
| `409` | Overlapping leave, invalid state transition, duplicate attendance, or duplicate leave type |
| `503` | Verified authentication/authorization integration is unavailable |
| `500` | Unexpected server failure; internal error details are not returned |

## Setup and testing

From `backend`:

```sh
npm ci
npm run db:generate
npm run db:deploy
npm test
```

The module tests use Node's built-in test runner and stub Prisma calls where database access is unnecessary. They cover authentication, role checks, spoofed headers, employee ownership, date validation, balance calculations, audit transactions, attendance filters, and schedule overlap. The schema migration is `prisma/migrations/20261231162500_add_leave_policy_audit_and_work_schedules/migration.sql`; verify and deploy it on an isolated test database before applying it to a shared database. See `test/THUNDER_CLIENT_CASES.md` for the manual API test workflow.

## Known limitations

- Department Manager team scope is blocked until the `Employee.departmentId` schema dependency is integrated.
- Run migrations against an isolated test database before applying them to a shared database.
- Leave submission performs overlap checking and insertion in a PostgreSQL serializable transaction; serialization conflicts return `409` and should be retried by the caller if appropriate.
- Leave approval does not yet enforce a maximum balance policy; the current balance endpoint reports usage from approved dates.
- Attendance records do not model shifts, time zones, holidays, corrections, or manual adjustment audit history.
