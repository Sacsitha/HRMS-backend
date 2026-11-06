# Payroll Management

## Status

Payroll code has been hardened, but the module is **not ready for production or integration testing**. Shared verified authentication and the company's approved payroll policy are not available. Production payroll routes are deliberately fail-closed, and salary writes are disabled because the current database has no durable salary-change audit mechanism.

No shared authentication code, `User`/`Employee`/`Role` models, Prisma schema, or database migrations were changed.

## Scope and architecture

The module is implemented in:

```text
src/
  config/
    payrollPolicy.js
    prisma.js
  controllers/
    salary.controller.js
    payroll.controller.js
    payslip.controller.js
  middleware/
    payrollAuthorization.js
  routes/
    salary.routes.js
    payroll.routes.js
    payslip.routes.js
  utils/
    payrollCalculator.js
    payslipPdf.js
tests/
  payroll.test.js
  payroll.database.test.js
```

Express routes call Payroll-specific authorization middleware before controllers. Controllers use the existing Prisma client, `AppError`, and error handler. Payroll creation and state changes use Prisma interactive transactions with serializable isolation; the schema's unique constraints remain the final concurrency guard. Payslip PDFs are generated on demand.

## Authentication and permissions

There is no verified shared authentication middleware currently wired into the application. This module does **not** create an identity, accept identity headers, or trust client-supplied actor IDs.

The future shared Authentication middleware must set a server-side principal before the Payroll routes:

```js
req.user = {
  employeeId: 123,            // positive integer from verified identity
  roles: ["HR Manager"],      // array of exact role-name strings
};
```

The module requires this shape. Missing/malformed identity receives `401`; an authenticated identity without an enabled Payroll permission receives `403`. The production permission map is intentionally empty, so **all Payroll routes currently reject access**, including System Admin and HR Manager. Tests inject mocked identities only inside the isolated test process.

Proposed role policy (not yet confirmed or enabled):

| Role | Proposed scope | Current access |
|---|---|---|
| System Admin | Authorized administrative operations | Denied pending auth and policy approval |
| HR Manager | Salary/payroll management and payslip generation | Denied pending auth and policy approval |
| HR Officer | Only if separately authorized by company policy | Denied |
| Employee | Own finalized payslips and specifically permitted salary information only | Denied pending approved role mapping |
| Department Manager | No payroll access unless separately approved | Denied |
| Unauthenticated | No access | `401` |

Employee payslip queries additionally constrain results to `req.user.employeeId` and paid payrolls; cross-employee list filters and record IDs return not found. This resource-level control is not a substitute for the missing shared authentication/role integration.

## API endpoints

All endpoints are mounted under `/api/v1`. The response envelope for successful JSON operations is `{ "success": true, "message": "...", "data": ... }`; errors use the existing `{ "success": false, "message": "...", "error": { "code": "..." } }` envelope.

| Method and path | Purpose | Current behavior / notable responses |
|---|---|---|
| `POST /salaries` | Add an effective-dated salary record | Fails closed with `503 SALARY_AUDIT_UNAVAILABLE` until durable salary audit logging exists |
| `GET /salaries?page=&limit=&employeeId=` | List salary history | Authentication/permission required; page size 1–100 |
| `GET /salaries/:id` | Read a salary record | Authentication/permission required |
| `PATCH /salaries/:id` | Correct an unused salary record | Fails with `503 SALARY_AUDIT_UNAVAILABLE`; no unaudited overwrite is allowed |
| `DELETE /salaries/:id` | Delete a salary record | Disallowed; returns `409 SALARY_HISTORY_IMMUTABLE` for existing records |
| `POST /payrolls` | Calculate a pending payroll | Requires valid approved policy and existing effective-dated salary data; persists payroll and audit event atomically |
| `GET /payrolls?page=&limit=&employeeId=&payMonth=&payYear=&status=` | List payrolls | Authentication/permission required |
| `GET /payrolls/history?employeeId=&page=&limit=` | Read one employee's payroll history | Authentication/permission required |
| `GET /payrolls/:id` | Read a payroll | Authentication/permission required |
| `PATCH /payrolls/:id/status` | Mark `Pending` payroll `Paid` | Only the one-way `Pending` → `Paid` transition is allowed; requires policy/version metadata match and audit logging |
| `GET /payrolls/:id/audit-logs?page=&limit=` | Read payroll audit history | Authentication/permission required |
| `POST /payslips` | Generate a payslip for `{ "payrollId": 123 }` | Only a paid payroll calculated under the currently approved policy is eligible; duplicates return `409` |
| `GET /payslips?page=&limit=&employeeId=` | List payslips | Employees, if later authorized, are restricted to their own paid payslips |
| `GET /payslips/:id` | Read a payslip | Employee self-service is scoped to the authenticated employee and paid payrolls |
| `GET /payslips/:id/download` | Download a PDF | Only paid payrolls; generated filename is sanitized |

Requests do not accept `performedBy`; payroll audit actors are taken exclusively from the verified `req.user.employeeId`. Passing that field or any unknown field is rejected.

Examples (once verified auth and approved permissions are integrated):

```http
POST /api/v1/payrolls
Content-Type: application/json

{
  "employeeId": 123,
  "payMonth": 6,
  "payYear": 2025,
  "bonus": "100.00",
  "otherDeductions": "25.50"
}
```

```json
{
  "success": true,
  "message": "Payroll calculated successfully",
  "data": {
    "payrollId": 456,
    "employeeId": 123,
    "status": "Pending"
  }
}
```

Payroll creation remains blocked until an approved policy is configured. A payslip request has the shape:

```json
{ "payrollId": 456 }
```

## Calculations and policy

Money is parsed into integer minor units, checked against the existing `DECIMAL(12,2)` range, and rounded using half-up rules. Rates are expressed as integer basis points. The engine requires an explicitly supplied approved policy; the production controller obtains it only from server configuration, never the request body.

To configure `PAYROLL_POLICY_JSON`, the organization must first document and approve all rates, bases, proration choices, and effective dates. Example shape only—**not approved values**:

```json
{
  "policyId": "approved-policy-id",
  "version": "immutable-version",
  "status": "approved",
  "approvedBy": "HR/Legal approval reference",
  "approvedAt": "2025-01-01T00:00:00.000Z",
  "proration": {
    "basis": "calendarDays",
    "workingWeekdays": [1, 2, 3, 4, 5],
    "holidays": []
  },
  "contributions": [
    {
      "name": "epf",
      "rateBasisPoints": 0,
      "basis": "basicSalary",
      "treatment": "deduction"
    },
    {
      "name": "tax",
      "rateBasisPoints": 0,
      "basis": "grossSalary",
      "treatment": "deduction"
    }
  ]
}
```

The zero rates above are placeholders for documenting configuration shape only; this sample must not be deployed as a payroll policy. EPF and tax must be explicitly configured as employee deductions. ETF is supported by the calculation engine, but any non-zero ETF/employer contribution currently blocks persistence because the existing Payroll schema has no ETF/employer-contribution fields. A new immutable policy version is required whenever policy parameters change; finalization verifies that a pending payroll's recorded policy ID/version matches the currently approved configuration.

The legacy calculation helper retains **unverified** behavior for compatibility/testing only: EPF at 8% of basic salary and a 2% flat tax on gross salary. These values and bases are **not approved**. The 2% flat tax is not represented as a valid Sri Lankan statutory income-tax calculation. No statutory rates, thresholds, or brackets are supplied or inferred. The production controller does not use this legacy helper; absent approved server configuration, calculation returns `503 PAYROLL_POLICY_REQUIRED`. The currently configurable engine supports flat basis-point contributions only; progressive tax bands, exemptions, thresholds, and itemized allowance/deduction rules require approved requirements and further implementation before production use.

Effective-dated proration supports:

- `calendarDays`: all calendar dates in the month are payable days.
- `workingDays`: policy must explicitly supply UTC weekday numbers (`0` Sunday through `6` Saturday) and holidays for the period.

The engine applies each salary record from its effective date through the day before the next record, prorates basic salary, allowances, and salary deductions by the configured period basis, sums exact segment fractions, then rounds each monthly total once. The company has not approved calendar-day versus working-day proration or working-day/holiday definitions.

## Database models and integrity

Existing models are `SalaryDetail`, `Payroll`, `Payslip`, and `PayrollAuditLog`. Existing database protections include:

- Unique `(employeeId, payMonth, payYear)` on payrolls.
- Unique `payrollId` and unique `payslipNumber` on payslips.
- Restricting foreign keys from salary, payroll, and payslip records to employees, and from payslips/audit logs to payrolls.

There is no persisted relationship from a payroll to the exact `SalaryDetail` rows used to calculate it, and no unique constraint on `(employeeId, effectiveDate)`. The calculation audit note stores the policy ID/version and salary segments, but it does not create salary audit history. Payroll creation and status updates rely on serializable transactions, conditional status updates, and existing unique constraints; actual PostgreSQL concurrency behavior is covered by the opt-in database test.

### Salary audit blocker and proposed schema

Inspection found only `PayrollAuditLog`, which requires a payroll ID and records payroll creation/status changes. No generic/shared durable audit service or salary audit model exists. It cannot safely audit salary record creation or corrections.

Until separately approved and implemented, salary create/update APIs fail closed and salary deletion is rejected. This preserves current records and avoids fake audit records, client-supplied actors, or overwriting historical compensation. Proposed schema for a future approval:

```prisma
model SalaryDetailAuditLog {
  auditId        Int      @id @default(autoincrement()) @map("salary_audit_id")
  salaryId       Int      @map("salary_id")
  employeeId     Int      @map("employee_id")
  action         String   @db.VarChar(20)
  previousValues Json?    @map("previous_values") @db.JsonB
  newValues      Json?    @map("new_values") @db.JsonB
  performedBy    Int      @map("performed_by")
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  salary         SalaryDetail @relation(fields: [salaryId], references: [salaryId], onDelete: Restrict)

  @@index([salaryId, createdAt])
  @@index([employeeId, createdAt])
  @@map("salary_detail_audit_logs")
}
```

`SalaryDetail` would gain the reverse `auditLogs SalaryDetailAuditLog[]` relation. The migration would create this table, foreign key, and indexes only; it would not change shared authentication, `User`, `Employee`, or `Role` structures. Keeping `performedBy` as a scalar avoids a shared Employee-model change, but means the database cannot enforce that actor's employee record exists; trusted attribution still depends on verified shared-auth middleware. An audit row would be written in the same transaction as each permitted change. No such schema or migration has been applied.

## Setup and tests

From `backend`:

```powershell
npm ci
npm run db:generate
npm test
```

`npm test` runs deterministic unit tests and HTTP-level API/security tests using Prisma mocks. Mocked identities exist only in tests. No production or development database is contacted by this command.

The latest safe test run completed with **22 passing tests and 1 skipped database test**. `npx prisma validate` also passed. The PostgreSQL test was not run because no `TEST_DATABASE_URL` was configured.

An opt-in PostgreSQL test checks real unique constraints and concurrent conditional updates. It runs only when both `RUN_PAYROLL_DB_TESTS=1` and `TEST_DATABASE_URL` target a local database named exactly `hrms_payroll_test`. Example:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://test_user:test_password@127.0.0.1:5432/hrms_payroll_test?schema=public'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npx prisma migrate deploy
$env:RUN_PAYROLL_DB_TESTS = '1'
npm test
```

Use a disposable local PostgreSQL database only. Do not set these variables to production or shared development databases. The test creates temporary employee, salary, payroll, audit, and payslip rows and removes them afterward. The database test was skipped in this run because `TEST_DATABASE_URL` was not configured; no PostgreSQL connection or migration was attempted.

## Dependency advisory investigation

### `deepmerge-ts` / Prisma

`npm audit` reports **GHSA-ggr8-5vv4-36mx** against `deepmerge-ts@7.1.5`, which is pinned exactly by `@prisma/config@6.19.3`, a dependency of the Prisma CLI. The advisory affects versions below 8.0.0. The vulnerable condition is specific: two JavaScript object graphs passed to `deepmerge()` or `deepmergeInto()` must both contain self-references at the same property path; recursive merging then overflows the Node.js stack. Ordinary JSON request data cannot encode object references or cycles.

The Payroll/HRMS request path does not import `@prisma/config` or `deepmerge-ts`; application code imports only the generated `@prisma/client`. No `prisma.config.*` file or direct `deepmerge-ts` call exists in the source tree. Thus, the advisory is **not currently reachable through an HRMS HTTP request**, and no client-controlled cyclic object is passed to the vulnerable API. The residual exposure is the Prisma CLI/developer or build toolchain if it processes a malicious configuration object; Prisma config files are executable trusted code and should not be run from untrusted sources.

**No compatible Prisma 6 fix was found.** Registry checks show Prisma, `@prisma/client`, and `@prisma/config` 6.x stop at 6.19.3; that config package pins 7.1.5 exactly. Prisma 7.10.1 uses `@prisma/config` with `deepmerge-ts` 8.0.2. An override to version 8 would contradict the exact Prisma 6 dependency and has not been validated; no override was applied. `npm audit` therefore still reports the advisory. The request-parser transitive dependencies were safely updated within their existing ranges to `body-parser@2.4.0` and `qs@6.17.1`.

Prisma 7 is a major upgrade and requires separate approval. The official [Prisma 7 upgrade guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) documents breaking changes that affect this CommonJS HRMS backend:

1. Prisma 7 ships as ESM; the current package and backend use CommonJS. Module interoperability or a broader module-format conversion must be designed and tested.
2. The generator changes to `prisma-client` with a required custom output path; generated-client imports and generation scripts must be updated.
3. Every PostgreSQL `PrismaClient` requires a driver adapter (for example `@prisma/adapter-pg` and `pg`), and driver pool defaults/timeouts differ from Prisma 6.
4. CLI datasource URLs move from the Prisma schema to a root `prisma.config.ts`; environment loading, migration commands, and seed configuration must be updated.
5. The shared Prisma client, seed script, optional database tests, all controllers/services using that singleton, deployment build, and all HRMS module tests must be validated together.

The [Prisma 7.10.1 release notes](https://github.com/prisma/orm/releases/tag/7.10.1) state that dependency advisories were updated. No Prisma major upgrade, schema change, migration, or shared-client modification was made. Approval is required before that migration is attempted.

The current full `npm audit` reports five advisory instances: three high entries for the Prisma/deepmerge dependency chain and two moderate entries in the `nodemon`/`minimatch` development-tool chain. The latter is not part of the Payroll runtime path and was left unchanged to avoid unrelated development-tool changes. Review all advisories as part of the planned dependency-upgrade work.

## Known limitations and integration blockers

1. **Authentication/authorization:** shared verified middleware is absent. The contract is `req.user.employeeId` plus `req.user.roles: string[]`; role mappings are intentionally empty. Proposed access must be confirmed before enabling any production permission.
2. **Payroll policy:** EPF, ETF, tax rates/bases, allowance/deduction treatment, and proration basis/calendar have not been approved. Do not configure production `PAYROLL_POLICY_JSON` until HR/Legal approval is recorded.
3. **Salary audit/history:** no durable salary audit model exists; all salary writes are disabled. The proposed schema/migration above requires separate approval. There is also no salary-to-payroll row relation or database uniqueness constraint for effective dates.
4. **ETF persistence:** the calculation engine supports ETF, but the current schema cannot persist a non-zero ETF/employer-contribution breakdown; those calculations are blocked from payroll persistence.
5. **Historical calculation provenance:** the existing payroll audit note records policy ID/version, a SHA-256 fingerprint of the complete policy configuration, and salary segments, but the schema has no dedicated immutable policy snapshot or salary-record foreign keys. Policy versions must be immutable and retained outside this module.
6. **Proration configuration:** working-day weekday/holiday rules and negative-net-pay handling require company policy confirmation.
7. **Database-backed tests:** the isolated test is present but was not run; a local PostgreSQL database with the existing migrations is required.
8. **Dependency advisories:** the Prisma 6 CLI's exact `deepmerge-ts@7.1.5` dependency remains affected by GHSA-ggr8-5vv4-36mx; there is no verified non-breaking Prisma 6 fix. Two moderate advisories remain in the `nodemon`/`minimatch` development chain. The request-parser advisories were addressed by lockfile updates. See the advisory analysis above.

## Readiness

**BE-01 salary management: blocked** on verified auth, approved role policy, and durable salary audit/schema approval. Salary reads are also closed until auth integration.

**BE-02 payroll calculation: blocked** until auth and an approved payroll policy/proration configuration are integrated. The calculator and persistence path are implemented; production creation remains disabled without policy.

**BE-03 payslips: blocked** until auth/role mapping, approved payroll calculations, and ETF/schema policy gaps are resolved.

**BE-04 payroll history/status/audit: partially implemented** with transactional audit and concurrency protections; production access and finalization remain blocked until auth and policy approvals.

The module is not industry-deployment ready.
