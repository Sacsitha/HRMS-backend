-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "VacancyStatus" AS ENUM ('Draft', 'Open', 'Closed');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('Submitted', 'Screening', 'Shortlisted', 'Interview', 'Rejected', 'Selected');

-- CreateEnum
CREATE TYPE "ScreeningStatus" AS ENUM ('Pending', 'Completed', 'Failed', 'Manual Review');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('Shortlisted', 'Rejected', 'Manual Review');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('Draft', 'Approved', 'Archived');

-- CreateEnum
CREATE TYPE "ChatSenderType" AS ENUM ('User', 'AI');

-- CreateTable
CREATE TABLE "departments" (
    "department_id" SERIAL NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("department_id")
);

-- CreateTable
CREATE TABLE "job_positions" (
    "position_id" SERIAL NOT NULL,

    CONSTRAINT "job_positions_pkey" PRIMARY KEY ("position_id")
);

-- CreateTable
CREATE TABLE "employees" (
    "employee_id" SERIAL NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("employee_id")
);

-- CreateTable
CREATE TABLE "roles" (
    "role_id" SERIAL NOT NULL,
    "role_name" VARCHAR(100) NOT NULL,
    "description" TEXT,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("role_id")
);

-- CreateTable
CREATE TABLE "users" (
    "user_id" SERIAL NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "job_vacancies" (
    "vacancy_id" SERIAL NOT NULL,
    "department_id" INTEGER NOT NULL,
    "position_id" INTEGER,
    "job_title" VARCHAR(150) NOT NULL,
    "job_description" TEXT,
    "requirements" TEXT,
    "status" "VacancyStatus" NOT NULL DEFAULT 'Draft',
    "published_at" TIMESTAMP(0),

    CONSTRAINT "job_vacancies_pkey" PRIMARY KEY ("vacancy_id")
);

-- CreateTable
CREATE TABLE "candidates" (
    "candidate_id" SERIAL NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(20),
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidates_pkey" PRIMARY KEY ("candidate_id")
);

-- CreateTable
CREATE TABLE "job_applications" (
    "application_id" SERIAL NOT NULL,
    "candidate_id" INTEGER NOT NULL,
    "vacancy_id" INTEGER NOT NULL,
    "resume_path" VARCHAR(500),
    "application_date" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'Submitted',

    CONSTRAINT "job_applications_pkey" PRIMARY KEY ("application_id")
);

-- CreateTable
CREATE TABLE "interviews" (
    "interview_id" SERIAL NOT NULL,
    "application_id" INTEGER NOT NULL,
    "interviewer_employee_id" INTEGER,
    "interview_date" TIMESTAMP(0) NOT NULL,
    "interview_status" VARCHAR(50) NOT NULL DEFAULT 'Scheduled',
    "feedback" TEXT,

    CONSTRAINT "interviews_pkey" PRIMARY KEY ("interview_id")
);

-- CreateTable
CREATE TABLE "resume_screenings" (
    "screening_id" SERIAL NOT NULL,
    "application_id" INTEGER NOT NULL,
    "match_score" DECIMAL(5,2),
    "matched_skills" TEXT,
    "explanation" TEXT,
    "screening_status" "ScreeningStatus" NOT NULL DEFAULT 'Pending',
    "screened_at" TIMESTAMP(0),

    CONSTRAINT "resume_screenings_pkey" PRIMARY KEY ("screening_id")
);

-- CreateTable
CREATE TABLE "screening_reviews" (
    "review_id" SERIAL NOT NULL,
    "screening_id" INTEGER NOT NULL,
    "reviewer_employee_id" INTEGER NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "comments" TEXT,
    "reviewed_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "screening_reviews_pkey" PRIMARY KEY ("review_id")
);

-- CreateTable
CREATE TABLE "policy_documents" (
    "policy_id" SERIAL NOT NULL,
    "policy_title" VARCHAR(200) NOT NULL,
    "policy_content" TEXT NOT NULL,
    "version" VARCHAR(30),
    "status" "PolicyStatus" NOT NULL DEFAULT 'Draft',
    "created_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_documents_pkey" PRIMARY KEY ("policy_id")
);

-- CreateTable
CREATE TABLE "chat_conversations" (
    "conversation_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "started_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("conversation_id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "message_id" SERIAL NOT NULL,
    "conversation_id" INTEGER NOT NULL,
    "sender_type" "ChatSenderType" NOT NULL,
    "message_content" TEXT NOT NULL,
    "sent_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("message_id")
);

-- CreateTable
CREATE TABLE "chat_message_policy_refs" (
    "message_id" INTEGER NOT NULL,
    "policy_id" INTEGER NOT NULL,

    CONSTRAINT "chat_message_policy_refs_pkey" PRIMARY KEY ("message_id","policy_id")
);

-- AddForeignKey
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("department_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "job_positions"("position_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("candidate_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_vacancy_id_fkey" FOREIGN KEY ("vacancy_id") REFERENCES "job_vacancies"("vacancy_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("application_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_interviewer_employee_id_fkey" FOREIGN KEY ("interviewer_employee_id") REFERENCES "employees"("employee_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_screenings" ADD CONSTRAINT "resume_screenings_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "job_applications"("application_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "screening_reviews" ADD CONSTRAINT "screening_reviews_screening_id_fkey" FOREIGN KEY ("screening_id") REFERENCES "resume_screenings"("screening_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "screening_reviews" ADD CONSTRAINT "screening_reviews_reviewer_employee_id_fkey" FOREIGN KEY ("reviewer_employee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("conversation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message_policy_refs" ADD CONSTRAINT "chat_message_policy_refs_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("message_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message_policy_refs" ADD CONSTRAINT "chat_message_policy_refs_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_documents"("policy_id") ON DELETE RESTRICT ON UPDATE CASCADE;
