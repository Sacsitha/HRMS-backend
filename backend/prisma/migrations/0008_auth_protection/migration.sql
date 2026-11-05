-- Persist password-failure state so lockouts are shared across API instances and restarts.
ALTER TABLE "users"
    ADD COLUMN "login_failed_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "login_locked_until" TIMESTAMP(0);
