# Administration & Cross-Module Integration Assessment

**Assessment type:** Read-only; no merges or branch switches performed.
**Repository:** `Sacsitha/HRMS-backend`
**Current branch:** `feature/training` at `a1bfe46`
**Recommended integration base:** `dev` at `f8ca978`, subject to confirming that `dev` is the intended integration target.

## Executive summary

The Administration & Reporting branch has a compatible *authentication concept* with the Authentication branch: both use an authenticated `req.auth.userId` and database-backed role assignments. They are **not currently drop-in compatible** with the Authentication branch's Prisma client or migration history. In particular, role relation names and assignment fields differ, and the Authentication branch has no `RoleChangeAudit` model/table. The Admin dashboard/report also expects a `LeaveRequest` model that is absent from the Authentication branch's schema.

Recruitment, Payroll, Performance, and Leave/Attendance are sibling branches with different, incomplete principal contracts. In their current form they do not consume the Authentication middleware's `req.auth` contract consistently. Several are deliberately fail-closed, but will remain unavailable until their routes receive an adapter backed by the verified session and authoritative database records.

Do not merge complete schemas or migration folders wholesale. First choose one shared Prisma schema and migration lineage, then integrate module code against it. No schema or application changes are made in this assessment.

## Branch and worktree inspection

Available local branches include:

| Branch | Head observed | Notes |
|---|---|---|
| `feature/training` | `a1bfe46` | Current branch; contains Administration & Reporting work and session-backed auth code. |
| `dev` | `f8ca978` | Contains merge of `feature/auth-employee-management`, plus `0002_indexes_and_role_constraint`. |
| `feature/auth-employee-management` | `6a729a8` | Session-backed authentication and expanded employee/organization schema. Its head is already an ancestor of `dev`. |
| `feature/recruitment-management` | `9662a3b` | Recruitment endpoints and separate authorization assumptions. |
| `feature/payroll-records` | `f4e1067` | Payroll endpoints, payroll models, separate authorization assumptions. |
| `feature/performance-member4` | `7d72f27` | Performance endpoints, models, and a distinct principal/permission contract. |
| `feature/Leave-attendance-member2` | `c35b200` | Leave and Attendance endpoints; authentication is explicitly unavailable. |

`feature/training` and these feature branches are not simple descendants of one another. Each module branch carries its own snapshot of `backend/prisma/schema.prisma` and migrations. The worktree was already dirty from the preceding Administration & Reporting work; those changes were left untouched. This assessment adds only this document.

## Authentication contract

The existing authentication implementation in `backend/src/middleware/authenticate.js`:

1. Accepts a signed HS256 token or the HTTP-only session cookie.
2. Validates JWT claims (`sub` and `sid`), then resolves the session hash in the database.
3. Checks session expiry and that the database `userId` matches the JWT subject.
4. Sets `req.auth = { userId, sessionHash }`; it does not trust a role or employee ID from the request.

`backend/src/middleware/authorizeRole.js` checks `UserRole` on each request by the verified `req.auth.userId`, so role revocation takes effect on subsequent requests. The shared `User` key is an integer `userId`; `Employee` is a distinct integer `employeeId` and, on the Authentication/`dev` schema, maps to a user through nullable unique `Employee.userId`. The token/principal does **not** contain `employeeId`, roles, or permissions.

There is no `Permission` database model. The Authentication branch defines a static `ROLE_PERMISSIONS` map in `backend/src/config/rolePermissions.js`, and `authorizePermission` maps a permission string to role names before applying database-backed `authorizeRole`. The current Authentication permission list covers employee, department, and position operations; it does not define Payroll or Performance permissions.

The current Administration role/dashboard/report routes use the same verified `req.auth` and database-backed role middleware, which is the right integration boundary. The legacy `backend/src/middleware/roleMiddleware.js` instead reads role data from `req.user`; it is not the database-backed contract used by the current role routes and should not be treated as an integration adapter.

## Cross-module contract comparison

| Area | Principal/authorization assumed by branch | Compatibility with Authentication |
|---|---|---|
| Administration & Reporting (`feature/training`) | `req.auth.userId`; current role checks query `UserRole` by role name. | **Partial.** Identity and role lookup pattern match. Admin role listing expects a different Prisma relation name, an assignment timestamp field, and a role-audit model not present in the Auth/`dev` schema. |
| Recruitment (`feature/recruitment-management`) | Mutating routes use `req.user.roles` as an array of strings and hard-coded role names. Public vacancy reads are unauthenticated. Its `app.js` does not install Authentication middleware. | **Incompatible until adapted.** Authentication sets `req.auth`, not `req.user`; protected mutations fail closed with 401, while public reads remain public by design. No database-backed role middleware is wired into the recruitment router. |
| Payroll (`feature/payroll-records`) | Middleware expects `req.user.employeeId` and `req.user.roles`. Routes request permission strings, but the exported `authorizePayroll` is created with an empty permission-to-role map. Its `app.js` does not install Authentication middleware. | **Incompatible and currently unavailable.** No principal is populated; even if populated, the default empty map denies all payroll permissions. No safe employee self-scope can be inferred from a client-supplied ID. |
| Performance (`feature/performance-member4`) | Requires `req.auth.verified === true`, `userId`, plus `employeeId`, `employeeIds`, and `permissions` for individual access checks. Its app does not attach the Authentication middleware/principal adapter. | **Incompatible until adapted.** Authentication supplies only `userId` and `sessionHash`; it does not set `verified`, employee scopes, or permissions. Current permission configuration has no Performance permission entries, so routes must remain denied until policy is explicitly defined. |
| Leave & Attendance (`feature/Leave-attendance-member2`) | Controllers consume `req.leaveAttendancePrincipal` with `employeeId`, role `MANAGER`, and `managedEmployeeIds`. All leave/attendance routes install `authenticationUnavailable`. | **Intentionally unavailable.** Requests return 503 before controllers run. Authentication has no `req.leaveAttendancePrincipal` and the schema provides no manager-to-employee hierarchy to derive `managedEmployeeIds`. |

Across all modules, `userId` and `employeeId` are different identity domains. The safe mapping available in the Authentication schema is a database lookup through `Employee.userId`; modules must not accept a request body, query parameter, or header as proof of the caller's employee identity or scope.

## Prisma schema compatibility and data relationships

### Shared identity models

- The Authentication/`dev` schema has `User.employee` and nullable unique `Employee.userId`, while current Administration code also uses the user ID as the audit actor. This relationship supports resolving an employee after authenticating the user, but the mapping must be done server-side.
- Authentication names the reverse relation on `User` as `roles`; `feature/training` names it `userRoles`. The Authentication model names the relation on `Role` as `userRoles`.
- Authentication `UserRole` has `(userId, roleId)` as its primary key and a `role_id` index, but no `assignedAt`. The Administration schema includes `assignedAt`.
- Authentication/`dev` has no `RoleChangeAudit` model. The Administration schema and role controller use `RoleChangeAudit` and expect the audit writes to be atomic with role mutations.
- `dev` adds unique `Role.roleName`; the current Administration schema does not express that uniqueness. The `dev` migration can fail if duplicate role names already exist in the database.

**Compatibility result:** role lookups by verified user ID and role name are compatible in principle. Admin `GET /users/roles` must use the Auth schema's `User.roles` relation name (or an agreed relation name), and `GET /users/:userId/roles` cannot select `assignedAt` until the schema/migration is reconciled. Admin writes requiring role audits cannot run against Auth/`dev` until an approved audit model/table migration is included.

### Employee and organization models

The Authentication/`dev` schema expands the minimal Employee model with `departmentId`, `positionId`, and `isActive`, and adds Department/JobPosition names and employee relations. It adds employment records, employee profile audits, contacts, and documents. Current Administration's employee headcount and report are intentionally minimal; after integration, active status, departments, and employment dates are available for additional verified dashboard/report functionality without inventing fields.

The Auth schema also makes employee position selection department-aware using a composite `(positionId, departmentId)` relation, while current `feature/training` and the Recruitment snapshot use a simpler position relation. Do not replace the Auth schema with Recruitment's snapshot; reconcile all `JobPosition`, `Employee`, and vacancy relations while preserving existing vacancy/application tables and data.

### Module data models

| Module | Schema found on its branch | Relationship gap / merge concern |
|---|---|---|
| Recruitment | Vacancy, candidate, application, interview, screening, and review models. | Its schema snapshot omits Authentication's expanded Employee and role/session relations. Preserve Auth's shared Employee and organization models while carrying forward recruitment fields and interview migration. |
| Payroll | `SalaryDetail`, `Payroll`, `Payslip`, and `PayrollAuditLog`, linked to `Employee.employeeId`. | Payroll data is not linked directly to `User`; an authenticated user-to-employee lookup is needed. Payroll models are absent from Auth/`dev`. |
| Performance | Goals, evaluations, and feedback linked to `Employee.employeeId`; evaluation author/feedback author use employee IDs. | No direct `User` relation or manager scope; the employee actor must be resolved from verified `userId`. Performance models are absent from Auth/`dev`. |
| Leave & Attendance | `LeaveRequest` has Employee FKs for requester/reviewer; `Attendance` has an Employee FK and unique `(employeeId, date)`. | Auth/`dev` has no LeaveRequest or Attendance model. Current `feature/training` LeaveRequest stores `employeeId` as a scalar without an Employee FK, so this is a real data-integrity migration, not merely a Prisma relation-name adjustment. |

The current Administration dashboard/report expects `LeaveRequest`; that model is not present in Auth/`dev` until the Leave branch is reconciled. Its recruitment aggregation models are in the shared base schema. No Payroll, Attendance, or Performance models are available to the current dashboard/reports.

## Authentication and authorization incompatibilities requiring resolution

1. **Principal shape mismatch:** `req.auth` versus `req.user`, `req.performancePrincipal`, and `req.leaveAttendancePrincipal`. Do not populate those contexts from client input. Add one reviewed server-side adapter after `authenticate` that derives employee identity and role/permission/scope from the database, or convert modules to consume the shared `req.auth` contract.
2. **Permission policy mismatch:** Authentication has static employee/organization permissions; Performance expects a different permission vocabulary, Payroll uses an empty default permission map, and Recruitment uses hard-coded role checks. Approve one role-to-permission matrix and explicitly define module access before enabling routes.
3. **Employee/resource scoping:** Authentication maps a user to one employee but does not produce manager scopes. Performance's `employeeIds` and Leave's `managedEmployeeIds` require a verified policy and data source. No Department Manager-to-employee hierarchy is modeled.
4. **Recruitment public surface:** Vacancy GETs are intentionally public, but all mutation guards depend on missing `req.user`; review whether public listing should expose drafts or otherwise restricted records when routed through the merged app.
5. **Payroll confidentiality:** Payroll and payslip endpoints need both authenticated employee mapping and explicit admin/HR/payroll-role policy, including checks that self-service requests only access the caller's linked employee. Current Admin reports do not expose payroll.
6. **Fail-closed modules:** Leave/Attendance deliberately responds 503; Performance and Payroll are expected to reject missing principal data. Keep these paths unavailable until the verified adapter and role/scope tests exist.

## Migration and deployment risks

The migration directories are independent snapshots and cannot be concatenated and applied without reconciliation:

- `feature/training` has `0002_role_management`, `0003_authentication_sessions_otp`, and `0004_leave_requests`.
- Authentication/`dev` has `0002_employee_registration`, `0002_indexes_and_role_constraint`, `0003_employee_profile_audit`, `0004_user_roles`, and `0005`–`0010` auth/HR migrations.
- Both role-management migration lines create `user_roles`; the Admin line also creates role-change audit structures, while the Auth line does not.
- The Training session/OTP migration and Auth `0006_secure_sessions`/`0007_otp_challenges` both create session/OTP storage.
- The Training `0004_leave_requests` and Leave `0002_leave_attendance` both create leave types/requests; the latter also adds employee/reviewer foreign keys, checks, indexes, and Attendance.
- Migration numbering is reused across branches. Folder names differ, but that does not make the SQL operations compatible. Existing `_prisma_migrations` history and applied DDL determine what can safely run.
- Authentication `0010_hr_management` alters Department, JobPosition, Employee, and security-audit structures and backfills legacy rows. Run and validate it against a disposable copy before any shared database; the later payroll, performance, leave, and recruitment FKs must reference the resulting canonical tables.
- `dev`'s role-name unique index requires duplicate-role inventory before applying to any existing populated database.

Before any migration is approved, compare the selected branch's migration files and generated Prisma schema with the target database's `_prisma_migrations` and actual catalog. Never rewrite an already-applied migration or test against production/shared development data.

## Administration features integrable without shared schema changes

Once running on the canonical Authentication Prisma client:

- The dashboard's Employee count and existing vacancy/application aggregates can use the existing database models. Leave aggregates require the Leave model first.
- Vacancy and application reports can integrate against the shared recruitment models, provided their fields/relations remain intact.
- The employee report's ID-only shape does not require more schema.
- Database-backed role authorization for routes that only check `UserRole` can use the shared `req.auth.userId` contract.

Admin role assignment persistence/auditing is **not fully schema-independent**: assignment rows exist on `dev`, but the controller's `assignedAt` selection and `RoleChangeAudit` writes do not. Integrating the complete BE-30 behavior requires an approved additive migration/schema reconciliation or a code contract that no longer depends on those missing fields/audits. Expanding reports/dashboard to attendance, payroll, or performance also waits for those models and their authorization policies.

## Recommended branch integration order

This is a proposal only; no branch operation was performed.

1. **Use `dev` as the candidate integration base** if confirmed as the team's target: it already includes `feature/auth-employee-management`. Do not merge the Auth branch into it a second time. Preserve the current dirty `feature/training` work; integrate its reviewed Admin code selectively rather than replacing Auth files.
2. **Reconcile the shared schema/migration lineage first.** Retain the Authentication/`dev` identity and employee schema, resolve duplicate migrations, role uniqueness/data, Admin audit persistence, and current LeaveRequest model divergence. Generate Prisma Client only after the canonical schema is agreed.
3. **Integrate Administration BE-30** against `User.roles`, Auth's `UserRole`, DB-backed role authorization, and the approved audit schema. Test concurrent updates and administrator retention using PostgreSQL, not only mocks.
4. **Integrate Recruitment** on the shared Employee/Department/JobPosition base. Replace its `req.user` role contract with the shared verified identity/role path and explicitly retain or alter public vacancy read policy.
5. **Integrate Leave and Attendance** after identity and employee relationships are stable. Replace the 503 middleware only after a manager/employee scope policy is approved and database-backed; add the leave/attendance FK migration after reviewing existing orphan IDs.
6. **Integrate Payroll**, then **Performance**, as separate changes on the canonical Employee model. Each needs a reviewed policy map and verified `userId -> employeeId` adapter before routes are enabled. Keep payroll and performance records out of broad reports unless their confidentiality and resource scopes are approved.
7. **Finish Administration BE-31/BE-32** after module schemas settle. Add only supported aggregates/reports, enforce per-module permissions, and avoid producing totals across rows the caller cannot see.
8. **Run the cross-module regression plan below** on a clean disposable database and on a disposable copy upgraded through the reconciled migration chain before requesting merge approval.

Because all branches modify `backend/prisma/schema.prisma`, `backend/src/app.js`, and/or common models, schema work should be sequenced in the integration branch even if independent controller work is developed separately.

## Cross-module regression testing plan

### Build, schema, and migration checks

- Run `npm test` and syntax checks on the final integrated backend; separately run Recruitment's `npm run test:database`.
- Run `npx prisma validate` and regenerate Prisma Client from the single canonical schema.
- On isolated PostgreSQL databases, apply the reconciled migration set from empty and from a disposable copy at each supported prior migration point. Verify `_prisma_migrations`, FK/index/check constraints, duplicate role behavior, and preservation of seeded/existing rows.
- Exercise migration backfills for legacy departments/positions/employees and verify all Employee references from Recruitment, Leave/Attendance, Payroll, and Performance remain valid.

### Authentication, identity, and permissions

- Test valid Bearer JWT and cookie sessions, expired/revoked sessions, subject/session mismatch, missing/invalid token, and DB failure responses.
- Confirm authenticated `userId` comes from the session record; role changes take effect on the next request.
- Confirm server-side mapping from `req.auth.userId` to `Employee.employeeId`; test users without linked employees and ensure they cannot act as arbitrary employees.
- For each module, test unauthenticated `401`, authenticated but unauthorized `403` (or approved resource-hiding `404`), and DB authorization failure. Send forged `userId`, `employeeId`, `role`, `roles`, `permissions`, and manager-scope values in bodies/headers/query and confirm they are ignored.
- Test each approved role-permission pair and every denied pair. Ensure no permission is implied merely by receiving an employee ID.

### Module-specific scenarios

- **Administration:** own/other-user role reads; admin-only role/user listings; assign/update/revoke; missing user/role; duplicate role; self-escalation; last System Admin; audit atomicity; concurrent updates; DB authorization failure.
- **Recruitment:** public-vacancy policy; draft visibility; recruiter/HR/admin create/update/publish/close; candidate and application access; department/date/status filters; stable pagination; candidate contact/resume exposure; invalid IDs and forged role headers.
- **Leave/Attendance:** employee self-service, approved manager scope, reviewer identity, approval/rejection authorization, unauthorized cross-employee access, date/balance calculations, duplicate attendance day, check-in/out constraints, and no 503 after approved auth wiring.
- **Payroll:** calculate/read/finalize/pay-slip permissions; employee self-access only; cross-employee and cross-period denial; salary/payslip confidentiality; audit records; payroll arithmetic and database constraints.
- **Performance:** goal/evaluation/feedback permissions; verified actor IDs; employee self-access and explicit reviewer/admin scopes; submitted/draft transitions; cross-employee denial; history and date filters.
- **Dashboard/Reports:** fixture-based totals and grouped aggregates; filters and pagination; empty results; resource-scope-consistent counts; no sensitive fields; query failures; verify that totals do not include rows hidden from the requesting principal.

## Readiness decision

| Area | Assessment |
|---|---|
| Authentication base | **Suitable foundation, not a complete cross-module contract.** `dev` contains the shared session-backed Authentication work, but modules need principal adapters and aligned permission policies. |
| Administration BE-30 | **Compatible after Prisma contract reconciliation.** Authenticated ID and Role/UserRole concepts match; relation name, `assignedAt`, role-audit persistence, and migration history do not. |
| Administration BE-31 | **Partial.** Existing employee and recruitment metrics can run on the Auth schema; Leave needs its model. Auth schema now supports active/department/employment data that the current Admin endpoint does not yet report. |
| Administration BE-32 | **Partial.** Employee ID and recruitment reports can run; leave reports await the canonical Leave model. Payroll, Attendance, and Performance reports await both models and explicit access policy. |
| Recruitment | **Not integration-ready.** Hard-coded `req.user.roles` is incompatible with verified `req.auth`; public vacancy scope needs explicit confirmation. |
| Payroll | **Not integration-ready.** Missing principal wiring, missing policy-role map, and no server-side user-to-employee adapter. Keep unavailable. |
| Performance | **Not integration-ready.** Required `verified`, permissions, employee IDs, and scopes are not produced by shared auth. Keep unavailable. |
| Leave & Attendance | **Not integration-ready but safely fail-closed.** Routes return 503 until principal and manager-scope policies are supplied. |

**Approval gate:** No implementation, schema edits, migration edits, or branch operations should proceed from this assessment until the integration target, role/permission matrix, manager scope, and migration reconciliation are approved.
