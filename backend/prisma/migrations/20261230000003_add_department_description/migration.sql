ALTER TABLE "departments"
ADD COLUMN IF NOT EXISTS "description" VARCHAR(240);

ALTER TABLE "departments"
ALTER COLUMN "description" TYPE VARCHAR(240);
