# Local database scenario fixtures

The scenario seeder inserts synthetic data into the local `hrms_local` database only. Every repeatable fixture is identified by `[HRMS-TEST]` or a `seed.*@example.invalid` email. It does not delete existing rows.

From `backend`, run:

```sh
npm run db:seed:scenarios
```

The command is idempotent and refuses to run unless `DATABASE_URL` targets `localhost/hrms_local`. It also creates a small synthetic PDF in the configured employee-document directory so the document metadata has a matching file. Run the command again to refresh the fixtures.

## Demo accounts

| Email | Role(s) | Employee |
|---|---|---|
| `seed.admin@example.invalid` | System Admin | Avery Admin |
| `seed.hr@example.invalid` | HR Manager, HR Officer | Harper HR |
| `seed.manager@example.invalid` | Department Manager | Morgan Manager |
| `seed.recruiter@example.invalid` | Recruiter | Riley Recruiter |
| `seed.employee@example.invalid` | Employee | Casey Employee |
| `seed.inactive@example.invalid` | Employee | Jordan Inactive (inactive) |

Newly seeded accounts use the local-only password `LocalOnly-Demo-2026!`. These `.invalid` addresses cannot receive mail. Login requires the project's OTP delivery setup, so the accounts are primarily for local database/API testing. Do not copy this password or these records into a production database.

## Seeded scenario coverage

| Domain / tables | Synthetic inputs and states |
|---|---|
| Organization: `departments`, `job_positions`, `employees`, `employment_records` | People Operations and Engineering; four positions; six linked employee/user records including active and inactive profiles; employment records in `Active`, `Leave`, and `Terminated` states. |
| Access and audit: `roles`, `users`, `user_roles`, `role_change_audits`, `security_audits`, `employee_profile_audits` | All six built-in roles; admin, HR, manager, recruiter, and employee assignments; role assign/update/remove events; login-success/rejection and profile-update audit examples. |
| Employee records: `emergency_contacts`, `employee_documents` | Two synthetic emergency contacts and one downloadable PDF fixture (`hrms-test-document.pdf`). |
| Leave: `leave_types`, `leave_requests` | Annual, sick, personal, and inactive leave types; one each of `APPROVED` (two days), `PENDING` (two future days), and `REJECTED` (one day). |
| Attendance: `attendance` | `PRESENT` (8 hours), `LATE` (7.5 hours), and `ABSENT` (no check-in/out) for distinct dates. |
| Recruitment: `job_vacancies`, `candidates`, `job_applications`, `interviews`, `resume_screenings`, `screening_reviews` | Draft/open/closed vacancies; six applications covering `Submitted`, `Screening`, `Shortlisted`, `Interview`, `Rejected`, and `Selected`; completed and scheduled interviews; pending/completed/failed/manual-review screening; shortlisted/rejected/manual-review decisions. |
| Policies and chat: `policy_documents`, `chat_conversations`, `chat_messages`, `chat_message_policy_refs` | Draft/approved/archived policies; a user/AI conversation referencing the approved policy. |
| Authentication artifacts: `revoked_tokens`, `sessions`, `otp_challenges`, `password_reset_tokens` | One revoked-token hash and examples of expired/future sessions, expired/consumed OTP challenges, and expired/consumed reset tokens. These are synthetic hashes; no raw bearer token or OTP is seeded. |
| Performance: `performance_goals`, `performance_evaluations`, `performance_feedback` | Four goal states with 0/45/100/0 progress; draft and submitted evaluations; Strength, Improvement, and General feedback. |

The seeder creates 103 rows across the 32 modeled tables. Invalid values (for example, reversed leave dates, duplicate attendance, invalid ratings, or malformed IDs) are intentionally not inserted: they should be tested through API validation, not stored as rows that violate the database model.

## Verification SQL

Run these read-only queries in `psql` or a database client connected to `hrms_local`:

```sql
SELECT current_database();

SELECT name, is_active
FROM leave_types
WHERE name LIKE '[HRMS-TEST]%'
ORDER BY name;

SELECT status, COUNT(*) AS requests
FROM leave_requests
WHERE reason LIKE '[HRMS-TEST]%'
GROUP BY status
ORDER BY status;

SELECT status, COUNT(*) AS attendance_rows, SUM(hours_worked) AS hours
FROM attendance
WHERE notes LIKE '[HRMS-TEST]%'
GROUP BY status
ORDER BY status;

SELECT a.status, COUNT(*) AS applications
FROM job_applications a
JOIN candidates c ON c.candidate_id = a.candidate_id
WHERE c.full_name LIKE 'Test Candidate %'
GROUP BY a.status
ORDER BY a.status;

SELECT screening_status, COUNT(*) AS screenings
FROM resume_screenings
GROUP BY screening_status
ORDER BY screening_status;

SELECT status, COUNT(*) AS goals
FROM performance_goals
WHERE title LIKE '[HRMS-TEST]%'
GROUP BY status
ORDER BY status;

SELECT status, COUNT(*) AS evaluations
FROM performance_evaluations
WHERE period_label LIKE '[HRMS-TEST]%'
GROUP BY status
ORDER BY status;

SELECT type, COUNT(*) AS feedback_rows
FROM performance_feedback
WHERE comment LIKE '[HRMS-TEST]%'
GROUP BY type
ORDER BY type;

SELECT original_name, mime_type, size_bytes, storage_key
FROM employee_documents
WHERE original_name = 'hrms-test-document.pdf';
```

Expected checks include: `current_database()` returns `hrms_local`; the leave query returns one row per state; attendance returns three statuses with 8 and 7.5 hours for the completed shifts; application results cover all six states; the document row's `size_bytes` matches the file at `storage_key`.

## API limitations to account for

- Leave and attendance routes currently fail closed with `503 AUTHENTICATION_NOT_CONFIGURED`; database fixtures do not enable those APIs.
- Seeded OTP/reset/session records contain only synthetic hashes and are not usable credentials.
- Invalid-input scenarios must be sent to the relevant API when its authentication prerequisites are available; do not insert invalid database rows manually.
