-- CreateEnum
CREATE TYPE "PayrollAuditAction" AS ENUM ('Created', 'StatusChanged');

-- AlterTable
ALTER TABLE "payrolls" ADD COLUMN     "paid_at" TIMESTAMP(0);

-- CreateTable
CREATE TABLE "payroll_audit_logs" (
    "audit_id" SERIAL NOT NULL,
    "payroll_id" INTEGER NOT NULL,
    "action" "PayrollAuditAction" NOT NULL,
    "old_status" "PayrollStatus",
    "new_status" "PayrollStatus",
    "note" TEXT,
    "performed_by" INTEGER,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_audit_logs_pkey" PRIMARY KEY ("audit_id")
);

-- AddForeignKey
ALTER TABLE "payroll_audit_logs" ADD CONSTRAINT "payroll_audit_logs_payroll_id_fkey" FOREIGN KEY ("payroll_id") REFERENCES "payrolls"("payroll_id") ON DELETE RESTRICT ON UPDATE CASCADE;
