ALTER TABLE "employees"
    ADD COLUMN "full_name" VARCHAR(150),
    ADD COLUMN "email" VARCHAR(150),
    ADD COLUMN "phone" VARCHAR(20),
    ADD COLUMN "user_id" INTEGER;

ALTER TABLE "users"
    ADD COLUMN "email" VARCHAR(150),
    ADD COLUMN "password_hash" TEXT,
    ADD COLUMN "login_failed_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "login_locked_until" TIMESTAMP(0);

CREATE UNIQUE INDEX "employees_email_key" ON "employees"("email");
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

ALTER TABLE "employees"
    ADD CONSTRAINT "employees_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "sessions" (
    "session_hash" CHAR(64) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("session_hash"),
    CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

CREATE TABLE "otp_challenges" (
    "challenge_hash" CHAR(64) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "email_otp_hash" CHAR(64) NOT NULL,
    "sms_otp_hash" CHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumed_at" TIMESTAMP(0),

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("challenge_hash"),
    CONSTRAINT "otp_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "otp_challenges_expires_at_idx" ON "otp_challenges"("expires_at");
CREATE INDEX "otp_challenges_user_id_idx" ON "otp_challenges"("user_id");
