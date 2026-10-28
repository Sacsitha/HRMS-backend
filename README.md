# HRMS-backend
Backend API for an AI-powered Human Resource Management System, built with Node.js using an MVC architecture, secure authentication, and REST APIs.

## PostgreSQL and Prisma

Set `DATABASE_URL` in `backend/.env` to your PostgreSQL connection string. A template is available in `backend/.env.example`:

```env
DATABASE_URL="postgresql://postgres:your_password@localhost:5432/hrms_db?schema=public"
```

Set `JWT_SECRET` in `backend/.env` to a private random value of at least 32 bytes. Do not commit the real secret.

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

Log in with the employee account to obtain a one-hour signed bearer token:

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

Use the returned token to retrieve the signed-in employee's own profile:

```http
GET /api/employees/me
Authorization: Bearer <token>
```

The profile query is scoped to the user ID in the verified token, not an employee ID supplied by the caller. Missing or invalid tokens return `401`; an authenticated account without an employee profile returns `404`. The response contains employee name, email, phone, and employee ID only.

### Updating an employee profile

Update the authenticated employee's own profile with:

```http
PATCH /api/employees/me
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "fullName": "Alex Updated",
  "phone": "+1 555 0101"
}
```

Only `fullName` and `phone` are editable. `fullName` must be a non-empty string of up to 150 characters; `phone` may be a string of up to 20 characters or `null` to clear it. Unknown or protected fields (including email, user ID, and password) are rejected with `400`. Updates are restricted to the user in the bearer token; successful changes and their before/after values are recorded transactionally in `employee_profile_audits`. Requests that make no actual changes return `200` without adding an audit record. Apply the profile audit migration with `npm run db:deploy` from `backend`.

The schema includes the supplied recruitment, screening, policy, and chat tables. `departments`, `job_positions`, `employees`, `users`, and `roles` were initially minimal referenced models. Employee name, email, phone, and linked account fields were added for registration; name/email and user credentials remain nullable in the schema to preserve any pre-existing minimal rows, while the registration API requires and supplies them.
