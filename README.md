# HRMS-backend
Backend API for an AI-powered Human Resource Management System, built with Node.js using an MVC architecture, secure authentication, and REST APIs.

## PostgreSQL and Prisma

Set `DATABASE_URL` in `backend/.env` to your PostgreSQL connection string. A template is available in `backend/.env.example`:

```env
DATABASE_URL="postgresql://postgres:your_password@localhost:5432/hrms_db?schema=public"
```

Set `CORS_ORIGIN` in `backend/.env` to the exact origin of the trusted browser client (for example, `http://localhost:3000`) so cross-origin requests can include the session cookie.
Set `JWT_SECRET` to a private random value of at least 32 bytes. Keep it secret and do not commit the real value.

Create the `hrms_db` database, then run these commands from `backend`:

```sh
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

The Prisma schema is in `backend/prisma/schema.prisma`; the shared Prisma client is exported from `backend/src/config/prisma.js`. Start the API with `npm run dev` or `npm start`.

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

Apply the secure session, OTP challenge, and authentication protection migrations from `backend` with `npm run db:deploy`. Configure an SMTP sender (`SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM`, plus optional `SMTP_USER`/`SMTP_PASSWORD` and `SMTP_SECURE`) and Twilio SMS credentials (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER`) in `backend/.env`. Employee phone numbers must use E.164 format, such as `+15550100100`.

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

The API sends separate six-digit, five-minute verification codes to the account email and employee mobile number, then returns a `challengeId`. Both codes are required to complete sign-in. Login and OTP verification are each limited to 10 requests per IP address in 15 minutes; login also permits three code requests per account in that period. Five failed password attempts lock the account for 15 minutes. The lock expires automatically, and successful password verification clears the failure count. Credential and account-state failures return the same generic response. Challenges store only keyed hashes of the codes, allow at most five incorrect attempts, and can be consumed only once. If either delivery channel is unavailable, the challenge is invalidated and no login session is issued. IP rate-limit counters are in process memory, so multi-instance deployments should use a shared rate-limit store.

Complete sign-in with both pieces of the verification step:

```http
POST /api/auth/verify-otp
Content-Type: application/json
```

```json
{
  "challengeId": "<challengeId returned by login>",
  "emailOtp": "123456",
  "smsOtp": "654321"
}
```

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
