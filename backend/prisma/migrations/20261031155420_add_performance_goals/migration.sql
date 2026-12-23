-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('NotStarted', 'InProgress', 'Completed', 'Cancelled');

-- CreateTable
CREATE TABLE "performance_goals" (
    "goal_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "start_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "status" "GoalStatus" NOT NULL DEFAULT 'NotStarted',
    "assigned_by" INTEGER,
    "completed_at" TIMESTAMP(0),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "performance_goals_pkey" PRIMARY KEY ("goal_id")
);

-- AddForeignKey
ALTER TABLE "performance_goals" ADD CONSTRAINT "performance_goals_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
