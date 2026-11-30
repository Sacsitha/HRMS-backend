-- CreateEnum
CREATE TYPE "EvaluationStatus" AS ENUM ('Draft', 'Submitted');

-- CreateTable
CREATE TABLE "performance_evaluations" (
    "evaluation_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "period_label" VARCHAR(50) NOT NULL,
    "work_quality" INTEGER NOT NULL,
    "productivity" INTEGER NOT NULL,
    "teamwork" INTEGER NOT NULL,
    "communication" INTEGER NOT NULL,
    "overall_rating" DECIMAL(3,2) NOT NULL,
    "strengths" TEXT,
    "improvement_areas" TEXT,
    "status" "EvaluationStatus" NOT NULL DEFAULT 'Draft',
    "evaluated_by" INTEGER,
    "submitted_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "performance_evaluations_pkey" PRIMARY KEY ("evaluation_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "performance_evaluations_employee_id_period_label_key" ON "performance_evaluations"("employee_id", "period_label");

-- AddForeignKey
ALTER TABLE "performance_evaluations" ADD CONSTRAINT "performance_evaluations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
