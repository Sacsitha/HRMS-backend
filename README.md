# HRMS-backend
Backend API for an AI-powered Human Resource Management System, built with Node.js using an MVC architecture, secure authentication, and REST APIs.

## PostgreSQL and Prisma

Set `DATABASE_URL` in `backend/.env` to your PostgreSQL connection string. A template is available in `backend/.env.example`:

```env
DATABASE_URL="postgresql://postgres:your_password@localhost:5432/hrms_db?schema=public"
```

Create the `hrms_db` database, then run these commands from `backend`:

```sh
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

The Prisma schema is in `backend/prisma/schema.prisma`; the shared Prisma client is exported from `backend/src/config/prisma.js`. Start the API with `npm run dev` or `npm start`.

The schema includes the supplied recruitment, screening, policy, and chat tables. `departments`, `job_positions`, `employees`, `users`, and `roles` are included as minimal referenced models because their full definitions were not part of the supplied SQL. Expand those models before using them if your existing database has additional columns.

## Role management

Role-changing endpoints require `req.user` to be set by the application's authentication middleware. The role middleware accepts a `role` claim or many-to-many `roles`/`userRoles` values containing the seeded `System Admin` role (also recognized as `SYSTEM_ADMIN`). The authenticated user ID must be available as `userId`, `id`, or a numeric `sub` claim so changes can be audited. This repository does not include JWT authentication middleware; connect the team's existing middleware before using these endpoints.

The role management migration adds the `user_roles` table and role change audit table. Review the target database for an existing `user_roles` table before applying migrations, because the initial checked-in migration does not create it.

## Authentication

The API uses the session-backed JWT authentication middleware for protected routes. Configure `JWT_SECRET` with at least 32 bytes. Login (`POST /api/auth/login`) and OTP verification (`POST /api/auth/verify-otp`) are public; logout requires authentication. Dashboard, reporting, and role-changing routes authenticate requests and read role assignments from `user_roles` on each request. Role changes are audited using the authenticated `req.auth.userId`.

Apply the additive `0003_authentication_sessions_otp` migration before using auth endpoints. Login OTP delivery requires SMTP variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, optionally paired `SMTP_USER` and `SMTP_PASSWORD`) and Twilio variables (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`). Configure `CORS_ORIGIN` for the frontend origin when using credentialed browser requests. The session cookie is HTTP-only and secure.

The repository does not include account provisioning; login requires an existing User with an email/password hash and a linked Employee record with a valid international phone number.

## Dashboard summary

`GET /api/v1/dashboard/summary` is registered under `/api/v1` and restricted to authenticated HR Managers and System Administrators. The API returns:

- `headcount.totalEmployees`, counted from Employee records. Active/inactive and department breakdowns are explicitly unavailable because Employee has no status or department relation in the current schema.
- `leave.total`, `leave.pending`, `leave.approved`, and `leave.rejected`, counted from `LeaveRequest` grouped by its `PENDING`, `APPROVED`, and `REJECTED` status.
- `recruitment.vacancies` and `recruitment.applicants`, grouped by their existing status fields. Applicant totals count `JobApplication` records.

Available count metrics return zero when their tables have no rows. Database query failures return HTTP 500 with error code `INTERNAL_SERVER_ERROR`. Apply the additive `0004_leave_requests` migration only after checking the target database and Prisma migration history. The supplied Leave model relates requests to leave types; `employeeId` is stored as an integer without an Employee relation or foreign key.

Dashboard tests use a mocked Prisma client; they do not verify the schema or migration against a live database.
