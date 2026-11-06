# Recruitment & Interview Management

This document covers the BE-18 vacancy, BE-19 application, and BE-20 interview APIs implemented by the backend.

## Status and deployment warning

The module validates recruitment roles and protects every staff-only route. It deliberately trusts only `req.user.roles`, a server-side principal that must be populated by verified authentication middleware. **This repository currently has no authentication middleware, no User-to-Role relationship, and no User-to-Employee relationship.** Therefore, private routes return `401` until the application is integrated with the separate, verified HRMS Authentication module. No client-supplied user ID or role is accepted as authentication.

Do not expose staff-only routes as production-ready until that shared authentication and role integration is approved, implemented, and tested. Confirm the contract against the existing Authentication module before integration. No database schema or shared authentication files are changed by this module update.

## Overview

- Public vacancy reads expose only vacancies in `Open` status.
- Public candidates can submit an application to an open vacancy.
- Staff-only operations require one of `System Admin`, `HR Manager`, `HR Officer`, or `Recruiter`.
- Application and interview records, including candidate personal information, are only returned from staff-only routes.
- Writes that depend on state or scheduling use serializable transactions; application submission retries serialization conflicts.

Base URL: `http://localhost:5000/api/v1`

Successful responses use `{ "success": true, "data": ... }` unless noted below. Errors use:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A concise error description"
  }
}
```

## Folder structure and architecture

```text
backend/
  prisma/
    schema.prisma
    migrations/
  src/
    app.js
    config/prisma.js
    controllers/
      vacancyController.js
      applicationController.js
      interviewController.js
    middleware/
      recruitmentAuthorization.js
      recruitmentRateLimit.js
    routes/
      vacancyRoutes.js
      applicationRoutes.js
      interviewRoutes.js
  test/
    recruitment.api.test.js
    recruitment.database.integration.test.js
```

Express routes apply recruitment authorization and public rate limits; controllers validate requests and use the shared Prisma client. Prisma relations connect vacancies to departments and positions, applications to candidates and vacancies, and interviews to applications and optional interviewer employees.

## Endpoints

### BE-18 — Job vacancies

| Method and path | Access | Description |
|---|---|---|
| `GET /job-vacancies?page=1&pageSize=50` | Public / HR | Lists open vacancies publicly; authorized recruitment roles can list all statuses. `pageSize` is 1–100. Staff may add `status=Draft`, `Open`, or `Closed`. |
| `GET /job-vacancies/:vacancyId` | Public / HR | Public callers see open vacancies only. Staff roles may retrieve any vacancy. |
| `POST /job-vacancies` | HR roles | Creates a vacancy as `Draft`. |
| `PATCH /job-vacancies/:vacancyId` | HR roles | Updates vacancy fields and/or applies an allowed status transition. |
| `POST /job-vacancies/:vacancyId/publish` | HR roles | Publishes a draft vacancy. |
| `POST /job-vacancies/:vacancyId/close` | HR roles | Closes a draft or open vacancy. |
| `DELETE /job-vacancies/:vacancyId` | HR roles | Deletes only if no applications reference the vacancy; otherwise returns `409`. Closing is preferred for records with history. |

Create request:

```json
{
  "departmentId": 2,
  "positionId": 4,
  "jobTitle": "Backend Engineer",
  "jobDescription": "Build and maintain backend services.",
  "requirements": "Node.js and PostgreSQL experience."
}
```

`departmentId` and `jobTitle` are required. `positionId` may be a valid position ID or `null`. Text fields are capped at 20,000 characters and the title at 150. `status` may only be set to `Draft` at creation; `publishedAt` is server-managed.

Example response:

```json
{
  "success": true,
  "data": {
    "vacancyId": 12,
    "departmentId": 2,
    "positionId": 4,
    "jobTitle": "Backend Engineer",
    "status": "Draft",
    "publishedAt": null
  }
}
```

Vacancy transitions are `Draft -> Open`, `Draft -> Closed`, and `Open -> Closed`. `Closed` is terminal. Publishing records `publishedAt`. Invalid transitions return `409 INVALID_STATUS_TRANSITION`.

### BE-19 — Candidate applications

| Method and path | Access | Description |
|---|---|---|
| `POST /job-applications` | Public | Submits an application to an open vacancy. |
| `GET /job-applications?page=1&pageSize=50&status=Submitted` | HR roles | Lists applications and candidate details. |
| `GET /job-applications/:applicationId` | HR roles | Retrieves one application and its candidate/vacancy details. |
| `PATCH /job-applications/:applicationId/status` | HR roles | Advances or rejects an application. |

Submission request:

```json
{
  "fullName": "Jordan Example",
  "email": "jordan@example.com",
  "phone": "+1 555 123 4567",
  "vacancyId": 12,
  "resumePath": "opaqueUploadObjectKey"
}
```

`fullName`, `email`, and a positive integer `vacancyId` are required. Phone is optional and validated. `resumePath`, if supplied, must be an opaque alphanumeric storage key; this API does not upload files or accept filesystem paths or URLs.

For privacy, both a new application and a duplicate submission return the same response and do not expose an application ID or candidate data:

```json
{
  "success": true,
  "message": "Application received"
}
```

The status code remains `201` to preserve the original endpoint's success status. The response body intentionally no longer includes the created application, candidate, or vacancy: the same generic response is returned for new and duplicate submissions to avoid exposing candidate PII or enabling application enumeration. This is an intentional response-body compatibility change. The operation checks duplicates using normalized email and vacancy inside a serializable transaction and retries serialization/unique-conflict errors up to three attempts. A missing, closed, or draft vacancy returns `404 VACANCY_NOT_FOUND`.

The implemented application transitions are `Submitted -> Screening/Rejected`, `Screening -> Shortlisted/Rejected`, `Shortlisted -> Interview/Rejected/Selected`, and `Interview -> Rejected/Selected`. `Rejected` and `Selected` are terminal. Repeating the current status is allowed. A status change to `Rejected` or `Selected` is rejected while a scheduled interview exists; cancel or complete it first. These transitions follow the statuses already present in the schema; HR must confirm this workflow before production use.

### BE-20 — Interviews

| Method and path | Access | Description |
|---|---|---|
| `GET /interviews?page=1&pageSize=50&status=Scheduled` | HR roles | Lists interviews and related candidate/application details. |
| `GET /interviews/:interviewId` | HR roles | Retrieves one interview. |
| `POST /interviews` | HR roles | Schedules an interview. |
| `PATCH /interviews/:interviewId` | HR roles | Reschedules or updates interview details, feedback, or status. |
| `PATCH /interviews/:interviewId/cancel` | HR roles | Cancels a scheduled interview. |

Schedule request:

```json
{
  "applicationId": 31,
  "interviewerEmployeeId": 8,
  "interviewDate": "2027-01-15T14:30:00.000Z",
  "interviewType": "Video",
  "durationMinutes": 60
}
```

The date must be a valid future ISO timestamp with a timezone. Duration is 1–1,440 minutes. `interviewType` is required and limited to 50 characters. `interviewerEmployeeId` is optional; when supplied, it must reference an employee. The interviewer cannot have another overlapping `Scheduled` interview. Interviews can be scheduled only for `Shortlisted` or already-`Interview` applications; `Rejected` applications are explicitly blocked. Scheduling a `Shortlisted` application creates the interview and changes the application status to `Interview` in the same serializable transaction. Invalid schedule races are rejected; confirm this workflow with HR before production use.

Interview statuses are `Scheduled`, `Completed`, and `Cancelled`. A scheduled interview can become completed or cancelled; completed and cancelled interviews cannot be rescheduled, and completed interviews cannot be cancelled. Feedback may be up to 10,000 characters. These state rules should be confirmed by HR.

## Authentication and permissions

The route middleware expects a trusted, server-populated principal with this shape:

```js
req.user = { roles: ["Recruiter"] };
```

The existing shared Authentication module must verify the request and populate `req.user.roles` as an array of role-name strings before the recruitment routers run. The recruitment code does not verify tokens, create this principal, or trust request JSON, query parameters, or client-selected headers. If `req.user` is absent, staff routes return `401`; if roles are absent or do not include an allowed role, they return `403`. The permitted roles are `System Admin`, `HR Manager`, `HR Officer`, and `Recruiter`. `Department Manager` and `Employee` are not granted access to candidate or interview data. This contract must be checked against the separate Authentication module before integration.

This repository does not currently create `req.user` from a verified identity, so staff-only routes deny requests with `401`. Role authorization is global to the HR/recruitment roles; department-scoped access cannot be enforced until the shared identity, employee, and department relationships are defined.

## Data models and relationships

The current Prisma schema includes:

- `JobVacancy`: required department, optional job position, vacancy state and publication timestamp.
- `Candidate`: name, email, optional phone.
- `JobApplication`: candidate, vacancy, optional resume storage key, application date and status.
- `Interview`: application, optional interviewer employee, timestamp, duration, type, status and feedback.
- Minimal shared `Department`, `JobPosition`, `Employee`, `Role`, and `User` models.

No schema migration is included or required for the implemented workflow against the current schema. The schema does not associate users with roles or employees and has no database uniqueness constraint for candidate email/application pairs or interviewer time ranges. Duplicate submissions and interviewer conflicts are checked inside serializable endpoint transactions; submission retries serialization conflicts, and scheduling reports a conflict when the database aborts a conflicting transaction. These protections apply to these API paths, not arbitrary database writes, and do not replace database-level constraints for global guarantees. Adding such constraints would require assessing existing data and an approved schema change.

## Security controls and known limitations

- Candidate PII is excluded from public application responses; application and interview reads are staff-only.
- Public vacancies expose only `Open` records. Candidate submissions require an open vacancy.
- Public vacancy reads are limited to 60 requests per source IP per minute; submissions are limited to 5 per source IP per 15 minutes.
- Rate limiting is in-memory and per process, not distributed. Behind a reverse proxy, requests may share the proxy's source address. Use a shared rate limiter and explicitly trusted proxy configuration before production.
- Request JSON is limited to 32 KB. Invalid JSON and oversized requests receive JSON errors.
- Candidate email is not verified by this module. Public applicants cannot retrieve or modify an application after submission.
- Resume upload/storage is not implemented. `resumePath` is only an opaque token field.
- Application/interview consistency rules (interviews require `Shortlisted`/`Interview`; terminal application changes require no scheduled interview) and vacancy/application transition graphs require HR/business-owner confirmation.
- Resource-scoped permissions (for example Department Manager access to only one department) are not implementable with the current skeletal identity models.
- The deterministic API and authorization suites mock Prisma and inject `req.user` only in isolated test apps. A PostgreSQL integration test exercises persistence, duplicate submissions, state consistency, and scheduling conflict behavior; it was not run unless both `TEST_DATABASE_URL` and its exact database-name confirmation are provided.
- In-memory rate limiting is per process. Behind a reverse proxy, requests may share the proxy's source address; use a shared limiter and configure trusted proxies before production.

## Setup and tests

From `backend`, configure `DATABASE_URL`, install the dependencies from the existing lockfile if needed, and prepare Prisma:

```powershell
npm ci
npm run db:generate
npm run db:deploy
npm test
```

The database integration suite must use a separately provisioned PostgreSQL test database (for example, `hrms_recruitment_test`) with the existing Prisma migrations already applied. Use a test-only login and never point these variables at production or shared development data. The test refuses a database whose name lacks a `test` token and requires an explicit confirmation matching the exact database name. It only removes records matching its randomly generated test email and test-run IDs:

```powershell
$env:TEST_DATABASE_URL = "postgresql://test_user:test_password@localhost:5432/hrms_recruitment_test?schema=public"
$env:CONFIRM_RECRUITMENT_TEST_DATABASE = "hrms_recruitment_test"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run db:deploy
Remove-Item Env:DATABASE_URL
npm run test:database
Remove-Item Env:TEST_DATABASE_URL
Remove-Item Env:CONFIRM_RECRUITMENT_TEST_DATABASE
```

`npm test` runs the API, validation, authorization, privacy, state consistency, mocked concurrency, conflict, error-handling, and rate-limit tests. The database-backed test is skipped when `TEST_DATABASE_URL` is absent and refuses to connect unless `CONFIRM_RECRUITMENT_TEST_DATABASE` exactly matches its database name.
