# Leave and Attendance Management

This document describes the Leave Management and Attendance Management API under `/api/v1`. These endpoints are **not ready for production**: although shared JWT authentication and a User-to-Employee relationship are available, this module still fails closed with `503 AUTHENTICATION_NOT_CONFIGURED` rather than accepting caller-supplied identity headers.

## Architecture

The module follows the existing Express/Prisma layout:

- `src/routes/` declares versioned HTTP endpoints.
- `src/controllers/` validates request context and translates requests into service/model calls.
- `src/services/` applies leave, attendance, and leave-type rules using the model repositories.
- `src/models/` owns persistence access through explicit, entity-scoped repositories. Repository methods provide the allowed read, write, aggregate, and grouping operations; controllers, services, and middleware do not import Prisma or access Prisma delegates directly.
- The model collection's `withTransaction` method creates transaction-scoped repositories for each callback. Use those repositories for every read and write participating in the transaction so the existing atomicity and isolation guarantees are preserved.
- `src/config/prisma.js` is the sole Prisma client construction point; `prisma/schema.prisma` remains the database schema.
- `src/utils/` contains strict input validation, error creation, and the expected trusted employee/manager context contract.
- `src/middleware/authenticationUnavailable.js` rejects module requests until verified authentication is integrated.

The app mounts the routes from `src/app.js`. Errors pass through `src/middleware/errorHandler.js`; client errors include a safe message and code, while server errors return a generic `500` response.

## Employee frontend integration

The React frontend uses the shared API client and Vite's `/api` proxy to `http://localhost:5000` by default. Set `VITE_API_BASE_URL` in the frontend environment only when the API is hosted at a different origin.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/auth/me` | Restore the authenticated user and assigned roles |
| `GET` | `/api/employees` | Load the paginated employee directory |
| `POST` | `/api/employees` | Create an employee account, profile, employment record, and one-time setup link |
| `GET`, `PATCH` | `/api/employees/:employeeId/profile-details` | Read or update the employee profile |
| `GET`, `POST` | `/api/employees/:employeeId/documents` | List or upload employee documents |
| `GET`, `DELETE` | `/api/employees/:employeeId/documents/:documentId` | Download or delete a document |
| `GET`, `POST`, `PATCH` | `/api/departments`, `/api/positions` | Read and manage organization data |
| `GET` | `/api/v1/dashboard/summary` | Role-scoped workforce, recruitment, or personal metrics |

New employee creation requires the full profile and emergency-contact fields accepted by the profile controller. The API generates the employee ID and assigns the `Employee` role; it sends a one-time password-setup link after account creation. Configure `PASSWORD_RESET_URL` to the frontend origin, and configure SMTP before inviting employees. Apply the profile migration with `npm run db:deploy` before using the new profile fields. The dashboard returns organization-wide metrics only to authorized HR and executive roles, recruitment aggregates to recruiters, and self-scoped leave, attendance, and performance counts to employees and department managers. Payroll and training dashboards remain unavailable because their data modules are not modeled in this backend.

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

Creation accepts `name`, `maxDays`, and optional `description`. Updates accept only those fields. `name` must contain 1-100 non-whitespace characters, `maxDays` must be an integer from 1 through 3650, and `description` must be at most 4000 characters or `null`. Names are unique in the database. Deletion is a soft deactivation so existing leave requests retain their type.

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

Check-in and check-out bodies require a positive integer `employeeId`; controllers verify it is in the caller's authorized employee scope. `month` and `year` are optional query parameters; when provided, they must be strict integers, with month from 1-12 and year from 2000-9999. Attendance uses UTC calendar-day boundaries. Duplicate check-ins and duplicate check-outs conflict; check-out requires an existing check-in and cannot produce negative hours.

## Authentication and authorization

**Production deployment is blocked for Leave and Attendance routes.** Shared JWT authentication is available through `/api/auth`, and newly provisioned employees have a persisted User-to-Employee link. However, the Leave and Attendance module still uses its own fail-closed middleware, which returns `503 AUTHENTICATION_NOT_CONFIGURED` on every module route. Sending identity headers or a bearer token does not change that result.

The module principal shape (`leaveAttendancePrincipal`) is only a downstream contract; it is not populated by any middleware here and is not an authentication mechanism. Existing user and employee rows may also need a reviewed identity-link backfill before the module can rely on the relation.

Before enabling the routes, integrate the shared authentication middleware with this module and provide:

1. A trusted module principal containing the mapped `employeeId` and verified role.
2. A persisted manager-to-employee scope relationship and server-derived `managedEmployeeIds`.
3. A role policy for leave type administration, approvals, and attendance reports.
4. Deployment of the module migration and a verified employee-identity policy for `reviewedBy`.
5. Route integration tests proving missing/invalid credentials, header spoofing, cross-employee access, and out-of-scope manager requests are rejected.

Do not remove the fail-closed middleware until those module-specific prerequisites are implemented and reviewed.

## Database relationships

Prisma models in `prisma/schema.prisma`:

- `LeaveType` has a one-to-many relation to `LeaveRequest`; its name is unique.
- `LeaveRequest.employeeId` and `Attendance.employeeId` have foreign-key relations to `Employee`.
- `LeaveRequest.reviewedBy` refers to an `Employee` reviewer; deletion of a reviewer clears the optional review identity.
- `Attendance` has a unique constraint on `(employeeId, date)` to prevent duplicate daily records.
- `User` and `Employee` are linked by the optional, unique `Employee.userId` foreign key; their numeric IDs must not be assumed equal.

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

The module security tests use Node's built-in test runner and stub Prisma calls where database access is unnecessary. They cover spoofed identity/role headers, blocked ID substitution, trusted-principal requirements, manager scope, strict numeric/date validation, reversed leave dates, and balance integrity. Database-backed integration tests should be added when a test database and the required identity/scope relationships are available.

## Known limitations

- Every module endpoint currently returns `503` until verified authentication is integrated.
- User-to-Employee mapping and manager scope are absent from this branch's Prisma schema.
- Leave submission performs overlap checking and insertion in a PostgreSQL serializable transaction; serialization conflicts return `409` and should be retried by the caller if appropriate.
- Leave approval does not yet enforce a maximum balance policy; the current balance endpoint reports usage from approved dates.
- Attendance records do not model shifts, time zones, holidays, corrections, or manual adjustment audit history.
