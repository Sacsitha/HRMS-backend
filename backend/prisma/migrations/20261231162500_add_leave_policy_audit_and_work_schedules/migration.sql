-- Add leave policy carry-forward, audit history, and work schedule storage.
CREATE TYPE "LeaveTypeAuditAction" AS ENUM ('CREATE', 'UPDATE', 'DEACTIVATE');

ALTER TYPE "LeaveStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "leave_types"
ADD COLUMN "allow_carry_forward" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "max_carry_forward_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "leave_type_audits" (
    "audit_id" SERIAL NOT NULL,
    "leave_type_id" INTEGER NOT NULL,
    "actor_user_id" INTEGER NOT NULL,
    "action" "LeaveTypeAuditAction" NOT NULL,
    "old_values" JSONB,
    "new_values" JSONB,
    "changed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "leave_type_audits_pkey" PRIMARY KEY ("audit_id")
);

CREATE TABLE "work_schedules" (
    "schedule_id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "start_time" CHAR(5) NOT NULL,
    "end_time" CHAR(5) NOT NULL,
    "grace_minutes" INTEGER NOT NULL DEFAULT 15,
    "work_days" VARCHAR(60) NOT NULL DEFAULT 'MON,TUE,WED,THU,FRI',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_schedules_pkey" PRIMARY KEY ("schedule_id")
);

CREATE TABLE "schedule_assignments" (
    "assignment_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "schedule_id" INTEGER NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "schedule_assignments_pkey" PRIMARY KEY ("assignment_id")
);

CREATE INDEX "leave_type_audits_leave_type_id_changed_at_idx"
ON "leave_type_audits"("leave_type_id", "changed_at");
CREATE INDEX "leave_type_audits_actor_user_id_changed_at_idx"
ON "leave_type_audits"("actor_user_id", "changed_at");
CREATE UNIQUE INDEX "work_schedules_name_key" ON "work_schedules"("name");
CREATE INDEX "schedule_assignments_employee_id_effective_from_effective_t_idx"
ON "schedule_assignments"("employee_id", "effective_from", "effective_to");

ALTER TABLE "leave_type_audits"
ADD CONSTRAINT "leave_type_audits_leave_type_id_fkey"
FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("leave_type_id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "schedule_assignments"
ADD CONSTRAINT "schedule_assignments_employee_id_fkey"
FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "schedule_assignments"
ADD CONSTRAINT "schedule_assignments_schedule_id_fkey"
FOREIGN KEY ("schedule_id") REFERENCES "work_schedules"("schedule_id")
ON DELETE RESTRICT ON UPDATE CASCADE;
