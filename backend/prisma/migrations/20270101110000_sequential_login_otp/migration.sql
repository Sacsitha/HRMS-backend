ALTER TABLE "otp_challenges"
    ALTER COLUMN "email_otp_hash" DROP NOT NULL,
    ALTER COLUMN "sms_otp_hash" DROP NOT NULL;
