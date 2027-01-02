CREATE TYPE "PayrollStatus" AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE "PayrollDecisionAction" AS ENUM ('Approve', 'Reject');

CREATE TABLE "payroll_records" (
    "payroll_record_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "payroll_month" DATE NOT NULL,
    "basic" DECIMAL(14,2) NOT NULL,
    "allowances" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(14,2) NOT NULL,
    "net_pay" DECIMAL(14,2) NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'Pending',
    "validation_flags" JSONB NOT NULL DEFAULT '[]',
    "validated_at" TIMESTAMP(0),
    "validation_threshold_percent" DECIMAL(10,4),
    "is_sample" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_records_pkey" PRIMARY KEY ("payroll_record_id")
);

CREATE TABLE "payroll_decision_audits" (
    "payroll_decision_audit_id" SERIAL NOT NULL,
    "payroll_record_id" INTEGER NOT NULL,
    "actor_employee_id" INTEGER NOT NULL,
    "action" "PayrollDecisionAction" NOT NULL,
    "reason" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_decision_audits_pkey" PRIMARY KEY ("payroll_decision_audit_id")
);

CREATE INDEX "payroll_records_payroll_month_employee_id_idx"
ON "payroll_records"("payroll_month", "employee_id");

CREATE INDEX "payroll_records_payroll_month_status_idx"
ON "payroll_records"("payroll_month", "status");

CREATE INDEX "payroll_decision_audits_payroll_record_id_created_at_idx"
ON "payroll_decision_audits"("payroll_record_id", "created_at");

CREATE INDEX "payroll_decision_audits_actor_employee_id_created_at_idx"
ON "payroll_decision_audits"("actor_employee_id", "created_at");

ALTER TABLE "payroll_records"
ADD CONSTRAINT "payroll_records_employee_id_fkey"
FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payroll_decision_audits"
ADD CONSTRAINT "payroll_decision_audits_payroll_record_id_fkey"
FOREIGN KEY ("payroll_record_id") REFERENCES "payroll_records"("payroll_record_id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payroll_decision_audits"
ADD CONSTRAINT "payroll_decision_audits_actor_employee_id_fkey"
FOREIGN KEY ("actor_employee_id") REFERENCES "employees"("employee_id")
ON DELETE RESTRICT ON UPDATE CASCADE;
