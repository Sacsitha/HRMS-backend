ALTER TABLE "interviews"
ADD COLUMN "interview_type" VARCHAR(50),
ADD COLUMN "duration_minutes" INTEGER NOT NULL DEFAULT 60;
