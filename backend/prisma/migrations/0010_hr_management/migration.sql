CREATE TYPE "EmploymentStatus" AS ENUM ('Active', 'Leave', 'Terminated');

ALTER TABLE "departments" ADD COLUMN "name" VARCHAR(100);
UPDATE "departments" SET "name" = 'Department ' || "department_id"::TEXT WHERE "name" IS NULL;
ALTER TABLE "departments" ALTER COLUMN "name" SET NOT NULL;
CREATE UNIQUE INDEX "departments_name_lower_key" ON "departments"(LOWER("name"));

ALTER TABLE "job_positions"
    ADD COLUMN "department_id" INTEGER,
    ADD COLUMN "name" VARCHAR(100);

INSERT INTO "departments" ("name")
SELECT 'Legacy Positions'
WHERE EXISTS (SELECT 1 FROM "job_positions")
  AND NOT EXISTS (SELECT 1 FROM "departments");

UPDATE "job_positions" AS legacy_position
SET "department_id" = (
        SELECT department_id FROM departments ORDER BY department_id LIMIT 1
    ),
    "name" = 'Position ' || legacy_position.position_id::TEXT;

ALTER TABLE "job_positions"
    ALTER COLUMN "department_id" SET NOT NULL,
    ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "job_positions"
    ADD CONSTRAINT "job_positions_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("department_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_positions"
    ADD CONSTRAINT "job_positions_position_id_department_id_key"
    UNIQUE ("position_id", "department_id");
ALTER TABLE "job_positions"
    ADD CONSTRAINT "job_positions_department_id_name_key"
    UNIQUE ("department_id", "name");
CREATE UNIQUE INDEX "job_positions_department_name_lower_key"
    ON "job_positions"("department_id", LOWER("name"));

ALTER TABLE "employees"
    ADD COLUMN "department_id" INTEGER,
    ADD COLUMN "position_id" INTEGER,
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE "employees"
    ADD CONSTRAINT "employees_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("department_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employees"
    ADD CONSTRAINT "employees_position_department_fkey"
    FOREIGN KEY ("position_id", "department_id") REFERENCES "job_positions"("position_id", "department_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "security_audits"
    ADD COLUMN "entity_type" VARCHAR(80),
    ADD COLUMN "entity_id" INTEGER,
    ADD COLUMN "details" JSONB;

CREATE TABLE "employment_records" (
    "employment_record_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,
    "department_name" VARCHAR(100) NOT NULL,
    "position_id" INTEGER,
    "position_name" VARCHAR(100),
    "employment_status" "EmploymentStatus" NOT NULL DEFAULT 'Active',
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "created_by_user_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employment_records_pkey" PRIMARY KEY ("employment_record_id"),
    CONSTRAINT "employment_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employment_records_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("department_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employment_records_position_department_fkey" FOREIGN KEY ("position_id", "department_id") REFERENCES "job_positions"("position_id", "department_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employment_records_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employment_records_date_order_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date")
);
CREATE INDEX "employment_records_employee_id_start_date_end_date_idx"
    ON "employment_records"("employee_id", "start_date", "end_date");

CREATE TABLE "emergency_contacts" (
    "contact_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "relationship" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "email" VARCHAR(150),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "emergency_contacts_pkey" PRIMARY KEY ("contact_id"),
    CONSTRAINT "emergency_contacts_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "emergency_contacts_employee_id_idx" ON "emergency_contacts"("employee_id");

CREATE TABLE "employee_documents" (
    "document_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "uploaded_by_user_id" INTEGER NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_documents_pkey" PRIMARY KEY ("document_id"),
    CONSTRAINT "employee_documents_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employee_documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "employee_documents_size_check" CHECK ("size_bytes" > 0 AND "size_bytes" <= 10485760)
);
CREATE UNIQUE INDEX "employee_documents_storage_key_key" ON "employee_documents"("storage_key");
CREATE INDEX "employee_documents_employee_id_created_at_idx"
    ON "employee_documents"("employee_id", "created_at");
