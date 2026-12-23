CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "leave_types" (
    "leave_type_id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "max_days" INTEGER NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("leave_type_id"),
    CONSTRAINT "leave_types_max_days_check" CHECK ("max_days" > 0)
);

CREATE UNIQUE INDEX "leave_types_name_key" ON "leave_types"("name");

CREATE TABLE "leave_requests" (
    "id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "leave_type_id" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "total_days" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leave_requests_date_range_check" CHECK ("end_date" >= "start_date"),
    CONSTRAINT "leave_requests_total_days_check" CHECK ("total_days" > 0)
);

CREATE INDEX "leave_requests_employee_id_status_idx"
    ON "leave_requests"("employee_id", "status");

CREATE TABLE "attendance" (
    "id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "check_in" TIMESTAMP(0),
    "check_out" TIMESTAMP(0),
    "hours_worked" DOUBLE PRECISION,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PRESENT',
    "notes" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "attendance_hours_worked_check" CHECK ("hours_worked" IS NULL OR "hours_worked" >= 0),
    CONSTRAINT "attendance_time_range_check" CHECK (
        "check_in" IS NULL OR "check_out" IS NULL OR "check_out" >= "check_in"
    )
);

CREATE UNIQUE INDEX "attendance_employee_id_date_key"
    ON "attendance"("employee_id", "date");

ALTER TABLE "leave_requests"
    ADD CONSTRAINT "leave_requests_employee_id_fkey"
    FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests"
    ADD CONSTRAINT "leave_requests_leave_type_id_fkey"
    FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("leave_type_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_requests"
    ADD CONSTRAINT "leave_requests_reviewed_by_fkey"
    FOREIGN KEY ("reviewed_by") REFERENCES "employees"("employee_id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "attendance"
    ADD CONSTRAINT "attendance_employee_id_fkey"
    FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
