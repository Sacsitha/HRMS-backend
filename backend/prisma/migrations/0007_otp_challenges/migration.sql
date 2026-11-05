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
