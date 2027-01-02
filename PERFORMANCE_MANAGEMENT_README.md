# Performance Management API

## Status and integration

Performance routes use the HRMS session authentication middleware and resolve the employee identity, roles, permissions, and direct-report scope from database records. The frontend signs in through the existing email/password plus email/SMS OTP flow; session cookies are sent with API requests. Requests without a valid session fail with `401`. Client-provided role, employee, or manager IDs never establish authorization.

Deployments must apply the employee manager-assignment migration before using Department Manager team reviews. The migration is included in `backend/prisma/migrations/20261230000000_employee_manager_assignment`; it has not been applied to a developer database as part of this work.

## Architecture

```text
backend/
  src/
    app.js
    config/prisma.js
    controllers/
      employeeGoal.controller.js
      evaluationFeedback.controller.js
      evaluationRating.controller.js
      evaluationSubmit.controller.js
      goalTracking.controller.js
      performanceEvaluation.controller.js
      performanceFeedback.controller.js
      performanceGoal.controller.js
      performanceHistory.controller.js
      performanceContext.controller.js
      performanceManager.controller.js
      teamEvaluation.controller.js
    middleware/
      errorHandler.js
      performanceAuthorization.js
    routes/
      performanceEvaluation.routes.js
      performanceFeedback.routes.js
      performanceGoal.routes.js
      performanceHistory.routes.js
      performanceContext.routes.js
      performanceManager.routes.js
    utils/
      AppError.js
      evaluationCriteria.js
      requestValidation.js
  test/
    performance-controllers.test.js
    performance-postgres.integration.test.js
    performance-security.test.js
```

Routes apply the fail-closed authentication gate and endpoint capability checks. Controllers validate inputs, enforce employee scope, derive actor identities from the verified principal, and access PostgreSQL through the existing Prisma client. There is no separate service layer in this repository; controllers follow the existing direct-Prisma pattern.

## Authentication and authorization

The existing authentication middleware validates the HRMS session cookie or a signed bearer token against the session table, then loads the user's Employee association and role names from the database. The performance authorization middleware derives capabilities from `backend/src/config/rolePermissions.js` and direct reports from `employees.manager_id`.

```js
req.auth = {
  verified: true,
  userId: 21,                 // User.userId; never treated as Employee.employeeId
  employeeId: 8,              // Resolved from the authenticated User record
  employeeIds: [8, 14],       // Self plus database-resolved direct reports
  permissions: [
    "performance:goals:read",
    "performance:goals:write"
  ]
};
```

`employeeIds` and `permissions` are server-trusted authorization results, not client claims. Reads and writes require an explicit capability and the requested employee ID must be in the trusted scope. Writes that record an actor also require a verified employee ID that resolves to an Employee record.

Role policy:

| Role | Performance access |
|---|---|
| HR Manager | Read and submit reviews for other employees; administer manager assignments |
| Department Manager | Read and submit reviews for active direct reports only |
| HR Officer | Read team reviews; cannot create, edit, or submit reviews |
| Employee | Read own performance history only |
| System Admin | No Performance Management access |

No role may submit a review for themselves. Changing an employee's manager is HR-Manager-only; the API rejects inactive or ineligible managers, self-assignment, and reporting cycles.

Additional capabilities used by the module:

| Capability | Purpose |
|---|---|
| `performance:goals:read` / `performance:goals:write` | Read or manage goals within the employee scope |
| `performance:evaluations:read` / `performance:evaluations:write` | Read or manage evaluations within the employee scope |
| `performance:evaluations:drafts:read` | Read draft evaluations |
| `performance:evaluations:notes:read` | Read evaluator notes (`strengths`, `improvementAreas`) |
| `performance:evaluations:admin` | Edit/submit/delete another evaluator's draft |
| `performance:evaluations:team:read` | List employees in the caller's authorized team scope |
| `performance:feedback:read` / `performance:feedback:write` | Read or record feedback within the employee scope |
| `performance:feedback:admin` | Edit/delete another author's feedback |
| `performance:history:read` | Read submitted history within the employee scope |
| `performance:manager:assign` | Assign or clear an employee's manager |

These are capability names only; the repository contains no approved role-to-capability mapping. Until that is supplied by the shared authentication/authorization implementation, every route remains inaccessible. Evaluations are editable only by their recorded evaluator unless the explicit admin capability is present. Feedback edits/deletes are limited to the recorded author unless its explicit admin capability is present.

## Database relationships and policy limits

The existing Prisma models relate `PerformanceGoal`, `PerformanceEvaluation`, and `PerformanceFeedback` to `Employee`. Evaluations are unique by `(employeeId, periodLabel)`, and feedback can optionally relate to an evaluation. `Employee.managerId` is a nullable self-reference to `Employee.employeeId`, with a `SET NULL` delete rule and index. The existing scalar `assignedBy`, `evaluatedBy`, and `givenBy` fields have no Employee foreign keys.

Remaining policy/schema limits:

- Whether employees may see their own evaluation ratings, feedback, and evaluator notes.
- Audit/history requirements beyond the current `createdAt`/`updatedAt` fields.
- Evaluation-period dates and rules: only a `periodLabel` exists, so chronological period overlap cannot be validated.

## API endpoints

All paths are prefixed with `/api/v1`. Every endpoint below requires a trusted authenticated principal, its listed capability, and employee scope. The body examples describe request data only; never send identity or permissions as client authorization.

### Employee goals

| Method and path | Capability | Behavior |
|---|---|---|
| `POST /performance-goals` | `performance:goals:write` | Create a goal for an in-scope employee |
| `GET /performance-goals?employeeId=&status=&page=&limit=` | `performance:goals:read` | Paged goals for one required, in-scope employee |
| `GET /performance-goals/employee/:employeeId?page=&limit=&status=` | `performance:goals:read` | Employee goals and progress summary |
| `GET /performance-goals/:id` | `performance:goals:read` | Retrieve one in-scope goal |
| `PATCH /performance-goals/:id` | `performance:goals:write` | Change title, description, or dates while open |
| `PATCH /performance-goals/:id/status` | `performance:goals:write` | Change goal status |
| `PATCH /performance-goals/:id/progress` | `performance:goals:write` | Change progress while `InProgress` |

Create example:

```json
{
  "employeeId": 8,
  "title": "Improve customer response time",
  "description": "Reduce the average response time.",
  "startDate": "2026-01-01",
  "dueDate": "2026-03-31"
}
```

Dates must be real `YYYY-MM-DD` dates; the due date cannot precede the start date. Titles are required and limited to 200 characters. Status transitions are `NotStarted -> InProgress|Cancelled` and `InProgress -> Completed|Cancelled`; completed and cancelled are final. Completion sets progress to 100. Progress is an integer from 0 to 100 and can be changed only while `InProgress`. Updates that race a state transition are rejected.

### Evaluations

| Method and path | Capability | Behavior |
|---|---|---|
| `POST /performance-evaluations` | `performance:evaluations:write` | Create one draft for an in-scope employee and period label |
| `GET /performance-evaluations/team?periodLabel=&page=&limit=` | `performance:evaluations:team:read` | List in-scope employees and their review status for a period |
| `GET /performance-evaluations?employeeId=&periodLabel=&status=&page=&limit=` | `performance:evaluations:read` | Paged evaluations; defaults to submitted only |
| `GET /performance-evaluations/:id` | `performance:evaluations:read` | Retrieve an in-scope evaluation; drafts require `performance:evaluations:drafts:read` |
| `GET /performance-evaluations/:id/feedbacks?page=&limit=` | `performance:feedback:read` | Paged feedback for an in-scope evaluation |
| `PATCH /performance-evaluations/:id` | `performance:evaluations:write` | Set ratings/notes while the draft remains open |
| `POST /performance-evaluations/:id/submit` | `performance:evaluations:write` | Finalize a complete draft |
| `DELETE /performance-evaluations/:id` | `performance:evaluations:write` | Delete a draft only |

Create example:

```json
{ "employeeId": 8, "periodLabel": "2026-Q4" }
```

The existing approved criteria are `workQuality`, `productivity`, `teamwork`, and `communication`, each an integer from 1 through 5. The existing utility computes their arithmetic mean rounded to two decimal places. All four must be rated before submission. The schema only stores a 50-character `periodLabel`; it does not define start/end dates or validate overlap. The database unique constraint prevents a second evaluation with the same employee and label. Draft rating updates, submissions, and deletion use serializable transactions and conditional `status = Draft` writes. Finalized evaluations cannot be changed or deleted through these handlers.

Example rating update:

```json
{
  "workQuality": 4,
  "productivity": 3,
  "teamwork": 5,
  "communication": 4,
  "strengths": "Collaborates across teams.",
  "improvementAreas": "Continue documenting decisions."
}
```

Evaluator notes are omitted unless the principal has `performance:evaluations:notes:read`.

### Feedback

| Method and path | Capability | Behavior |
|---|---|---|
| `POST /performance-feedbacks` | `performance:feedback:write` | Record feedback for an in-scope employee |
| `GET /performance-feedbacks?employeeId=&evaluationId=&type=&page=&limit=` | `performance:feedback:read` | Paged, employee-scoped feedback |
| `GET /performance-feedbacks/:id` | `performance:feedback:read` | Read one in-scope feedback record |
| `PATCH /performance-feedbacks/:id` | `performance:feedback:write` | Author or explicit admin can update draft-linked feedback |
| `DELETE /performance-feedbacks/:id` | `performance:feedback:write` | Author or explicit admin can delete draft-linked feedback |

Create example:

```json
{
  "employeeId": 8,
  "evaluationId": 42,
  "type": "Strength",
  "comment": "Consistently shares useful project updates."
}
```

Allowed types are `Strength`, `Improvement`, and `General`. Comments must be non-empty and no longer than 2,000 characters. The author ID is taken from the verified Employee identity and client-supplied actor fields are rejected. Linked evaluations must belong to the same employee and remain draft. Feedback mutation uses serializable transactions when checking linked evaluation state.

### Performance history

| Method and path | Capability | Behavior |
|---|---|---|
| `GET /performance-history/employee/:employeeId?page=&limit=&from=&to=&periodLabel=&evaluationId=` | `performance:history:read` | Paged submitted evaluations, goal counts, and optionally authorized feedback summary |
| `GET /performance-history/employee/:employeeId/evaluations/:evaluationId` | `performance:history:read` | One submitted evaluation for that employee |
| `GET /performance-history/me` | `performance:history:read` | The authenticated employee's own submitted history |

### Performance access and manager assignments

| Method and path | Capability | Behavior |
|---|---|---|
| `GET /performance-context` | Authenticated session | Return the caller's employee ID, roles, and performance capabilities for frontend gating |
| `PATCH /performance-management/employees/:employeeId/manager` | `performance:manager:assign` | Set `managerId` to an eligible active manager ID or clear it with `null` |

History is ordered newest first, filters `from`/`to` by evaluation `createdAt`, and excludes drafts. Draft history cannot be enabled through a query parameter. Feedback records/counts are omitted unless `performance:feedback:read` is present; evaluator notes require their separate capability. Page defaults to 1, limit defaults to 20 and is capped at 100. Empty history returns an empty list and zero count.

## Response and error behavior

Successful responses use `{ "success": true, "message": "...", "data": ... }`. Failures use `{ "success": false, "message": "...", "error": { "code": "..." } }`. Authentication is `401`; missing endpoint capability or employee scope on a requested employee is `403`; inaccessible object IDs and missing records are both `404`; validation is `422`; malformed query/IDs are `400`; duplicate/state conflicts are `409`. Known Prisma duplicate, foreign-key, not-found, and serialization errors are mapped without returning database details. Unhandled 5xx logs include only error name/code, not request payloads.

## Testing

Run mocked/controller and HTTP security tests from `backend`:

```powershell
npm test
```

The PostgreSQL integration test is opt-in. Set `TEST_DATABASE_URL` only to an isolated database or schema whose name contains `test`, apply the existing migrations there, then run `npm test`. The test checks the unique evaluation constraint and the database conditional-write finalization race. It never uses `DATABASE_URL` from the developer environment as a fallback and is skipped when no explicitly isolated test URL is set.

## Deployment and verification notes

- Apply the new manager-assignment migration before enabling Department Manager team access.
- Real PostgreSQL behavior is not verified unless the opt-in integration test runs against an explicitly isolated test database.
- Evaluation date windows/overlap policy and audit-history retention are not represented in the existing schema.
