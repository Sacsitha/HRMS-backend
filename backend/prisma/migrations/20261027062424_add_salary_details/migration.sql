-- CreateTable
CREATE TABLE "salary_details" (
    "salary_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "basic_salary" DECIMAL(12,2) NOT NULL,
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "effective_date" DATE NOT NULL,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "salary_details_pkey" PRIMARY KEY ("salary_id")
);

-- AddForeignKey
ALTER TABLE "salary_details" ADD CONSTRAINT "salary_details_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
