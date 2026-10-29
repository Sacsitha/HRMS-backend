# HRMS-backend
Backend API for an AI-powered Human Resource Management System, built with Node.js, Express, and Prisma.

## Backend structure

The backend uses a small, API-focused structure:

```text
backend/
  server.js                 # Starts the HTTP server and connects to the database
  prisma/
    schema.prisma           # Database models and relations
    migrations/
    seed.js
  src/
    app.js                  # Express middleware and route registration
    config/
      prisma.js             # Shared Prisma client
    controllers/            # Request handlers
      health.controller.js
    routes/                 # HTTP route definitions
      health.routes.js
```

Keep HTTP routing in `src/routes`, request handling in `src/controllers`, shared setup in `src/config`, and database models in `prisma/schema.prisma`. Add these folders as features need them rather than creating empty layers.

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
