-- CreateEnum
CREATE TYPE "FeedbackType" AS ENUM ('Strength', 'Improvement', 'General');

-- CreateTable
CREATE TABLE "performance_feedbacks" (
    "feedback_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "evaluation_id" INTEGER,
    "type" "FeedbackType" NOT NULL DEFAULT 'General',
    "comment" TEXT NOT NULL,
    "given_by" INTEGER,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "performance_feedbacks_pkey" PRIMARY KEY ("feedback_id")
);

-- AddForeignKey
ALTER TABLE "performance_feedbacks" ADD CONSTRAINT "performance_feedbacks_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_feedbacks" ADD CONSTRAINT "performance_feedbacks_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "performance_evaluations"("evaluation_id") ON DELETE RESTRICT ON UPDATE CASCADE;
