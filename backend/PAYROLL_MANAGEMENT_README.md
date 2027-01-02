# Payroll Management

## Data model and migration

Apply the `20261230000001_payroll_management` and `20261230000002_my_payslip_breakdown` migrations before using the payroll APIs. `PayrollRecord` stores a payroll month, employee, fixed-precision basic/allowances/deductions/net pay, status, last validation flags/time, and a sample-data marker. The payslip migration adds nullable transport allowance, bonus, gross earnings, EPF, tax, and other-deduction amounts. Existing aggregate `allowances`, `deductions`, and `netPay` remain the values used by Payroll Management. Existing rows are not backfilled with inferred component amounts; My Payslip displays `—` for any missing stored breakdown. There is intentionally no unique employee/month constraint so duplicate rows can be detected and flagged. `PayrollDecisionAudit` stores the acting employee, action, reason/note, and server timestamp.

Payroll amounts are pre-calculated aggregate inputs. This module does not calculate tax, EPF, ETF, or any statutory deductions.

## Permissions

Permissions are enforced by the existing database-backed `authorizePermission` middleware:

| Capability | Roles |
|---|---|
| `payroll:view` | HR Manager, HR Officer |
| `payroll:validate` | HR Manager, HR Officer |
| `payroll:approve` | HR Manager |
| `payroll:reject` | HR Manager |
| `payroll:self:read` | Employee, HR Manager, HR Officer |

System Admin, Department Manager, and Recruiter have no payroll permission. Employee has only self-read permission, not Payroll Management access. Approve and reject also resolve the actor employee from the authenticated user and deny decisions on the actor's own record. A missing actor employee association prevents decisions.

The self-service endpoints use `req.auth.userId` to resolve the employee on the server and never accept an employee ID:

- `GET /api/v1/payroll/me?month=YYYY-MM` returns only that employee's Approved payslips. Omitting `month` selects the latest available approved month.
- `GET /api/v1/payroll/me/pdf?month=YYYY-MM` independently resolves the same session employee and generates a PDF only when that employee has an Approved record for the requested month.

The PDF is generated server-side with PDFKit. Its request does not accept a payroll-record ID or employee ID.

## Validation and decisions

`POST /api/v1/payroll/validate` receives `{ "month": "YYYY-MM" }`, runs on the server, persists reasons, validation time, and the threshold used for pending rows, and never changes status. It flags negative money fields, net-pay arithmetic mismatches, duplicate employee/month rows among Pending and Approved records (Rejected rows are ignored), and net-pay movement greater than `PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT` versus the prior month's latest non-rejected record. An Approved prior-month record is preferred over a Pending one. The configured threshold defaults to `20` percent and can be overridden with the environment variable; configure a non-negative value with no more than four decimal places. If it changes after validation, records require revalidation before a decision.

Actions are available only for validated Pending rows:

- `POST /api/v1/payroll/:id/approve` requires a confirmation and non-empty note if validation flags exist.
- `POST /api/v1/payroll/:id/reject` requires a non-empty reason.

The status transition and audit row are committed in the same serializable transaction. Approved records have no edit endpoint and cannot transition again. Validation updates flags only on Pending rows.

`GET /api/v1/payroll?month=YYYY-MM` returns rows, available months, totals, unique employee count, and flagged count; all summary calculations are server-side.

## Fictional demo data

The optional demo seed creates ten fictional payroll rows for September and October 2026. Breakdown component values are stored alongside totals so transport allowance plus bonus equals allowances, earnings and deductions reconcile, and net pay matches Payroll Management except for one intentionally incorrect October net pay. A separate correctly calculated record demonstrates the greater-than-20% month-over-month validation flag.

The seed also creates the Employee-only login `sample-payroll-beta@example.invalid` and a distinct, correctly reconciled Approved September fixture (Rs. 25,000 gross, Rs. 2,000 deductions, Rs. 23,000 net). Its audit entry identifies a separate fictional Sample Payroll Approver. The other sample payroll rows remain Pending, including Beta's intentionally incorrect October row. The sample account is not part of the production seed, gets no management permission, and uses the normal password and two-channel OTP login flow.

After applying migrations to a local development database, set the password and a phone number that can receive OTP texts. The password is stored as a salted scrypt hash. The phone must use E.164 format and be reachable by the configured Twilio account:

```powershell
$env:NODE_ENV = "development"
$env:PAYROLL_SAMPLE_SEED_CONFIRM = "YES"
$securePassword = Read-Host "Set a local sample password" -AsSecureString
$env:PAYROLL_SAMPLE_EMPLOYEE_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
$env:PAYROLL_SAMPLE_EMPLOYEE_PHONE = Read-Host "Enter a reachable E.164 phone number"
try {
  npm run db:seed:payroll-demo
} finally {
  Remove-Item Env:PAYROLL_SAMPLE_EMPLOYEE_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable securePassword -ErrorAction SilentlyContinue
}
```

For local email OTP, point `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM` at a local mail catcher such as Mailpit (for example `127.0.0.1`, `1025`, `false`, and `hrms@localhost`; inbox UI `http://localhost:8025`). The SMS OTP is sent through the configured Twilio account to the seeded phone. Both codes are required; the app does not print OTPs to the terminal or bypass OTP when delivery is unavailable. The payroll page labels demo rows as **Sample data**.

The seed requires `NODE_ENV=development`, a loopback `DATABASE_URL`, and the explicit `PAYROLL_SAMPLE_SEED_CONFIRM=YES` opt-in. Do not run it against production or commit the password or phone number.

## Tests

Run `npm test` from `backend`. Payroll rule tests cover arithmetic, negative values, the configurable threshold, and duplicate handling; payroll security tests cover role grants, database role enforcement, self-decision denial, flagged approval requirements, and rejection reasons.
