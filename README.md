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
Set `CORS_ORIGIN` in `backend/.env` to the exact origin of the trusted browser client (for example, `http://localhost:3000`) so cross-origin requests can include the session cookie.
Set `JWT_SECRET` to a private random value of at least 32 bytes. Keep it secret and do not commit the real value.

For local sign-in testing without external email or SMS, set `NODE_ENV=development` and `OTP_DELIVERY_MODE=console` in the ignored `backend/.env`. The backend binds to localhost and prints masked-recipient OTP codes in its terminal. Console delivery additionally requires `DATABASE_URL` to target the loopback `hrms_dev_payroll2` database; it refuses other databases. This mode is disabled outside development and must never be enabled in production.

Create the `hrms_db` database, then run these commands from `backend`:

```sh
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

The public health check is `GET /health` (and `GET /` for compatibility); it returns `200` with `{"message":"HRMS API is running"}`. `GET /api/auth-check` requires an `Authorization: Bearer <JWT>` header containing an HS256 token signed with `JWT_SECRET`, a numeric user ID in `sub`, an `exp` claim, and a session ID in `sid` that matches an unexpired server-side session. A valid signature alone is not sufficient; revoked, expired, or mismatched sessions return `401`. Login and OTP verification issue session-bound credentials through `/api/auth/login` and `/api/auth/verify-otp`. Unknown paths return `404`; malformed JSON returns `400`.

## Database schema, migrations, and seed

The PostgreSQL schema is in `backend/prisma/schema.prisma`. Checked-in migrations are versioned and additive; `npm run db:deploy` applies them to an empty or already-migrated database. The migrations create foreign keys with explicit delete behavior and indexes for relation lookups. Role names are unique.

`npm run db:seed` inserts or updates the representative HR role records and is safe to run more than once. For synthetic end-to-end fixture data in the local `hrms_local` database, run `npm run db:seed:scenarios` from `backend`; see [the scenario data guide](backend/DATABASE_TEST_SCENARIOS.md). The scenario command refuses to run against any other database.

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

Apply the authentication migrations before using auth endpoints. During development, sign-in codes are printed only in the backend terminal; email and SMS delivery are not configured. Configure `CORS_ORIGIN` for the frontend origin when using credentialed browser requests. The session cookie is HTTP-only and secure.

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
### Employee registration

Apply the committed registration migration from `backend` with `npm run db:deploy`, then start the API. Register an employee and linked account with:

```http
POST /api/employees/register
Content-Type: application/json
```

```json
{
  "fullName": "Alex Employee",
  "email": "alex@example.com",
  "password": "a-long-password",
  "phone": "+1 555 0100"
}
```

`fullName`, `email`, and `password` are required; `phone` is optional. Emails are normalized to lowercase. Passwords must be 8-128 characters and are stored as salted scrypt hashes. Successful registrations return `201`; invalid input returns `400`, duplicate email returns `409`, and unexpected registration failures return `500`. The response never includes the password or its hash.

### Login and profile retrieval

Apply the secure session, OTP challenge, authentication protection, and sequential OTP migrations from `backend` with `npm run db:deploy`. Sign-in email and SMS codes are printed only to the backend terminal in development; real email and SMS delivery are not enabled. Employee phone numbers must use E.164 format, such as `+15550100100`.

Start authentication with the employee account:

```http
POST /api/auth/login
Content-Type: application/json
```

```json
{
  "email": "alex@example.com",
  "password": "a-long-password"
}
```

After the password is verified, the API generates a six-digit email code and returns a `challengeId` and `nextStep: "email"` without returning the code. In development, the code is printed in the backend terminal. After the email code is verified, a separate six-digit SMS code is generated and printed in the backend terminal, and the API returns `nextStep: "sms"`. Both codes expire five minutes after generation, allow at most five attempts each, and are single-use. Challenges store only keyed hashes, and no session or login token is issued until both codes are verified. Login and OTP verification are each limited to 10 requests per IP address in 15 minutes; login also permits three code requests per account in that period. Five failed password attempts lock the account for 15 minutes. The lock expires automatically, and successful password verification clears the failure count. Credential and account-state failures return the same generic response. IP rate-limit counters are in process memory, so multi-instance deployments should use a shared rate-limit store.

Submit the email code first, then submit the SMS code using the same endpoint:

```http
POST /api/auth/verify-otp
Content-Type: application/json
```

```json
{
  "challengeId": "<challengeId returned by login>",
  "code": "123456"
}
```

After verifying the email code, the API responds with `nextStep: "sms"`. Submit the SMS code in the same `code` field to complete sign-in.

A successful verification sets an opaque, one-hour `hrms_session` cookie and returns a one-hour JWT bearer token. The cookie is `HttpOnly`, `Secure`, and `SameSite=Lax`; only a SHA-256 hash of its random identifier is stored in the `sessions` table. The JWT is signed with `JWT_SECRET` and references that same server-side session, so both credentials expire together and logout invalidates both. Configure `CORS_ORIGIN` to the exact browser-client origin and send credentialed requests (for example, `fetch(url, { credentials: "include" })`) when using the cookie cross-origin.

Use the returned JWT as a bearer token when preferred:

```http
GET /api/employees/me
Authorization: Bearer <token>
```

Use the cookie to retrieve the signed-in employee's own profile:

```http
GET /api/employees/me
Cookie: hrms_session=<browser-managed>
```

The profile query is scoped to the user ID in the active server-side session, not an employee ID supplied by the caller. Missing, invalid, and expired sessions or tokens return `401`; an authenticated account without an employee profile returns `404`. The response contains employee name, email, phone, and employee ID only.

Log out with the current cookie:

```http
POST /api/auth/logout
Cookie: hrms_session=<browser-managed>
```

Logout deletes the session record immediately and clears the cookie. This also invalidates JWTs associated with the session. Expired session records are cleaned up during successful logins. A successful logout returns `200`; missing, invalid, expired, or already logged-out sessions return `401`.

### Departments, positions, and employment history

Apply the HR management migration with `npm run db:deploy` from `backend`, then regenerate the client with `npm run db:generate`. `System Admin`, `HR Manager`, and `HR Officer` can manage departments and positions; only `System Admin` and `HR Manager` can offboard or reactivate employees. Department names are unique without regard to case. Position names are unique without regard to case within a department.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` / `POST` | `/api/departments` | List or create departments |
| `PATCH` / `DELETE` | `/api/departments/:departmentId` | Rename or delete a department |
| `GET` / `POST` | `/api/positions` | List or create positions (`?departmentId=` filters the list) |
| `PATCH` / `DELETE` | `/api/positions/:positionId` | Update or delete a position |
| `GET` / `POST` | `/api/employees/:employeeId/employment-history` | View history or record a transfer/status period |
| `POST` | `/api/employees/:employeeId/offboard` | Deactivate an employee |
| `POST` | `/api/employees/:employeeId/reactivate` | Reactivate with a new employment period |

Create a position with `{"name":"Analyst","departmentId":1}`. Position assignment and history creation require the position to belong to the selected department. Department/position deletion returns `409` if current employees, historical records, or vacancies reference the target. Positions with assignments/history cannot be moved to another department.

Employment-history writes accept `startDate` as `YYYY-MM-DD`, `departmentId`, optional `positionId`, and optional `employmentStatus` (`Active` or `Leave`). Each record is append-only and snapshots the department/position names for historical display. A new period closes the prior open period on the previous calendar day; ranges are inclusive, and any overlap with retained history is rejected. PostgreSQL transaction advisory locks serialize concurrent changes for the same employee. Offboarding accepts `{"effectiveDate":"YYYY-MM-DD"}` (not a future date), closes the open record on that inclusive date as `Terminated`, deactivates the employee, revokes sessions and pending OTP challenges, and records an audit event. Reactivation starts a new `Active` period; it does not erase the offboarding history. Inactive employee accounts cannot start or complete sign-in.

### Changing or resetting a password

Apply the password-security migration from `backend` with `npm run db:deploy`, regenerate Prisma with `npm run db:generate`, and configure `PASSWORD_RESET_URL` to the browser application's reset-password page along with the SMTP settings described above.

Change a password while authenticated:

```http
POST /api/auth/change-password
Cookie: hrms_session=<browser-managed>
Content-Type: application/json
```

```json
{
  "currentPassword": "a-long-password",
  "newPassword": "a-different-long-password"
}
```

The current password must be correct, and the new password must be 8-128 characters. On success, other sessions are revoked while the current session remains active. Wrong current passwords return `401`; invalid input returns `400`.

Request a forgotten-password link:

```http
POST /api/auth/password-reset/request
Content-Type: application/json
```

```json
{
  "email": "alex@example.com"
}
```

The API always returns the same `202` response for valid email addresses, whether or not an account exists. For an eligible account, the API emails a cryptographically random, single-use token in the URL fragment; only its SHA-256 hash is stored. Links expire after 15 minutes, issuing a new link invalidates earlier unused links, and requests are limited to three per account in 15 minutes as well as ten per IP for both reset endpoints.

Complete the reset with the emailed token:

```http
POST /api/auth/password-reset/confirm
Content-Type: application/json
```

```json
{
  "token": "<token from the reset link>",
  "newPassword": "a-different-long-password"
}
```

Expired or already-used tokens are rejected. Successful resets revoke all active sessions and clear password-login lockout state. Password changes, reset requests, failures, throttling, and delivery failures are recorded in `security_audits`; neither passwords nor reset tokens are recorded. The backend repository does not include browser UI; the configured page should read the `token` from the URL fragment (for example, `#token=...`) and submit it to the confirmation endpoint. Fragments are not sent in HTTP requests or referrer headers.

### Emergency contacts and employee documents

Employees can manage their own emergency contacts and documents; HR roles can manage these records for any employee. Contact endpoints are `GET`/`POST /api/employees/:employeeId/emergency-contacts` and `PATCH`/`DELETE /api/employees/:employeeId/emergency-contacts/:contactId`. Contact updates are validated and audited.

Private document endpoints are `GET`/`POST /api/employees/:employeeId/documents`, `GET /api/employees/:employeeId/documents/:documentId`, and `DELETE /api/employees/:employeeId/documents/:documentId`. Upload a raw file body with `Content-Type: application/pdf`, `image/jpeg`, or `image/png`, and provide its display filename in `X-File-Name`. The API enforces a 10 MiB size cap and checks the file signature against the declared type. Documents are stored under `EMPLOYEE_DOCUMENT_DIRECTORY` (default `backend/private-employee-documents`), are never served statically, and are retrieved only after employee-access authorization. Deployments must use private persistent storage, restrict filesystem access to the application, and back it up according to HR retention requirements. File upload, retrieval, deletion, and contact changes are auditable. This backend repository does not include the requested HR screens.

### Updating an employee profile

Update the authenticated employee's own profile with:

```http
PATCH /api/employees/me
Cookie: hrms_session=<browser-managed>
Content-Type: application/json
```

```json
{
  "fullName": "Alex Updated",
  "phone": "+1 555 0101"
}
```

Only `fullName` and `phone` are editable. `fullName` must be a non-empty string of up to 150 characters; `phone` may be a string of up to 20 characters or `null` to clear it. Unknown or protected fields (including email, user ID, and password) are rejected with `400`. Updates are restricted to the user in the active session cookie; successful changes and their before/after values are recorded transactionally in `employee_profile_audits`. Requests that make no actual changes return `200` without adding an audit record. Apply the profile audit migration with `npm run db:deploy` from `backend`.

The schema includes the supplied recruitment, screening, policy, and chat tables. `departments`, `job_positions`, `employees`, `users`, and `roles` were initially minimal referenced models. Employee name, email, phone, and linked account fields were added for registration; name/email and user credentials remain nullable in the schema to preserve any pre-existing minimal rows, while the registration API requires and supplies them.

### Performance management authorization

The performance endpoints are mounted under `/api/v1/performance-goals`, `/api/v1/performance-evaluations`, `/api/v1/performance-feedbacks`, and `/api/v1/performance-history`. They require an active session and derive permissions from the authenticated user's database roles; client-supplied identity and role headers are ignored. `System Admin` and `HR Manager` have read/write/admin access. `HR Officer` has read-only access; drafts and private evaluation notes are excluded. Other roles are denied. Write operations that record an employee actor require the account to be linked to an employee record.

### Employee directory and administrator updates

Apply the role-assignment migration from `backend` with `npm run db:deploy`, then seed the built-in roles with `npm run db:seed`. Only users assigned the `System Admin` role may list or update other employee records. Assign that role deliberately to a trusted account by inserting its user ID and the seeded role ID into `user_roles`; for example, in PostgreSQL:

```sql
INSERT INTO "user_roles" ("user_id", "role_id")
SELECT 7, "role_id"
FROM "roles"
WHERE "role_name" = 'System Admin'
ON CONFLICT DO NOTHING;
```

Replace `7` with the trusted account's actual `user_id`. New employee registrations do not grant administrative access. The API checks the role assignment in the database on each directory/update request.

List employee records with:

```http
GET /api/employees?search=alex&page=1&limit=20
Cookie: hrms_session=<browser-managed>
```

`search` matches name, email, or phone case-insensitively. Optional `fullName`, `email`, and `phone` filters apply additional case-insensitive substring filters. `page` defaults to `1`; `limit` defaults to `20` and must be between `1` and `100`. The response contains employee ID, name, email, and phone, with pagination metadata.

Administrators can update a record using `PATCH /api/employees/:employeeId` and a JSON object containing one or more of `fullName`, `email`, and `phone`. Email must be valid and unique, and is synchronized to the linked login account when one exists. Phone may be `null` to clear it. Protected fields such as employee ID, user ID, and password are rejected. Successful changes are audited transactionally with the administrator's user ID and before/after values. Requests without a valid active session cookie receive `401`; authenticated users without the `System Admin` role receive `403`.
