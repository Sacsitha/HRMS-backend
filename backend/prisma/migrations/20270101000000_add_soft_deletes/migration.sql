ALTER TABLE "employees"
    ADD COLUMN "deleted_at" TIMESTAMP(0);

ALTER TABLE "departments"
    ADD COLUMN "deleted_at" TIMESTAMP(0);

ALTER TABLE "job_positions"
    ADD COLUMN "deleted_at" TIMESTAMP(0);
