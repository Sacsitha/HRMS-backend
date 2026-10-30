# HRMS-backend
Backend API for an AI-powered Human Resource Management System, built with Node.js using an MVC architecture, secure authentication, and REST APIs.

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

## Role management

Role-changing endpoints require `req.user` to be set by the application's authentication middleware. The role middleware accepts a `role` claim or many-to-many `roles`/`userRoles` values containing the seeded `System Admin` role (also recognized as `SYSTEM_ADMIN`). The authenticated user ID must be available as `userId`, `id`, or a numeric `sub` claim so changes can be audited. This repository does not include JWT authentication middleware; connect the team's existing middleware before using these endpoints.

The role management migration adds the `user_roles` table and role change audit table. Review the target database for an existing `user_roles` table before applying migrations, because the initial checked-in migration does not create it.
