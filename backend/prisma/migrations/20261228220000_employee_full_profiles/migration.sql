ALTER TABLE "departments"
    ADD COLUMN "description" TEXT;

ALTER TABLE "job_positions"
    ADD COLUMN "description" TEXT;

ALTER TABLE "employees"
    ADD COLUMN "date_of_birth" DATE,
    ADD COLUMN "gender" VARCHAR(50),
    ADD COLUMN "national_id" VARCHAR(12),
    ADD COLUMN "nationality" VARCHAR(100),
    ADD COLUMN "marital_status" VARCHAR(40),
    ADD COLUMN "personal_email" VARCHAR(150),
    ADD COLUMN "residential_address" TEXT,
    ADD COLUMN "city" VARCHAR(100),
    ADD COLUMN "country" VARCHAR(100),
    ADD COLUMN "postal_code" VARCHAR(16),
    ADD COLUMN "alternative_phone" VARCHAR(30);

CREATE UNIQUE INDEX "employees_national_id_key"
    ON "employees"("national_id");

ALTER TABLE "employment_records"
    ADD COLUMN "employment_type" VARCHAR(50),
    ADD COLUMN "manager_name" VARCHAR(150),
    ADD COLUMN "work_location" VARCHAR(150),
    ADD COLUMN "company_name" VARCHAR(150);

ALTER TABLE "emergency_contacts"
    ADD COLUMN "address" TEXT,
    ADD COLUMN "city" VARCHAR(100),
    ADD COLUMN "alternative_phone" VARCHAR(30);
