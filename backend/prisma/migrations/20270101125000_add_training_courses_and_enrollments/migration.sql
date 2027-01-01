CREATE TYPE "TrainingEnrollmentStatus" AS ENUM ('ENROLLED', 'COMPLETED');

CREATE TABLE "training_courses" (
    "course_id" SERIAL NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "trainer" VARCHAR(150) NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "level" VARCHAR(50) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "training_courses_pkey" PRIMARY KEY ("course_id"),
    CONSTRAINT "training_courses_duration_days_check" CHECK ("duration_days" > 0)
);

CREATE TABLE "training_enrollments" (
    "enrollment_id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "course_id" INTEGER NOT NULL,
    "start_date" DATE,
    "end_date" DATE,
    "mode" VARCHAR(20) NOT NULL,
    "comments" TEXT,
    "status" "TrainingEnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(0) NOT NULL,

    CONSTRAINT "training_enrollments_pkey" PRIMARY KEY ("enrollment_id"),
    CONSTRAINT "training_enrollments_progress_check" CHECK ("progress" BETWEEN 0 AND 100),
    CONSTRAINT "training_enrollments_date_order_check" CHECK (
        "start_date" IS NULL OR "end_date" IS NULL OR "end_date" >= "start_date"
    )
);

CREATE UNIQUE INDEX "training_courses_title_key" ON "training_courses"("title");
CREATE UNIQUE INDEX "training_enrollments_employee_id_course_id_key" ON "training_enrollments"("employee_id", "course_id");
CREATE INDEX "training_enrollments_course_id_status_idx" ON "training_enrollments"("course_id", "status");

ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_employee_id_fkey"
    FOREIGN KEY ("employee_id") REFERENCES "employees"("employee_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_enrollments" ADD CONSTRAINT "training_enrollments_course_id_fkey"
    FOREIGN KEY ("course_id") REFERENCES "training_courses"("course_id") ON DELETE RESTRICT ON UPDATE CASCADE;
