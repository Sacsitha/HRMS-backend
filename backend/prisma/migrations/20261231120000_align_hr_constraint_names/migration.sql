ALTER TABLE "employees"
    RENAME CONSTRAINT "employees_position_department_fkey"
    TO "employees_position_id_department_id_fkey";

ALTER TABLE "employment_records"
    RENAME CONSTRAINT "employment_records_position_department_fkey"
    TO "employment_records_position_id_department_id_fkey";
