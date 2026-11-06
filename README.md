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

```sh
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

The public health check is `GET /health` (and `GET /` for compatibility); it returns `200` with `{"message":"HRMS API is running"}`. `GET /api/auth-check` is a protected example route: it requires an `Authorization: Bearer <JWT>` header containing an HS256 token signed with `JWT_SECRET`, with a non-empty `sub` and an `exp` claim. No login or token-issuance endpoint is included. Missing or invalid tokens return `401`; unknown paths return `404`; malformed JSON returns `400`.

## Database schema, migrations, and seed

The PostgreSQL schema is in `backend/prisma/schema.prisma`. Checked-in migrations are versioned and additive; `npm run db:deploy` applies them to an empty or already-migrated database. The migrations create foreign keys with explicit delete behavior and indexes for relation lookups. Role names are unique.

`npm run db:seed` inserts or updates the representative HR role records and is safe to run more than once.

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

The `departments`, `job_positions`, `employees`, `users`, and `roles` tables include minimal fields where their full definitions were not part of the supplied SQL; expand those models before relying on additional business attributes.
