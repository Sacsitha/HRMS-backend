ALTER TABLE "payroll_records"
ADD COLUMN "transport_allowance" DECIMAL(14,2),
ADD COLUMN "bonus" DECIMAL(14,2),
ADD COLUMN "gross_earnings" DECIMAL(14,2),
ADD COLUMN "epf_deduction" DECIMAL(14,2),
ADD COLUMN "tax_deduction" DECIMAL(14,2),
ADD COLUMN "other_deductions" DECIMAL(14,2);

CREATE INDEX "payroll_records_employee_id_status_payroll_month_idx"
ON "payroll_records"("employee_id", "status", "payroll_month");
