ALTER TABLE "employees"
ADD COLUMN "manager_id" INTEGER;

CREATE INDEX "employees_manager_id_idx"
ON "employees"("manager_id");

ALTER TABLE "employees"
ADD CONSTRAINT "employees_manager_id_fkey"
FOREIGN KEY ("manager_id")
REFERENCES "employees"("employee_id")
ON DELETE SET NULL
ON UPDATE CASCADE;
